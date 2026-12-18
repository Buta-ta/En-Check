import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Tests de propagation applicative, pas une simulation de la future garde SQL.
// Les codes ci-dessous sont des sentinelles de test, pas un contrat serveur.
const etat = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../lib/db', () => ({ db: () => ({
  rpc: etat.rpc,
  from: table => {
    const q = {}
    for (const nom of ['select', 'eq', 'gte', 'lte', 'lt', 'order']) q[nom] = () => q
    q.range = async () => ({ data: [], count: 0, error: null })
    q.maybeSingle = async () => ({ data: table === 'enterprises'
      ? { id: 'ent', country_code: 'BJ', module_planning: true, timezone: 'UTC' } : null, error: null })
    return q
  },
}) }))
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
vi.mock('../featureService', () => ({ default: {
  getOvertimeSettingsParEntreprise: vi.fn(), loadSchedules: vi.fn(),
} }))
vi.mock('../holidayService', () => ({ default: {
  getHolidaysForRange: vi.fn(), buildHolidaySet: () => new Set(), buildHolidayMap: () => new Map(),
} }))
vi.mock('../seuilsPointage', () => ({ chargerSeuilsPointage: vi.fn(async () => ({ chargement: 'base' })) }))

import PayrollService from '../payrollService'
import FeatureService from '../featureService'
import HolidayService from '../holidayService'
import { chargerCasesPaie } from '../casesPaie'

const args = { enterpriseId: 'ent', employeeIds: ['emp'], debut: '2027-01-04', fin: '2027-01-05', fuseau: 'UTC' }
const refus = () => new Error('Sentinelle de test : lecteur incompatible')
beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  FeatureService.loadSchedules.mockResolvedValue([])
  FeatureService.getOvertimeSettingsParEntreprise.mockResolvedValue({ ent: { weekly_threshold: 40 } })
  HolidayService.getHolidaysForRange.mockResolvedValue([])
})
afterEach(() => vi.restoreAllMocks())

describe('paie : ne pas avaler un refus explicite des sources', () => {
  it.each([false, true])('un refus de grille bloque le chargement, recette=%s, même sans salarié ni badge', async recette => {
    const erreur = refus()
    FeatureService.loadSchedules.mockRejectedValueOnce(erreur)
    const calcul = vi.spyOn(PayrollService, 'getEmployeeEnCheckData')
    const bulletin = vi.spyOn(PayrollService, 'buildPayrollSlip')
    await expect(PayrollService.loadPayrollSourceData('ent', args.debut, args.fin, { casesPartageesInterne: recette }))
      .rejects.toMatchObject({ message: expect.stringContaining('Aucun calcul'), cause: erreur })
    expect(FeatureService.loadSchedules).toHaveBeenCalledWith('ent', { strict: true })
    expect(calcul).not.toHaveBeenCalled()
    expect(bulletin).not.toHaveBeenCalled()
  })

  it.each([
    { data: null, error: { message: 'Lecteur incompatible' } },
    { data: { enterprise_id: 'ent', date_minimale: '2026-01-01', lignes: [] }, error: { message: 'Lecteur incompatible' } },
  ])('une erreur RPC ne devient pas une absence de cases, même avec lignes vides : %#', async reponse => {
    etat.rpc.mockResolvedValueOnce(reponse)
    await expect(chargerCasesPaie({ rpc: etat.rpc }, args)).rejects.toThrow(/indisponible/)
    expect(etat.rpc).toHaveBeenCalledOnce()
  })

  it('un refus réseau de la lecture de cases ne produit pas de grille de repli', async () => {
    etat.rpc.mockRejectedValueOnce(refus())
    await expect(chargerCasesPaie({ rpc: etat.rpc }, args)).rejects.toThrow(/indisponible/)
    expect(etat.rpc).toHaveBeenCalledOnce()
  })

  it('un refus pendant la relecture de fraîcheur interdit de valider la source initiale', async () => {
    const erreur = refus()
    vi.spyOn(PayrollService, 'loadPayrollSourceData').mockRejectedValueOnce(erreur)
    const source = { planningPaie: { lecture: { enterpriseId: 'ent' } } }
    await expect(PayrollService.verifierPlanningPaieSource(source, args.debut, args.fin)).rejects.toBe(erreur)
  })
})

// À rendre exécutables une fois le mécanisme/version serveur publié par A.
// Aucun champ, code SQLSTATE ou endpoint de garde n'est inventé ici.
describe('contrat serveur de compatibilité : preuves encore manquantes', () => {
  it.todo('entreprise nouveau contrat : le chargement historique direct est refusé, sans option de recette')
  it.todo('état de contrat inconnu ou illisible : refus avant calcul, jamais traité comme désactivé')
  it.todo('appel direct aux adaptateurs de calcul : absence de preuve compatible ne permet pas le repli historique')
  it.todo('RPC historique et SELECT direct : erreur explicite même pour zéro ligne ou plusieurs entreprises, à contre-vérifier par D')
  it.todo('accès SQL privilégié : refus du lecteur incompatible vérifié avec le mécanisme A, sans prétendre contraindre un administrateur SQL arbitraire')
  it.todo('entreprise hors nouveau contrat : résultat historique inchangé, distinct du cas état inconnu')
})
