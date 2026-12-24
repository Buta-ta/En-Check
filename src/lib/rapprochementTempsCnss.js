import { estEstimationNonValidee, estLigneHorsCalcul, estRebondNeutralise } from '../services/seuilsPointage'

// Diagnostic indicatif : ne modifie ni les pointages ni la paie et ne certifie
// pas une quantité déclarable (fenêtre, pauses et exhaustivité non établies).
export function rapprocherTempsCnss({ attendances, absences, employeeId, seuils, encheck } = {}) {
  if (!employeeId || !Array.isArray(attendances) || !Array.isArray(absences)) return { disponible: false, anomalies: ['sources_temps_indisponibles'] }
  const anomalies = new Set(['bornes_et_exhaustivite_non_verifiees', 'pauses_non_rapprochees'])
  const seuil = Number(seuils?.appariementHeures)
  if (seuils?.chargement !== 'base' || !Number.isFinite(seuil) || seuil <= 0) anomalies.add('seuil_non_etabli')
  const jourLocal = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Porto-Novo', year: 'numeric', month: '2-digit', day: '2-digit' })
  const points = attendances.filter(p => p?.employee_id === employeeId).filter(p => {
    if (estRebondNeutralise(p) || estLigneHorsCalcul(p)) return false
    if (estEstimationNonValidee(p)) { anomalies.add('estimation_non_validee'); return false }
    if (!['in', 'out'].includes(p.check_type) || !p.check_time || !Number.isFinite(Date.parse(p.check_time))) { anomalies.add('pointage_invalide'); return false }
    return true
  }).sort((a, b) => Date.parse(a.check_time) - Date.parse(b.check_time))
  const absencesSalarie = absences.filter(a => a?.employee_id === employeeId && a.status === 'approuve')
  let entree = null, precedent = null, secondes = 0, sessions = 0, nuits = 0, chevauchements = 0
  for (const p of points) {
    const instant = Date.parse(p.check_time)
    if (instant === precedent) anomalies.add('ordre_ambigu')
    precedent = instant
    if (p.check_type === 'in') {
      if (entree) anomalies.add('entree_sans_sortie')
      entree = p
      continue
    }
    if (!entree) { anomalies.add('sortie_sans_entree'); continue }
    const debut = Date.parse(entree.check_time), duree = instant - debut
    if (duree <= 0) anomalies.add('duree_invalide')
    else if (!Number.isFinite(seuil) || seuil <= 0 || duree > seuil * 3600000) anomalies.add('duree_hors_seuil')
    else {
      sessions++; secondes += duree / 1000
      const jourDebut = jourLocal.format(new Date(debut)), jourFin = jourLocal.format(new Date(instant))
      if (jourDebut !== jourFin) nuits++
      if (absencesSalarie.some(a => a.start_date && a.end_date && a.start_date <= jourFin && a.end_date >= jourDebut)) chevauchements++
    }
    entree = null
  }
  if (entree) anomalies.add('entree_sans_sortie')
  if (!points.length) anomalies.add('aucun_pointage')
  if (chevauchements) anomalies.add('absence_et_presence_a_verifier')
  const minutesBrutes = Math.round(secondes / 60)
  const minutesConservees = encheck?.totalWorkedMinutes
  if (minutesConservees != null && Number.isFinite(Number(minutesConservees)) && Number(minutesConservees) !== minutesBrutes) anomalies.add('minutes_brutes_et_paie_differentes')
  return { disponible: true, sessions, sessions_nuit: nuits, absences_approuvees: absencesSalarie.length,
    minutes_brutes: minutesBrutes, anomalies: [...anomalies] }
}
