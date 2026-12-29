import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn() }, supabaseEmployee: { from: vi.fn() }, default: { from: vi.fn() } }))
import PayrollService from '../payrollService'
import TaxationService from '../taxationService'

const args = () => ({
  employee: { id: 'e1', enterprise_id: 'ent', first_name: 'Awa', last_name: 'D' },
  profile: { salary_type: 'monthly', base_salary: 220000 },
  settings: { deduct_absence: true, working_days_divisor: 22 },
  enCheckData: { absencesDays: 2, retardsMinutes: 0 },
  periodStart: '2026-10-01', periodEnd: '2026-10-31',
})
const corr = (action, quantite) => ({ type: 'absence', action, base: 2, quantite, motif: 'Correction vérifiée' })
const deduction = slip => slip.deductions.find(d => d.code === 'absence_deduction')?.amount || 0

afterEach(() => vi.restoreAllMocks())
describe('raccordement explicite candidat des corrections de temps au calcul', () => {
  it('conserve le calcul sans correction et distingue remplacement et ajustement', async () => {
    vi.spyOn(TaxationService, 'calculateDetailedPayslip').mockResolvedValue({ contributions: { employee: [], employer: [], totalEmployee: 0, totalEmployer: 0 }, tax: { totalTax: 0 } })
    const source = args()
    const normal = await PayrollService.buildPayrollSlip(source)
    const remplace = await PayrollService.buildPayrollSlip({ ...source, correctionsTemps: [corr('remplacement', 1)] })
    const ajuste = await PayrollService.buildPayrollSlip({ ...source, correctionsTemps: [corr('ajustement', -0.5)] })
    expect(deduction(normal)).toBe(20000)
    expect(deduction(remplace)).toBe(10000)
    expect(deduction(ajuste)).toBe(15000)
    expect(source.enCheckData.absencesDays).toBe(2)
    expect(remplace.sources.encheck).toMatchObject({ absencesDays: 1, absencesDaysAvantCorrection: 2, correctionsTemps: [{ action: 'remplacement', avant: 2, apres: 1 }] })
  })
  it('refuse une base périmée, une paie incompatible et des heures non qualifiées', async () => {
    const source = args()
    await expect(PayrollService.buildPayrollSlip({ ...source, correctionsTemps: [{ ...corr('remplacement', 1), base: 1 }] })).rejects.toThrow(/base des absences/)
    await expect(PayrollService.buildPayrollSlip({ ...source, settings: { ...source.settings, deduct_absence: false }, correctionsTemps: [corr('remplacement', 1)] })).rejects.toThrow(/déduction des absences/)
    await expect(PayrollService.buildPayrollSlip({ ...source, correctionsTemps: [{ type: 'heures_supplementaires', action: 'remplacement', base: 0, quantite: 60, qualification: 'x', motif: 'Vérifié' }] })).rejects.toThrow(/heures/)
  })
})
