import { describe, expect, it } from 'vitest'
import { construireBulletinPaie } from '../construireBulletinPaie'

describe('photographie du bulletin', () => {
  it('conserve les sources et la révision de paie sans modifier le calcul', () => {
    const snapshot = { version: 1, recurringAllowances: [], recurringDeductions: [], periodBonuses: [], periodDeductions: [] }
    const row = { employee: { id: 's1', hire_date: '2020-01-01' }, grossSalary: 100000, grossSalaryNonArrondi: 99999.6, netSalary: 90000, totalDeductions: 10000, earnings: [{ source: 'period_bonus', amount: 5000 }], deductions: [], elementsPaieSnapshot: snapshot, elementsPaieRevision: 3, sources: { encheck: { totalWorkedMinutes: 4103 } } }
    const result = construireBulletinPaie(row, { enterpriseId: 'e1', periodStart: '2026-10-01', periodEnd: '2026-10-31', enterpriseData: { currency: 'XOF' }, enterpriseName: 'Entreprise', payrollSettings: {}, cumuls: {}, overtime: null, leaveBalances: {}, getWorkingDaysInMonth: 22, admin: { id: 'a1' }, sentAt: '2026-11-01T00:00:00Z' })
    expect(result).toMatchObject({ enterprise_id: 'e1', employee_id: 's1', gross_salary: 100000, net_salary: 90000, bonuses_total: 5000, worked_hours: 4103 / 60, sent_by: 'a1', sent_at: '2026-11-01T00:00:00Z', details: { brut_non_arrondi: 99999.6, elements_paie_snapshot: snapshot, elements_paie_revision: 3, working_days_in_month: 22 } })
  })
})
