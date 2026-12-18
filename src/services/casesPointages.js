// Chargement préparatoire pour Pointages, sans activation ni accès implicite.
// Les badges couvrent J-1..J+1 ; les cases remontent à J-2 pour vérifier
// une entrée isolée au début de cette fenêtre ; aucun résultat incomplet ne doit devenir une absence de case.
import { chargerCasesGrille, grouperPersonnesCases } from '../components/planning/useCasesPlanning'
import { choisirCasePartagee } from '../lib/casePartageePlanning'
import { preparerCasePlanning } from './planningCases'

function datesAutour(jour) {
  if (typeof jour !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(jour)) throw new Error('Planning indisponible')
  const ms = Date.parse(`${jour}T00:00:00Z`)
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== jour) throw new Error('Planning indisponible')
  return [-2, -1, 0, 1].map(n => new Date(ms + n * 86400000).toISOString().slice(0, 10))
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
  const entreprises = await chargerCasesGrille(client, { groupes, debut: dates[0], fin: dates[3] })
  return { jour, dates, datesBadges:dates.slice(1), entreprises, personnes: Object.fromEntries(personnes.map(p => [p.id, {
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

// Traduction d'une décision datée vers les contrats déjà consommés par
// Pointages : présentation, estimation et seuil journalier. Un repos n'est
// jamais converti en horaire général.
export function contexteCasePointages(choix, date, toleranceMinutes = 0) {
  if (!choix || !['personnelle', 'generale'].includes(choix.type)) return null
  let c
  try { c = preparerCasePlanning(choix.case) } catch { throw new Error('Planning indisponible') }
  if (c.jour !== date || c.repriseGeneral || !Number.isFinite(toleranceMinutes) || toleranceMinutes < 0) throw new Error('Planning indisponible')
  const base = { mode: c.actif ? (choix.type === 'generale' ? 'enterprise' : 'personal') : 'none',
    label: c.actif ? (choix.type === 'generale' ? 'Planning général' : 'Horaire personnalisé') : 'Repos prévu',
    startTime: c.actif ? c.debut : null, endTime: c.actif ? c.fin : null,
    hasBreak: c.actif && c.pause, breakStart: c.actif ? c.pauseDebut : null,
    breakEnd: c.actif ? c.pauseFin : null, toleranceMinutes }
  if (!c.actif) return { scheduleInfo:base, plan:null, seuil:{ secondes:0, jourTravaille:false } }
  const minutes = h => { const [a,b] = h.split(':').map(Number); return a * 60 + b }
  const duree = (a,b) => (minutes(b) - minutes(a) + 1440) % 1440
  const secondes = (duree(c.debut,c.fin) - (c.pause ? duree(c.pauseDebut,c.pauseFin) : 0)) * 60
  if (!Number.isSafeInteger(secondes) || secondes <= 0) throw new Error('Planning indisponible')
  const jour = new Date(`${date}T00:00:00Z`).getUTCDay() || 7
  return { scheduleInfo:base, plan:{ start_time:c.debut, end_time:c.fin, has_break:c.pause,
    break_start:c.pauseDebut, break_end:c.pauseFin, work_days:[jour] }, seuil:{ secondes, jourTravaille:true } }
}
