// Préparation pour le moteur HEBDOMADAIRE, non raccordée à la production.
// Refuse ce que le moteur ne représente pas fidèlement (dont les nuits) :
// ne jamais le laisser retomber sur son seuil journalier générique.
import FeatureService from '../../../src/services/featureService.js'
import { __internal } from '../../../src/services/hoursCalculator.js'
import { semaineVide, validerSemaine } from '../../../src/components/planning/preparation/semaine.js'

const DATE = /^\d{4}-\d{2}-\d{2}$/
function dateValide(date) {
  if (typeof date !== 'string' || !DATE.test(date)) return false
  const ms = Date.parse(`${date}T00:00:00Z`)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date
}

export function preparerSemaineHeuresSup({ contexte, jours, feries }) {
  if (contexte?.etat !== 'complet' || !contexte.plansParJour || !Array.isArray(jours) || jours.length !== 7 || !(feries instanceof Set)) {
    throw new Error('Heures supplémentaires indisponibles')
  }
  const premier = jours[0]?.dateStr
  if (!dateValide(premier) || new Date(`${premier}T00:00:00Z`).getUTCDay() !== 1) throw new Error('Semaine indisponible')
  const debut = Date.parse(`${premier}T00:00:00Z`)
  const prepare = []
  for (let i = 0; i < 7; i++) {
    const jour = jours[i], date = new Date(debut + i * 86400000).toISOString().slice(0, 10)
    if (jour?.dateStr !== date || !Number.isSafeInteger(jour.totalWorkedSeconds) || jour.totalWorkedSeconds < 0 ||
        !Object.hasOwn(contexte.plansParJour, date) || !contexte.plansParJour[date]) throw new Error('Semaine indisponible')
    // Le service hebdomadaire ne traite pas les majorations de jours fériés.
    if (feries.has(date)) return { etat: 'incompatible', raison: 'ferie', jour: date }
    const plan = contexte.plansParJour[date]
    if (!Array.isArray(plan.work_days) || typeof plan.has_break !== 'boolean') throw new Error('Planning indisponible')
    const numero = i + 1
    if (plan.work_days.length === 0) {
      if (plan.start_time != null || plan.end_time != null || plan.has_break || plan.break_start != null || plan.break_end != null) throw new Error('Planning indisponible')
    } else {
      if (plan.work_days.length !== 1 || plan.work_days[0] !== numero) throw new Error('Planning indisponible')
      const semaine = semaineVide()
      semaine[i] = { jour: numero, actif: true, debut: plan.start_time, fin: plan.end_time, pause: plan.has_break, pauseDebut: plan.break_start, pauseFin: plan.break_end }
      if (validerSemaine(semaine).length || (!plan.has_break && (plan.break_start != null || plan.break_end != null))) throw new Error('Planning indisponible')
    }
    if (plan.work_days.length > 0) {
      // Le moteur historique ne prend en charge ni nuit ni pause de nuit.
      // Comparer les deux calculs avant de lui transmettre une grille : si sa
      // lecture diffère, refuser toute estimation d'heures supplémentaires.
      const attendu = __internal.computeExpectedForDay(date, plan)
      const seuil = FeatureService.calculateContractualSeconds(plan)
      if (!Number.isSafeInteger(attendu) || attendu <= 0 || seuil !== attendu) {
        return { etat: 'incompatible', raison: 'duree_planning', jour: date }
      }
    }
    prepare.push({ dateStr: date, totalWorkedSeconds: jour.totalWorkedSeconds, schedule: { ...plan, work_days: [...plan.work_days] } })
  }
  return {
    etat: 'complet', usage: 'simulation_hors_paie',
    avertissement: 'Le moteur historique cumule un décompte journalier et un complément hebdomadaire : il ne prouve pas un décompte légal purement hebdomadaire.',
    jours: prepare,
  }
}
