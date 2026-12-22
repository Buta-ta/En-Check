import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../lib/db', () => ({ db: () => ({}) }))
vi.mock('../rectificationBulletins', () => ({ rectifierBulletin: vi.fn() }))
vi.mock('../tauxHeuresComplementairesService', () => ({ tauxPourPeriode: vi.fn(async () => ({ ok: true, taux: null })) }))
vi.mock('../payrollService', () => ({ default: {
  getPayrollSettings: vi.fn(async () => ({})),
  loadPayrollSourceData: vi.fn(),
  getImportedVariablesMap: vi.fn(async () => new Map()),
  getEmployeePayrollProfiles: vi.fn(async () => [{ employee_id: 's1', salary_type: 'daily' }]),
  getEmployeeEnCheckData: vi.fn(() => ({})),
  getActiveAllowancesForPeriod: vi.fn(async () => []), getActiveDeductionsForPeriod: vi.fn(async () => []),
  getPayrollBonuses: vi.fn(async () => []), getPayrollDeductions: vi.fn(async () => []),
  buildPayrollSlip: vi.fn(async () => ({ earnings: [], sources: {} })),
} }))
import PayrollService from '../payrollService'
import { recalculerPeriode, construireChampsRectification } from '../recalculEntreprisesBjn'

beforeEach(() => vi.clearAllMocks())
describe('traçabilité des pointages en paie rectificative Bénin', () => {
  it('conserve la présence d’une entrée sans sortie sans certifier les heures', async () => {
    PayrollService.loadPayrollSourceData.mockResolvedValue({
      employees: [{ id: 's1' }], countryCode: 'BJ', lecturePointagesCnss: 'reussie',
      attendances: [{ employee_id: 's1', check_type: 'in', check_time: '2026-11-02T08:00:00Z' }],
      seuilsPointage: { chargement: 'base', appariementHeures: 20 },
    })
    const { lignes, echecs } = await recalculerPeriode('e1', '2026-11-01', '2026-11-30')
    expect(echecs).toEqual([])
    const champs = construireChampsRectification({ slipRecalcule: lignes[0].slip })
    expect(champs.details.sources.cnss_qualite).toMatchObject({
      heures_fiables: false, jours_fiables: false, profil_effectif_periode: 'non_verifie',
      diagnostic_pointages: { disponible: true, anomalies: expect.arrayContaining(['entree_sans_sortie']) },
    })
  })
  it('distingue une lecture en échec d’une lecture vide', async () => {
    PayrollService.loadPayrollSourceData.mockResolvedValue({ employees: [{ id: 's1' }], countryCode: 'BJ', lecturePointagesCnss: 'echec', attendances: [] })
    const { lignes } = await recalculerPeriode('e1', '2026-11-01', '2026-11-30')
    expect(lignes[0].slip.sources.cnss_qualite.diagnostic_pointages).toEqual({ disponible: false, anomalies: ['lecture_indisponible'] })
  })
})
