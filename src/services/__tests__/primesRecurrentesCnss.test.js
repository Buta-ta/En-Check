import { describe, it, expect, vi, afterEach } from 'vitest'
const mock = vi.hoisted(() => ({ payloads: [], filters: [], visible: true }))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => {
  const q = { update: p => { mock.payloads.push(p); return q }, insert: p => { mock.payloads.push(p); return q },
    eq: (k, v) => { mock.filters.push([k, v]); return q }, is: (k, v) => { mock.filters.push([k, v]); return q },
    select: () => q, maybeSingle: () => Promise.resolve({ data: mock.visible ? { id: 'a' } : null, error: null }),
    then: resolve => Promise.resolve({ error: null }).then(resolve) }
  return q
} }) }))
import PayrollService from '../payrollService'
import TaxationService from '../taxationService'
import { qualifierGainsConnusCnss, ventilerBulletinCnss } from '../../lib/ventilationCnss'

afterEach(() => { vi.restoreAllMocks(); mock.payloads = []; mock.filters = []; mock.visible = true })
describe('primes récurrentes et ventilation CNSS', () => {
  it('enregistre uniquement la qualification explicitement fournie', async () => {
    await PayrollService.saveEmployeeAllowance({ id: 'a', employee_id: 's', enterprise_id: 'e', cnss_rubrique: 'autres', cnss_rubrique_initiale: null })
    expect(mock.payloads[0]).toMatchObject({ cnss_rubrique: 'autres' })
    expect(mock.filters).toContainEqual(['cnss_rubrique', null])
    await PayrollService.saveEmployeeAllowance({ id: 'b', employee_id: 's', enterprise_id: 'e' })
    expect(mock.payloads[1]).not.toHaveProperty('cnss_rubrique')
  })
  it('refuse une modification concurrente ou une qualification initiale inconnue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mock.visible = false
    expect(await PayrollService.saveEmployeeAllowance({ id: 'a', enterprise_id: 'e', cnss_rubrique: 'autres', cnss_rubrique_initiale: 'brut' })).toBe(false)
    expect(mock.filters).toContainEqual(['cnss_rubrique', 'brut'])
    const nb = mock.payloads.length
    expect(await PayrollService.saveEmployeeAllowance({ id: 'a', enterprise_id: 'e', cnss_rubrique: 'autres' })).toBe(false)
    expect(mock.payloads).toHaveLength(nb)
  })
  it('préserve la qualification dans le bulletin et ne double pas la prime dans le brut', async () => {
    vi.spyOn(TaxationService, 'calculateDetailedPayslip').mockResolvedValue({
      contributions: { employee: [], employer: [], totalEmployee: 0, totalEmployer: 0 }, tax: { totalTax: 0 }, taxableIncome: 110000,
    })
    const slip = await PayrollService.buildPayrollSlip({
      employee: { id: 's', enterprise_id: 'e' }, profile: { salary_type: 'monthly', base_salary: 100000 }, settings: {}, enCheckData: {},
      periodStart: '2026-11-01', periodEnd: '2026-11-30',
      recurringAllowances: [{ id: 'a', custom_name: 'Prime', calculation_type: 'fixed', amount: 10000, cnss_rubrique: 'autres' }],
    })
    expect(slip.error).toBeUndefined()
    expect(slip.earnings.find(l => l.allowance_id === 'a')).toMatchObject({ amount: 10000, cnss_rubrique: 'autres' })
    const gains = qualifierGainsConnusCnss(slip.earnings, 'BJ')
    const result = ventilerBulletinCnss({ gross_salary: slip.grossSalary, details: { earnings: gains } })
    expect(result.ok).toBe(true)
    expect(result.ventilation).toMatchObject({ brut: 100000, autres: 10000 })
    expect(result.totalPaie).toBe(110000)
    const ancien = gains.map(l => l.allowance_id === 'a' ? { ...l, cnss_rubrique: null } : l)
    expect(ventilerBulletinCnss({ gross_salary: slip.grossSalary, details: { earnings: ancien } }).ok).toBe(false)
  })
})
