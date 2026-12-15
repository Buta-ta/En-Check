// Orchestration pure pour un FUTUR worker privilégié, jamais une API client.
// L'adaptateur doit réclamer un bail exclusif, lire des sources complètes dans
// un instantané, puis vérifier atomiquement la version des sources et le bail
// lors du dépôt. Sans ces garanties, ce module ne doit pas être branché.
import { preparerAlerteHeuresPaie } from './preparerAlerteHeuresPaie'
import { SEUIL_HEURES_SIGNIFICATIF } from './alerteHeuresEnAttente'
import { baremeHebdomadaire } from './decompteHebdomadaire'
import { DOMAINE_HS, reglesPays } from './conformiteTempsTravail'

const echec = (motif) => ({ ok: false, motif })

/** Calcule un seul instantané d'entreprise, sans effet de bord. */
export function calculerInstantaneHeures({ travail, instantane } = {}) {
  if (!travail?.entrepriseId || !/^\d{4}-\d{2}$/.test(travail.periode || '') || !travail.bail || !instantane?.version) return echec('travail_invalide')
  const annee = Number(travail.periode.slice(0, 4))
  const mois = Number(travail.periode.slice(5, 7))
  if (annee < 100 || mois < 1 || mois > 12) return echec('travail_invalide')
  const { entreprise, debut, fin, settings, seuils, feries, historique, taux, salaries } = instantane
  if (entreprise?.id !== travail.entrepriseId || debut !== `${travail.periode}-01` || typeof fin !== 'string' || !fin.startsWith(`${travail.periode}-`)) return echec('perimetre_invalide')
  const finAttendue = new Date(Date.UTC(annee, mois, 0)).toISOString().slice(0, 10)
  if (fin !== finAttendue || !Array.isArray(salaries) || !Array.isArray(feries) || !Array.isArray(historique)
    || !Object.hasOwn(instantane, 'taux') || !settings || settings.include_overtime_in_payroll !== true
    || !seuils || !Number.isFinite(Number(seuils.appariementHeures)) || Number(seuils.appariementHeures) <= 0) return echec('sources_incompletes')
  if (typeof entreprise.country_code !== 'string' || !entreprise.country_code.trim()
    || baremeHebdomadaire(reglesPays(entreprise.country_code, DOMAINE_HS))?.source !== 'pays') return echec('bareme_inconnu')
  if (taux !== null && (!taux || typeof taux !== 'object' || Array.isArray(taux))) return echec('taux_invalide')
  const dateValide = (valeur) => {
    if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return false
    const d = new Date(`${valeur}T00:00:00Z`)
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === valeur
  }
  if (feries.some((f) => !f || !dateValide(f.date)) || historique.some((t) => !t || typeof t !== 'object' || Array.isArray(t) || !dateValide(String(t.date_effet || t.dateEffet || '').slice(0, 10)))) return echec('sources_incompletes')
  const ids = new Set()
  let total = 0
  for (const ligne of salaries) {
    if (!ligne?.employe?.id || ligne.employe.enterprise_id !== travail.entrepriseId || ids.has(ligne.employe.id)) return echec('salaries_invalides')
    ids.add(ligne.employe.id)
    if (!Array.isArray(ligne.pointages)) return echec('sources_incompletes')
    // Une liste réellement complète et vide ne peut produire de minutes. Le
    // profil devient nécessaire dès qu'un badge existe, même une entrée seule :
    // ne jamais deviner les conditions de paie ou le statut contractuel.
    if (ligne.pointages.length === 0) continue
    const r = preparerAlerteHeuresPaie({
      entrepriseId: travail.entrepriseId, employe: ligne.employe, profil: ligne.profil,
      settings, pointages: ligne.pointages, feries, seuils, countryCode: entreprise.country_code,
      historique, taux, debut, fin,
    })
    if (!r.ok) return echec(r.motif)
    total += r.heuresAVerifier
  }
  const heures = Math.round(total * 100) / 100
  if (!Number.isFinite(heures) || heures < 0) return echec('calcul_invalide')
  return { ok: true, version: instantane.version, heures, deposer: heures >= SEUIL_HEURES_SIGNIFICATIF }
}

/**
 * Un essai ne devient sain qu'après `confirmer`, qui doit en UNE transaction
 * contrôler le bail et la version, déposer idempotemment le message et marquer
 * la réussite. Une erreur ne confirme jamais un vide. L'adaptateur doit aussi
 * expirer/reprendre les baux interrompus et exposer une santé bornée dans le
 * temps ; la présente fonction ne l'implémente pas à sa place.
 */
export async function traiterAlerteHeures(adaptateur, travail) {
  try {
    const instantane = await adaptateur.chargerInstantane(travail)
    const calcul = calculerInstantaneHeures({ travail, instantane })
    if (!calcul.ok) {
      await adaptateur.signalerEchec(travail, calcul.motif)
      return calcul
    }
    const confirme = await adaptateur.confirmer(travail, calcul)
    if (confirme !== true) {
      await adaptateur.signalerEchec(travail, 'instantane_perime')
      return echec('instantane_perime')
    }
    return { ok: true, heures: calcul.heures, alerteNecessaire: calcul.deposer }
  } catch {
    // Aucun détail de source, identifiant salarié ou erreur brute n'est exposé.
    try { await adaptateur.signalerEchec(travail, 'traitement_indisponible') } catch { /* un bail expiré doit être repris */ }
    return echec('traitement_indisponible')
  }
}
