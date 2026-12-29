import { beforeEach, expect, it, vi } from 'vitest'

const query = vi.hoisted(() => ({ original: null, filtres: [] }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => {
  const q = { select: () => q, eq: (cle, valeur) => { query.filtres.push([cle, valeur]); return q }, maybeSingle: async () => ({ data: query.original }) }
  return q
} } }))
vi.mock('../payrollService', () => ({ default: {
  getEmployeeEnCheckData: vi.fn(() => ({})),
  buildPayrollSlip: vi.fn(async ({ employee, profile }) => ({ employee, profile, grossSalary: profile.base_salary, earnings: [], sources: {} })),
} }))
vi.mock('../tauxHeuresComplementairesService', () => ({ optionsHeuresComplementaires: () => ({}) }))
import PayrollService from '../payrollService'
import { recalculerRectificationHistorique, separerCalculsPaie } from '../recalculRectificationHistorique'

const employee = { id: 's1', salaire_base: 200000 }
const profilObserve = { employee_id: 's1', base_salary: 200000 }
const contexte = { request: 3, enterpriseId: 'e1', periodStart: '2026-10-01', periodEnd: '2026-10-31', sourceData: {}, contextes: new Map([['s1', { argsCalcul: { employee, profile: profilObserve }, profilObserve }]]) }
const params = () => ({ protection: { bulletin: { id: 'b1' } }, employeeId: 's1', contexte, contexteRef: { current: contexte }, requestRef: { current: 3 }, enterpriseId: 'e1', periodStart: '2026-10-01', periodEnd: '2026-10-31' })
beforeEach(() => {
  vi.clearAllMocks(); query.filtres = []
  query.original = { id: 'b1', employee_id: 's1', status: 'sent', is_deleted: false, is_rectification: false, est_vivant: true, details: { profile: { salary_type: 'monthly', base_salary: 249999 } } }
})
it('recalcule avec le montant historique et un original lu dans le périmètre demandé', async () => {
  const slip = await recalculerRectificationHistorique(params())
  expect(slip.grossSalary).toBe(249999)
  expect(PayrollService.buildPayrollSlip).toHaveBeenCalledWith(expect.objectContaining({ profile: expect.objectContaining({ base_salary: 249999 }) }))
  expect(query.filtres).toEqual(expect.arrayContaining([['id', 'b1'], ['enterprise_id', 'e1'], ['employee_id', 's1'], ['period_start', '2026-10-01'], ['period_end', '2026-10-31']]))
})
it('refuse un historique absent ou un aperçu devenu périmé', async () => {
  query.original.details = {}
  await expect(recalculerRectificationHistorique(params())).rejects.toThrow(/historique/)
  const p = params(); p.requestRef.current = 4
  await expect(recalculerRectificationHistorique(p)).rejects.toThrow(/aperçu a changé/)
  expect(PayrollService.buildPayrollSlip).not.toHaveBeenCalled()
})

it('isole les salariés incomplets et expose leur motif', () => {
  const { rows, echecs } = separerCalculsPaie([{ status: 'fulfilled', value: { id: 1 } }, { status: 'rejected', reason: new Error('profil à compléter') }], [{ first_name: 'A' }, { first_name: 'B' }])
  expect(rows).toEqual([{ id: 1 }])
  expect(echecs).toEqual(['B : profil à compléter'])
})

it('reprend les éléments photographiés plutôt que les primes et prêts actuels', async () => {
  const photo = { version: 1, recurringAllowances: [{ id: 'a', amount: 1000, calculation_type: 'fixed' }], periodBonuses: [], recurringDeductions: [{ id: 'p', monthly_amount: 500, remaining_balance: 0 }], periodDeductions: [] }
  query.original.details.elements_paie_snapshot = photo
  const slip = await recalculerRectificationHistorique(params())
  expect(PayrollService.buildPayrollSlip).toHaveBeenCalledWith(expect.objectContaining({ recurringAllowances: [expect.objectContaining({ amount: 1000 })], recurringDeductions: [expect.objectContaining({ remaining_balance: 0 })] }))
  expect(slip.elementsPaieSnapshot).toEqual(photo)
  expect(slip.elementsPaieHistoriqueNonEtabli).toBeUndefined()
})
it('identifie les anciens bulletins sans photographie des éléments', async () => {
  const slip = await recalculerRectificationHistorique(params())
  expect(slip.elementsPaieHistoriqueNonEtabli).toBe(true)
  expect(slip.elementsPaieSnapshot).toBeUndefined()
})
