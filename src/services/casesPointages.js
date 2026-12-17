// Chargement préparatoire pour Pointages, sans activation ni accès implicite.
// La fenêtre J-1..J+1 est nécessaire pour identifier une garde traversant
// minuit ; aucun résultat incomplet ne doit devenir une absence de case.
import { chargerCasesGrille, grouperPersonnesCases } from '../components/planning/useCasesPlanning'
import { choisirCasePartagee } from '../lib/casePartageePlanning'

function datesAutour(jour) {
  if (typeof jour !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(jour)) throw new Error('Planning indisponible')
  const ms = Date.parse(`${jour}T00:00:00Z`)
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== jour) throw new Error('Planning indisponible')
  return [-1, 0, 1].map(n => new Date(ms + n * 86400000).toISOString().slice(0, 10))
}

export async function chargerCasesPointages(client, { personnes, jour }) {
  const dates = datesAutour(jour)
  if (!Array.isArray(personnes)) throw new Error('Planning indisponible')
  // Vérifier aussi les personnes hors option : un doublon ne doit pas changer
  // silencieusement de portée au moment de sélectionner une entreprise.
  grouperPersonnesCases(personnes)
  if (personnes.some(p => typeof p?.enterprises?.module_planning !== 'boolean')) throw new Error('Option Planning indisponible')
  const actives = personnes.filter(p => p.enterprises.module_planning === true)
  const groupes = grouperPersonnesCases(actives)
  const entreprises = await chargerCasesGrille(client, { groupes, debut: dates[0], fin: dates[2] })
  return { jour, dates, entreprises, personnes: Object.fromEntries(personnes.map(p => [p.id, {
    enterpriseId: p.enterprise_id, actif: p.enterprises.module_planning,
  }])) }
}

// Retourne le même choix de priorité que la grille Planning, pas un horaire
// fabriqué sur erreur. L'appelant doit ensuite traiter explicitement chaque
// variante, notamment le retour général et le repos, avant tout calcul.
export function choisirCasePointages(lecture, { employeeId, enterpriseId, date, affectation = null }) {
  const personne = lecture?.personnes?.[employeeId]
  if (!personne || personne.enterpriseId !== enterpriseId || !lecture.dates?.includes(date)) throw new Error('Planning indisponible')
  if (!personne.actif) return { type: 'desactive' }
  const entreprise = lecture.entreprises?.[enterpriseId]
  if (!entreprise) throw new Error('Planning indisponible')
  const personnelle = entreprise.personnelles[employeeId]?.[date] ?? null
  const generale = entreprise.generales[date] ?? null
  const choix = choisirCasePartagee({ personnelle, generale, affectation, override: null })
  if (choix.type === 'indisponible') throw new Error('Planning indisponible')
  return choix
}
