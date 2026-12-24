import { diagnostiquerCnssBenin } from './diagnosticCnssBenin'
import { controlePreparationCnss } from './controlePreparationCnss'
import { analyserPerimetreCnss } from './perimetreCnss'

// Une déclaration distincte par mois ; jamais de total ou de périodes fusionnés.
export function moisEntreCnss(debut, fin) {
  const parse = s => {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(s || '')
    if (!m || +m[1] < 2000 || +m[1] > 2100) return null
    return +m[1] * 12 + +m[2] - 1
  }
  const premier = parse(debut), dernier = parse(fin)
  if (premier === null || dernier === null || premier > dernier) throw new Error('Choisissez des mois valides dans l’ordre chronologique (2000 à 2100).')
  return Array.from({ length: dernier - premier + 1 }, (_, i) => {
    const n = premier + i, annee = Math.floor(n / 12), mois = n % 12 + 1
    const mm = String(mois).padStart(2, '0')
    return { annee, mois, debut: `${annee}-${mm}-01`, fin: `${annee}-${mm}-${String(new Date(Date.UTC(annee, mois, 0)).getUTCDate()).padStart(2, '0')}` }
  })
}

export function preparerMoisCnss({ entrepriseId, periode, employeur, donnees, validations, regroupements, selectionIds }) {
  if (!Array.isArray(donnees?.salaries) || !Array.isArray(donnees?.bulletins) || !Array.isArray(validations) || !Array.isArray(regroupements)) throw new Error('Lecture de la période ou des vérifications indisponible.')
  if (selectionIds && (!selectionIds.length || selectionIds.some(id => !donnees.salaries.some(s => s.id === id)))) throw new Error('Une fiche sélectionnée est inaccessible pour ce mois ; aucune liste produite.')
  const salaries = selectionIds ? donnees.salaries.filter(s => selectionIds.includes(s.id)) : donnees.salaries
  const bulletins = selectionIds ? donnees.bulletins.filter(b => selectionIds.includes(b.employee_id)) : donnees.bulletins
  const diagnostic = diagnostiquerCnssBenin({ enterpriseId: entrepriseId, debut: periode.debut, fin: periode.fin, salaries, bulletins, validations, regroupements })
  const controle = controlePreparationCnss({ diagnostic, salaries, bulletins, numeroEmployeur: employeur.cnss_employer_number, annee: periode.annee, mois: periode.mois })
  const perimetre = analyserPerimetreCnss({ salaries: donnees.salaries, bulletins: donnees.bulletins, selection: salaries, debut: periode.debut, fin: periode.fin })
  return { periode, salaries, bulletins, validations, regroupements, donneesInitiales: donnees, diagnostic, controle, partiel: Boolean(selectionIds && perimetre.partiel), exclus: perimetre.exclus }
}
