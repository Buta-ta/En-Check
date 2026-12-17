// Prototype journalier uniquement : aucune route, paie ou export ne l'utilise.
// Il exige une lecture versionnée complète, et ne vérifie pas que les
// révisions sont restées identiques entre plusieurs requêtes ou appareils.
import FeatureService from '../../../src/services/featureService.js'
import { __internal } from '../../../src/services/hoursCalculator.js'
import { preparerPlansCalcul } from './plansCalcul.js'
import { revisionValide } from './revisionUtils.js'

const nombrePositif = valeur => (typeof valeur === 'number' ||
  (typeof valeur === 'string' && /^\d+(?:\.\d+)?$/.test(valeur))) &&
  Number.isFinite(Number(valeur)) && Number(valeur) > 0

export function calculerHeuresSupJourTransition({ date, lecture, totalWorkedSeconds, overtimeSettings, holiday, countryCode }) {
  const reglagesComplets = overtimeSettings && typeof overtimeSettings === 'object' && !Array.isArray(overtimeSettings) &&
    typeof overtimeSettings.include_weekends === 'boolean' &&
    ['rate_normal', 'rate_major', 'rate_sunday', 'rate_holiday', 'overtime_major_after_hours'].every(cle =>
      Object.hasOwn(overtimeSettings, cle) && nombrePositif(overtimeSettings[cle]))
  const ferieConnu = holiday === null || (holiday && typeof holiday === 'object' &&
    typeof holiday.is_worked === 'boolean' && nombrePositif(holiday.overtime_rate))
  if (!Number.isSafeInteger(totalWorkedSeconds) || totalWorkedSeconds < 0 || !reglagesComplets || !ferieConnu ||
      typeof countryCode !== 'string' || !/^[A-Z]{2}$/.test(countryCode)) throw new Error('Heures supplémentaires indisponibles')
  const horaire = lecture?.horaire, parametres = lecture?.parametres
  if (lecture?.systeme !== 'versionne' || parametres?.etat !== 'connu' ||
      !revisionValide(horaire?.revision, horaire?.source) ||
      !revisionValide(parametres.revision, parametres.source)) throw new Error('Horaire versionné indisponible')
  const plans = preparerPlansCalcul({ etat: 'disponible', jours: { [date]: horaire } }, { debut: date, fin: date })
  if (plans.etat !== 'complet') throw new Error('Horaire versionné indisponible')
  const plan = plans.plansParJour[date]
  const jourTravaille = plan.work_days.length > 0
  const secondes = jourTravaille ? __internal.computeExpectedForDay(date, plan) : 0
  if (!Number.isSafeInteger(secondes) || (jourTravaille && secondes <= 0)) throw new Error('Horaire versionné indisponible')
  const resultat = FeatureService.calculateOvertimeForEmployeeDay({
    totalWorkedSeconds, dateStr: date, overtimeSettings, holiday, countryCode,
    seuilVersionne: { secondes, jourTravaille },
  })
  return {
    etat: 'calcule_experimental', usage: 'simulation_hors_paie', resultat,
    avertissement: 'Simulation journalière non validée pour la paie ; le décompte légal peut être hebdomadaire.',
    revisionHoraire: { ...horaire.revision }, revisionParametres: { ...parametres.revision },
    revisions: 'presentes_non_comparees',
  }
}
