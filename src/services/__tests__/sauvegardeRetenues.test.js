import { afterEach, describe, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ payload: null, filters: [], visible: true }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => {
  const q = { update: p => { mock.payload = p; return q }, insert: p => { mock.payload = p; return q },
    eq: (k, v) => { mock.filters.push([k, v]); return q }, is: (k, v) => { mock.filters.push([k, v]); return q },
    select: () => q, maybeSingle: async () => ({ data: mock.visible ? { id: 'd' } : null, error: null }),
    then: resolve => Promise.resolve({ error: null }).then(resolve) }
  return q
} }) }))
import PayrollService from '../payrollService'
afterEach(() => { vi.restoreAllMocks(); mock.payload = null; mock.filters = []; mock.visible = true })
const ancien = { id: 'd', enterprise_id: 'e', employee_id: 's', name: 'Prêt', code: 'loan', calculation_type: 'remaining', monthly_amount: 5000, total_amount: 60000, remaining_balance: 0, status: 'completed', is_active: true, updated_at: '2026-01-01T00:00:00Z' }
describe('modification des retenues existantes', () => {
  it('ne réécrit ni le solde ni le capital ni le statut d’un prêt', async () => {
    expect(await PayrollService.saveEmployeeDeduction(ancien)).toBe(true)
    for (const c of ['remaining_balance', 'total_amount', 'status', 'is_active', 'created_by', 'calculation_type']) expect(mock.payload).not.toHaveProperty(c)
    expect(mock.filters).toContainEqual(['enterprise_id', 'e'])
    expect(mock.filters).toContainEqual(['employee_id', 's'])
    expect(mock.filters).toContainEqual(['updated_at', ancien.updated_at])
  })
  it('refuse un conflit, une ligne invisible ou une version initiale absente', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mock.visible = false
    expect(await PayrollService.saveEmployeeDeduction(ancien)).toBe(false)
    mock.payload = null
    const { updated_at: _version, ...sansVersion } = ancien
    expect(await PayrollService.saveEmployeeDeduction(sansVersion)).toBe(false)
    expect(mock.payload).toBeNull()
  })
  it('conserve un solde nul lors d’une création explicite', async () => {
    const { id: _id, ...creation } = ancien
    expect(await PayrollService.saveEmployeeDeduction(creation)).toBe(true)
    expect(mock.payload.remaining_balance).toBe(0)
  })
})
