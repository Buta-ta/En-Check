import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TaxationService from '../taxationService'
import PayrollService from '../payrollService'

const args = (mode, eligible, donnees) => ({
  employee: { id: 'e1', first_name: 'Ada', last_name: 'Test' },
  profile: { salary_type: mode, base_salary: 200000, hourly_rate: 1500, daily_rate: 12000, overtime_eligible: eligible },
  settings: { currency: 'XOF', include_overtime_in_payroll: true },
  enCheckData: { totalWorkedMinutes: 480, totalOvertimeAllMinutes: 0, ...donnees },
  periodStart: '2026-10-01', periodEnd: '2026-10-31',
})

describe('éligibilité et heures supplémentaires constatées', () => {
  beforeEach(() => vi.spyOn(TaxationService, 'calculateDetailedPayslip').mockResolvedValue({ contributions: { employee: [], employer: [], totalEmployer: 0 }, taxes: { employee: [], total: 0 } }))
  afterEach(() => vi.restoreAllMocks())
  for (const mode of ['monthly', 'hourly', 'daily']) {
    it(`bloque la paie ${mode} plutôt que d’écarter des heures travaillées`, async () => {
      await expect(PayrollService.buildPayrollSlip(args(mode, false, { totalOvertimeAllMinutes: 60 }))).rejects.toThrow(/heures supplémentaires constatées.*vérifiez/i)
    })
  }
  it('ne bloque pas les heures du dimanche seules quand aucune heure supplémentaire n’est constatée', async () => {
    const resultat = await PayrollService.buildPayrollSlip(args('monthly', false, { sundayMinutes: 60 }))
    expect(resultat.employee.id).toBe('e1')
    expect(resultat.error).toBeUndefined()
  })
  it('conserve le choix dans la photographie du bulletin', async () => {
    const resultat = await PayrollService.buildPayrollSlip(args('monthly', false, {}))
    expect(resultat.error).toBeUndefined()
    expect(resultat.profile.overtime_eligible).toBe(false)
  })
  it('préserve le comportement des profils sans choix explicite', async () => {
    const resultat = await PayrollService.buildPayrollSlip(args('monthly', null, { totalOvertimeAllMinutes: 60 }))
    expect(resultat.employee.id).toBe('e1')
    expect(resultat.error).toBeUndefined()
  })
})
