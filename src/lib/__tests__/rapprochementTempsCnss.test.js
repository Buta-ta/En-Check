import { expect, it } from 'vitest'
import { rapprocherTempsCnss } from '../rapprochementTempsCnss'
const p = (type, date, reste = {}) => ({ employee_id: 's', check_type: type, check_time: date, ...reste })
const args = { employeeId: 's', seuils: { chargement: 'base', appariementHeures: 20 }, absences: [] }
it('apparie les services de nuit en heure béninoise sans certifier les pauses', () => {
  const r = rapprocherTempsCnss({ ...args, attendances: [p('in', '2026-10-13T19:00:00Z'), p('out', '2026-10-14T04:00:00Z')], encheck: { totalWorkedMinutes: 540 } })
  expect(r).toMatchObject({ sessions: 1, sessions_nuit: 1, minutes_brutes: 540 })
  expect(r.anomalies).toContain('pauses_non_rapprochees')
  expect(r.anomalies).toContain('bornes_et_exhaustivite_non_verifiees')
})
it('ne compte pas une estimation remplacée et signale une absence ou un écart', () => {
  const attendances = [p('in', '2026-10-13T08:00:00Z'), p('out', '2026-10-13T09:00:00Z', { anomalie: 'sortie_presumee_remplacee' }), p('out', '2026-10-13T10:00:00Z')]
  const r = rapprocherTempsCnss({ ...args, attendances, absences: [{ employee_id: 's', status: 'approuve', start_date: '2026-10-13', end_date: '2026-10-13' }], encheck: { totalWorkedMinutes: 0 } })
  expect(r.minutes_brutes).toBe(120)
  expect(r.anomalies).toContain('absence_et_presence_a_verifier')
  expect(r.anomalies).toContain('minutes_brutes_et_paie_differentes')
})
it('ne fabrique pas une durée pour une entrée ouverte ou des sources inaccessibles', () => {
  expect(rapprocherTempsCnss({ ...args, attendances: [p('in', '2026-10-13T08:00:00Z')] }).anomalies).toContain('entree_sans_sortie')
  expect(rapprocherTempsCnss({ ...args, attendances: null })).toEqual({ disponible: false, anomalies: ['sources_temps_indisponibles'] })
})
