import { minutesDepuisMinuit } from '../utils/timezoneUtils'

const minutesHoraire = (heure) => {
  const [h, m] = String(heure || '').split(':').map(Number)
  return Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h < 24 && m >= 0 && m < 60
    ? h * 60 + m
    : null
}

/** Compare les badges réels aux bornes du planning, sans en déduire une sanction. */
export function analyserEcartPlanningPointage({
  date,
  fuseau = 'UTC',
  horaire = null,
  joursPlanifies = null,
  exceptionDatee = false,
  jourVersionne = false,
  entree = null,
  sortie = null,
} = {}) {
  const inconnu = { statut: 'contexte_inconnu', ecartArriveeMinutes: null, ecartDepartMinutes: null }
  if (!entree?.check_time || !horaire?.startTime || !horaire?.endTime) return inconnu

  const jourSemaine = new Date(`${date}T12:00:00Z`).getUTCDay() || 7
  if (Array.isArray(joursPlanifies) && !joursPlanifies.includes(jourSemaine) && !exceptionDatee && !jourVersionne) {
    return { statut: 'jour_non_planifie', ecartArriveeMinutes: null, ecartDepartMinutes: null }
  }

  const debutPrevu = minutesHoraire(horaire.startTime)
  let finPrevue = minutesHoraire(horaire.endTime)
  if (debutPrevu == null || finPrevue == null) return inconnu
  if (finPrevue <= debutPrevu) finPrevue += 24 * 60

  let debutReel
  let finReelle = null
  try {
    debutReel = minutesDepuisMinuit(entree.check_time, fuseau)
    if (sortie?.check_time && !sortie.is_auto_closed) finReelle = minutesDepuisMinuit(sortie.check_time, fuseau)
  } catch { return inconnu }
  if (!Number.isFinite(debutReel)) return inconnu
  if (debutReel < debutPrevu) debutReel += 24 * 60
  if (finReelle != null && finReelle < debutPrevu) finReelle += 24 * 60

  return {
    statut: 'ecart_a_verifier',
    ecartArriveeMinutes: debutReel - debutPrevu,
    ecartDepartMinutes: finReelle == null ? null : finPrevue - finReelle,
  }
}

export default analyserEcartPlanningPointage
