// Paie de recette : réutilise le calcul journalier et les pauses existants.
// Aucune estimation virtuelle ni décision n'est fabriquée pour un bulletin.
import { CONTRAT_GESTES_PAIE, plansGestesPaie } from './lectureGestesPaie'
import { construirePlanningsParJour, resoudrePointagesJournee } from './hoursCalculator'
import { casesSalariePaie, decalerJourPaie, joursPaie } from './casesPaie'
import { jourLocal, minutesDepuisMinuit } from '../utils/timezoneUtils'
import { filtrerPointagesPayables } from './seuilsPointage'
import { pausesDesPairesVersionnees } from '../components/planning/preparation/pointagesTransition'

const mins = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b }
export function seuilPlanPaie(plan, jour) {
  if (!plan) return null
  const numero = new Date(`${jour}T00:00:00Z`).getUTCDay() || 7
  if (!plan.work_days.includes(numero)) return { secondes: 0, jourTravaille: false }
  const duree = (a, b) => (mins(b) - mins(a) + 1440) % 1440
  const secondes = (duree(plan.start_time, plan.end_time) - (plan.has_break ? duree(plan.break_start, plan.break_end) : 0)) * 60
  if (!Number.isSafeInteger(secondes) || secondes <= 0) throw new Error('Seuil de paie indisponible')
  return { secondes, jourTravaille: true }
}

export function calculerJourneesPaieCases({ employee, attendances, affectations, schedules, lecture, pauses, debut, fin, seuils }) {
  const cases = casesSalariePaie(lecture, employee.id, employee.enterprise_id, decalerJourPaie(debut, -2), decalerJourPaie(fin, 1))
  if (!Array.isArray(attendances) || !Array.isArray(affectations) || !Array.isArray(schedules) || !Array.isArray(pauses)) throw new Error('Sources de paie incomplètes')
  if (lecture.contrat !== undefined && lecture.contrat !== CONTRAT_GESTES_PAIE) throw new Error('Contrat de paie inconnu')
  const gestes = lecture.contrat === CONTRAT_GESTES_PAIE
  if (gestes && (affectations.length || schedules.length)) throw new Error('Repli historique interdit pour la paie des gestes')
  const plans = gestes ? plansGestesPaie(cases, employee.id, debut, fin) : construirePlanningsParJour({ affectations: affectations.filter(a => a.employee_id === employee.id),
    grilles: schedules.filter(g => g.enterprise_id === employee.enterprise_id), startDate: cases.debut, endDate: cases.fin, casesPlanning: cases })
  const points = attendances.filter(a => a.employee_id === employee.id)
  if (points.some(a => a.enterprise_id !== employee.enterprise_id || !Number.isFinite(Date.parse(a.check_time)) || !['in', 'out'].includes(a.check_type))) throw new Error('Pointages de paie hors périmètre ou invalides')
  // Les estimations non validées ne sont jamais payables dans cette recette,
  // même sur une date antérieure à la borne de compatibilité historique.
  const payables = filtrerPointagesPayables(points).filter(a => !(a.is_auto_closed === true || a.is_auto_closed === 'true') ||
    (a.estimation_validee_le && !a.estimation_remplacee_le))
  const planLe = date => {
    if (date < cases.debut || date > cases.fin) throw new Error('Planning nocturne de paie incomplet')
    return plans[date]
  }
  // Même extension contractuelle du résolveur que Pointages : pas de second
  // moteur d'appariement. Les cas ambigus sont bloquants pour un bulletin.
  const continuationNuitCase = ({ jourOrigine, dateEntree, instant }) => {
    if (decalerJourPaie(jourOrigine, 1) !== dateEntree) return false
    const precedent = planLe(jourOrigine), courant = planLe(dateEntree)
    const minute = minutesDepuisMinuit(instant, cases.fuseau)
    if (!precedent?.start_time || mins(precedent.end_time) >= mins(precedent.start_time) || minute >= mins(precedent.end_time)) return false
    if (courant?.start_time && minute >= mins(courant.start_time) && (mins(courant.end_time) <= mins(courant.start_time) || minute < mins(courant.end_time))) throw new Error('Pointages nocturnes ambigus pour la paie')
    return true
  }
  const entreeIsoleeNuitCase = ({ dateEntree, instant, termineeSansEffet }) => {
    if (termineeSansEffet) return
    const precedent = planLe(decalerJourPaie(dateEntree, -1))
    if (precedent?.start_time && mins(precedent.end_time) < mins(precedent.start_time) && minutesDepuisMinuit(instant, cases.fuseau) < mins(precedent.end_time)) throw new Error('Entrée nocturne de paie à vérifier')
  }
  const parJour = Object.create(null)
  for (const jour of joursPaie(debut, fin)) {
    const raw = payables.filter(a => {
      const date = jourLocal(a.check_time, cases.fuseau)
      return date >= decalerJourPaie(jour, -1) && date <= decalerJourPaie(jour, 1)
    })
    const options = { enableAutoClose: false, fuseauPointages: cases.fuseau, seuils, continuationNuitCase, entreeIsoleeNuitCase }
    const sansPauses = resoudrePointagesJournee(raw, jour, { ...options, pauses: [] })
    const retenues = pausesDesPairesVersionnees(pauses, sansPauses.validPairs, raw)
    const resultat = resoudrePointagesJournee(raw, jour, { ...options, pauses: retenues })
    if ((resultat.firstIn && !resultat.lastOut) || resultat.nonRattachees.length) throw new Error('Pointages incomplets : paie à vérifier')
    const plan = planLe(jour), seuil = seuilPlanPaie(plan, jour)
    if (resultat.totalSecondes > 0 && !seuil) throw new Error('Aucun créneau résolu pour une journée travaillée')
    const first = resultat.firstIn
    let retardMinutes = 0
    if (first && seuil?.jourTravaille) {
      const dateEntree = jourLocal(first.check_time, cases.fuseau)
      const deltaJour = (Date.parse(`${dateEntree}T00:00:00Z`) - Date.parse(`${jour}T00:00:00Z`)) / 86400000
      const retard = deltaJour * 1440 + minutesDepuisMinuit(first.check_time, cases.fuseau) - mins(plan.start_time)
      const tolerance = Number(plan.late_tolerance_minutes ?? 0)
      if (!Number.isFinite(tolerance) || tolerance < 0) throw new Error('Tolérance de paie indisponible')
      if (retard > tolerance) retardMinutes = retard
    }
    parJour[jour] = { minutes: Math.round(resultat.totalSecondes / 60), secondes: resultat.totalSecondes, plan, seuil, retardMinutes,
      pauseSecondes: resultat.pauseDeduitesSecondes, provenance: plan?.provenanceCase || { source: plan?.sourcePlanning || 'sans_creneau' } }
  }
  return parJour
}
