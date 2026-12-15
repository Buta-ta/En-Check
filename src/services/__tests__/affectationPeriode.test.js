import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
import { __internal } from '../hoursCalculator'

function client(affectations, grilles) {
  return { from(table) {
    const reponse = { data: table === 'employee_schedules' ? affectations : grilles, error: null }
    const q = { select: () => q, eq: () => q, or: () => q, then: resolve => Promise.resolve(reponse).then(resolve) }
    return q
  } }
}
const general = { id: 'g1', name: 'Général', is_active: true, is_default: true, start_time: '08:00', end_time: '16:00', work_days: [1, 2, 3, 4, 5], has_break: false }
const affecte = { id: 'a1', name: 'Attribué', is_active: true, is_default: false, start_time: '09:00', end_time: '17:00', work_days: [1, 2, 3, 4, 5], has_break: false, valide_du: '2026-10-22' }
describe('affectation de grille sur une période', () => {
  it('tient compte d’un modèle attribué qui entre en vigueur en cours de période', async () => {
    const result = await __internal.loadPlanningsDeLaPeriode({ supabase: client([{ employee_id: 'p1', is_active: true, use_custom_hours: false, work_schedules: affecte }], [general, affecte]), employeeId: 'p1', enterpriseId: 'e1', startDate: '2026-10-19', endDate: '2026-10-25' })
    expect(result.plansParJour['2026-10-21']).toMatchObject({ grilleId: 'g1', sourcePlanning: 'defaut', start_time: '08:00' })
    expect(result.plansParJour['2026-10-22']).toMatchObject({ grilleId: 'a1', sourcePlanning: 'affecte', start_time: '09:00' })
  })
  it('n’utilise pas un modèle affecté appartenant à une autre entreprise', async () => {
    const etranger = { ...affecte, enterprise_id: 'e2' }
    const result = await __internal.loadPlanningsDeLaPeriode({ supabase: client([{ employee_id: 'p1', is_active: true, work_schedules: etranger }], [general]), employeeId: 'p1', enterpriseId: 'e1', startDate: '2026-10-22', endDate: '2026-10-22' })
    expect(result.plansParJour['2026-10-22']).toMatchObject({ grilleId: 'g1', sourcePlanning: 'defaut' })
  })
  it('ne retient pas une affectation inactive dans le résolveur journalier', () => {
    const result = __internal.construirePlanningsParJour({ affectations: [{ is_active: false, work_schedules: affecte }], grilles: [general], startDate: '2026-10-22', endDate: '2026-10-22' })
    expect(result['2026-10-22']).toMatchObject({ grilleId: 'g1', sourcePlanning: 'defaut' })
  })
})
