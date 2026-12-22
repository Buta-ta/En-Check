import { filtrerPointagesPayables, estEstimationNonValidee, estRebondNeutralise } from '../services/seuilsPointage'

// Contrôle descriptif des événements lus par la paie, jamais certification
// des heures : la lecture peut être incomplète et s'arrête aux bornes du mois.
export function diagnostiquerPointagesCnss({ attendances, employeeId, seuils } = {}) {
  if (!Array.isArray(attendances) || !employeeId) return { disponible: false, anomalies: ['lecture_indisponible'] }
  const anomalies = new Set()
  const points = attendances.filter(a => a && a.employee_id === employeeId)
  if (!points.length) anomalies.add('aucun_pointage')
  if (seuils?.chargement !== 'base' || !Number.isFinite(Number(seuils.appariementHeures)) || Number(seuils.appariementHeures) <= 0) anomalies.add('seuil_non_etabli')
  if (points.some(p => p.is_auto_closed === true || p.is_auto_closed === 'true')) anomalies.add('sortie_estimee')
  if (points.some(estEstimationNonValidee)) anomalies.add('estimation_non_validee')
  if (points.some(estRebondNeutralise)) anomalies.add('rebond_neutralise')
  const recevables = filtrerPointagesPayables(points).filter(p => {
    if (!p.check_time || !Number.isFinite(Date.parse(p.check_time)) || !['in', 'out'].includes(p.check_type)) {
      anomalies.add('pointage_invalide'); return false
    }
    return true
  }).sort((a, b) => Date.parse(a.check_time) - Date.parse(b.check_time))
  let ouvert = null
  let precedent = null
  for (const p of recevables) {
    const instant = Date.parse(p.check_time)
    if (instant === precedent) anomalies.add('ordre_ambigu')
    precedent = instant
    if (p.check_type === 'in') {
      if (ouvert !== null) anomalies.add('entree_sans_sortie')
      ouvert = instant
    } else if (ouvert === null) {
      anomalies.add('sortie_sans_entree')
    } else {
      if (instant <= ouvert) anomalies.add('duree_invalide')
      if (seuils?.chargement === 'base' && Number(seuils.appariementHeures) > 0 && instant - ouvert > Number(seuils.appariementHeures) * 3600000) anomalies.add('duree_hors_seuil')
      ouvert = null
    }
  }
  if (ouvert !== null) anomalies.add('entree_sans_sortie')
  // Pas de fenêtre élargie ni de preuve d'exhaustivité ou de fuseau dans le
  // chargement actuel : même un ensemble de paires correctes ne certifie rien.
  anomalies.add('bornes_et_exhaustivite_non_verifiees')
  return { disponible: true, nombre_lus: points.length, anomalies: [...anomalies] }
}
