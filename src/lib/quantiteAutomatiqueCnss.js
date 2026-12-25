import { montantsEgauxCnss, sommeDecimaleCnss } from './decimalCnss'

// N'accepte qu'une preuve explicite stockée avec le bulletin, pas la seule
// présence de pointages. Les sources historiques actuellement produites par
// En-Check sont marquées non vérifiées et ne remplissent pas ces conditions.
export function quantiteAutomatiqueCnss({ bulletin: b, validations, nature, enterpriseId, employeeId, debut, fin }) {
  if (!Array.isArray(validations) || !['jours', 'heures'].includes(nature) || !b ||
      b.enterprise_id !== enterpriseId || b.employee_id !== employeeId || b.period_start !== debut || b.period_end !== fin ||
      b.is_deleted !== false || b.status !== 'sent' || !b.sent_at || !Number.isInteger(b.version) || b.version < 1) return null
  // Ne jamais contourner une décision plus récente mais périmée ou ambiguë.
  if (validations.some(v => v?.nature === nature && v.enterprise_id === enterpriseId && v.employee_id === employeeId && v.periode_debut === debut && v.periode_fin === fin)) return null
  const q = b.details?.sources?.cnss_qualite, encheck = b.details?.sources?.encheck
  const observations = q?.diagnostic_pointages
  if (q?.version !== 1 || q.lecture_pointages !== 'reussie' || q.completude_pointages !== 'verifiee' ||
      q[nature === 'jours' ? 'jours_fiables' : 'heures_fiables'] !== true ||
      observations?.disponible !== true || !Array.isArray(observations.anomalies) || observations.anomalies.length !== 0) return null
  const brut = nature === 'jours' ? b.worked_days : b.worked_hours
  const source = nature === 'jours' ? encheck?.workedDays : encheck?.totalWorkedMinutes
  if (brut == null || source == null || String(brut).trim() === '' || String(source).trim() === '') return null
  const valeur = sommeDecimaleCnss([brut]), reference = sommeDecimaleCnss([source])
  if (valeur === null || reference === null || valeur <= 0 || reference <= 0 ||
      (nature === 'jours' && (!Number.isInteger(valeur) || valeur > 30)) || (nature === 'heures' && valeur > 744) ||
      !montantsEgauxCnss(nature === 'jours' ? valeur : valeur * 60, reference)) return null
  return { valeur, source: 'Pointages qualifiés et concordants conservés dans le bulletin', automatique: true }
}
