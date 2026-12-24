import { supabase } from './supabase'
import { lirePagesCnss } from './lecturePagesCnss'
import { analyserPerimetreCnss } from './perimetreCnss'

export const champsValidationsCnss = 'id, enterprise_id, employee_id, bulletin_id, original_id, periode_debut, periode_fin, nature, numero_ordre, valeur, valeur_texte, valeur_gains, confirmation_employeur, source, auteur_id, cree_le, bulletin_version, bulletin_brut, bulletin_jours, bulletin_heures, bulletin_gains, bulletin_type, bulletin_remise'
export const champsRegroupementsCnss = 'id, enterprise_id, employee_id, periode_debut, periode_fin, numero_ordre, bulletins, source, confirmation_employeur, auteur_id, cree_le'

function canonique(v) {
  if (Array.isArray(v)) return `[${v.map(canonique).join(',')}]`
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonique(v[k])}`).join(',')}}`
  return JSON.stringify(v)
}
function lignesEgales(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false
  const trier = arr => [...arr].sort((x, y) => String(x?.id).localeCompare(String(y?.id)))
  return canonique(trier(a)) === canonique(trier(b))
}

// La RPC lit salariés et bulletins dans un instantané serveur avec RLS. Les
// historiques et la fiche sont relus séparément : ce contrôle détecte les
// changements mais ne constitue pas une transaction ni une preuve RLS globale.
export async function relireAvantGenerationCnss({ entrepriseId, debut, fin, numeroEmployeur, donneesInitiales, validations, regroupements, salariesSelectionnes, partiel }) {
  if (!Array.isArray(donneesInitiales?.salaries) || !Array.isArray(donneesInitiales?.bulletins) || !Array.isArray(validations) || !Array.isArray(salariesSelectionnes)) throw new Error('Lecture initiale incomplète. Relisez la période.')
  const [lecture, nouvellesValidations, nouveauxRegroupements, entreprise] = await Promise.all([
    supabase.rpc('encheck_cnss_verifier_perimetre', { p_entreprise: entrepriseId, p_debut: debut, p_fin: fin, p_selection: salariesSelectionnes.map(s => s.id) }),
    lirePagesCnss(() => supabase.from('cnss_validations_tracees').select(champsValidationsCnss).eq('enterprise_id', entrepriseId).gte('periode_debut', debut).lte('periode_fin', fin)),
    Array.isArray(regroupements) ? lirePagesCnss(() => supabase.from('cnss_regroupements_tracees').select(champsRegroupementsCnss).eq('enterprise_id', entrepriseId).eq('periode_debut', debut).eq('periode_fin', fin)) : Promise.resolve(null),
    supabase.from('enterprises').select('cnps_employeur, cnss_employer_number').eq('id', entrepriseId).maybeSingle(),
  ])
  if (lecture.error || entreprise.error || !entreprise.data) throw new Error('Relecture serveur indisponible. Réessayez.')
  const resultat = lecture.data
  if (!Array.isArray(resultat?.selection_inaccessible) || resultat.selection_inaccessible.length || !Array.isArray(resultat.salaries_non_selectionnes) || !Array.isArray(resultat.bulletins_sans_fiche_visible)) throw new Error('Périmètre serveur indisponible ou sélection inaccessible. Relisez la période.')
  const attendu = analyserPerimetreCnss({ salaries: donneesInitiales.salaries, bulletins: donneesInitiales.bulletins, selection: salariesSelectionnes, debut, fin })
  const exclusServeur = [...resultat.salaries_non_selectionnes].sort().join(',')
  const exclusAttendus = attendu.exclus.map(s => s.id).sort().join(',')
  if (exclusServeur !== exclusAttendus || Boolean(partiel) !== (exclusServeur.length > 0 || resultat.bulletins_sans_fiche_visible.length > 0)) throw new Error('Périmètre modifié ou incohérent. Relisez la période.')
  const fiche = entreprise.data.cnps_employeur?.trim() || null
  const ancien = entreprise.data.cnss_employer_number?.trim() || null
  if (!fiche || fiche !== numeroEmployeur || (ancien && fiche !== ancien) ||
      !lignesEgales(donneesInitiales.salaries, resultat.lecture?.salaries) || !lignesEgales(donneesInitiales.bulletins, resultat.lecture?.bulletins) ||
      !lignesEgales(validations, nouvellesValidations) || (Array.isArray(regroupements) && !lignesEgales(regroupements, nouveauxRegroupements))) {
    throw new Error('Données modifiées depuis la lecture. Relisez la période avant de générer.')
  }
}
