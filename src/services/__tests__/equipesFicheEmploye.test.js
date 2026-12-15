import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ rows: [], error: null, filters: [] }))
vi.mock('../../lib/supabase', () => ({ supabase: {
  from: vi.fn(() => {
    const q = {
      select: () => q,
      eq: (key, value) => { m.filters.push([key, value]); return q },
      is: (key, value) => { m.filters.push([key, value]); return q },
      then: resolve => Promise.resolve({ data: m.rows, error: m.error }).then(resolve),
    }
    return q
  }),
} }))
import { getEmployeeTeams } from '../teamService'

beforeEach(() => { m.rows = []; m.error = null; m.filters = [] })
describe('équipes officielles d’une personne', () => {
  it('ne retient que les équipes actives, non supprimées et de la bonne entreprise', async () => {
    m.rows = [
      { team: { name: 'Atelier', is_active: true, deleted_at: null, enterprise_id: 'e1' } },
      { team: { name: 'Autre entreprise', is_active: true, deleted_at: null, enterprise_id: 'e2' } },
      { team: { name: 'Fermée', is_active: false, deleted_at: null, enterprise_id: 'e1' } },
      { team: { name: 'Supprimée', is_active: true, deleted_at: '2026-01-01', enterprise_id: 'e1' } },
      { team: null },
    ]
    const result = await getEmployeeTeams('p1', 'e1')
    expect(result.data.map(ligne => ligne.team.name)).toEqual(['Atelier'])
    expect(m.filters).toEqual([['employee_id', 'p1'], ['is_active', true], ['removed_at', null]])
  })
  it('distingue une erreur de lecture d’une liste vide', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.error = new Error('refus')
    const result = await getEmployeeTeams('p1', 'e1')
    expect(result.data).toBeNull()
    expect(result.error).toBe(m.error)
    vi.restoreAllMocks()
  })
})
