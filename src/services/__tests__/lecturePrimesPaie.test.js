import { afterEach, describe, expect, it, vi } from 'vitest'
const etat = vi.hoisted(() => ({ erreur: true, lignes: [] }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => {
  const q = { select: () => q, eq: () => q, lte: () => q, or: () => q, order: () => q,
    range: async (start, end) => ({ data: etat.erreur ? null : etat.lignes.slice(start, end + 1), error: etat.erreur ? { message: 'refusé' } : null, count: etat.lignes.length }),
    then: (ok, ko) => Promise.resolve({ data: etat.erreur ? null : etat.lignes, error: etat.erreur ? { message: 'refusé' } : null }).then(ok, ko) }
  return q
} }) }))
import PayrollService from '../payrollService'
afterEach(() => { vi.restoreAllMocks(); etat.erreur = true; etat.lignes = [] })
describe('lecture des éléments de paie', () => {
  const lectures = [
    ['getActiveAllowancesForPeriod', ['e', 's', '2026-10-01', '2026-10-31']],
    ['getActiveDeductionsForPeriod', ['e', 's', '2026-10-01', '2026-10-31']],
    ['getPayrollBonuses', ['e', '2026-10-01', '2026-10-31', 's']],
    ['getPayrollDeductions', ['e', '2026-10-01', '2026-10-31', 's']],
  ]
  it.each(['getActiveAllowancesForPeriod', 'getActiveDeductionsForPeriod'])('%s bloque une paie qui chevauche la date d’arrêt', async nom => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    etat.erreur = false; etat.lignes = [{ encheck_arret_date: '2026-11-01' }]
    await expect(PayrollService[nom]('e','s','2026-10-15','2026-11-15',{ strict: true })).rejects.toThrow(/période traverse/)
    await expect(PayrollService[nom]('e','s','2026-10-01','2026-10-31',{ strict: true })).resolves.toHaveLength(1)
  })
  it.each(lectures)('%s distingue une erreur de lecture d’une liste vide pendant le calcul', async (nom, args) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(PayrollService[nom](...args, { strict: true })).rejects.toThrow(/Lecture.*impossible/)
    etat.erreur = false
    await expect(PayrollService[nom](...args, { strict: true })).resolves.toEqual([])
  })
})

it.each(['getPayrollBonuses', 'getPayrollDeductions'])('%s lit les pages complètes et refuse un périmètre étranger', async nom => {
  etat.erreur = false
  etat.lignes = Array.from({ length: 501 }, (_, i) => ({ id: `id${i}`, enterprise_id: 'e', employee_id: 's', period_start: '2026-10-01', period_end: '2026-10-31' }))
  expect(await PayrollService[nom]('e', '2026-10-01', '2026-10-31', 's', { strict: true })).toHaveLength(501)
  etat.lignes[500].employee_id = 'autre'
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await expect(PayrollService[nom]('e', '2026-10-01', '2026-10-31', 's', { strict: true })).rejects.toThrow(/Lecture.*impossible/)
})
