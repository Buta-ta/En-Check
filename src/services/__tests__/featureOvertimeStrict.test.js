import { afterEach, describe, expect, it, vi } from 'vitest'
import FeatureService from '../featureService'
const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('../../lib/db', () => ({ db: () => ({ from }) }))
afterEach(() => { vi.restoreAllMocks(); from.mockReset() })
describe('Lecture stricte des règles des heures supplémentaires', () => {
  it('propage une erreur des réglages en mode strict tout en conservant le comportement par défaut', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ error: new Error('réglages indisponibles') }) }
    from.mockReturnValue(q)
    await expect(FeatureService.getOvertimeSettings('e', { strict: true })).rejects.toThrow('réglages indisponibles')
    expect(await FeatureService.getOvertimeSettings('e')).toEqual(FeatureService.getDefaultOvertimeSettings())
  })
  it('propage une erreur des horaires en mode strict et conserve la liste vide historique sinon', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const q = { select: () => q, eq: () => q, in: () => q, order: () => q, then: resolve => resolve({ error: new Error('horaires indisponibles') }) }
    from.mockReturnValue(q)
    await expect(FeatureService.loadSchedules('e', { strict: true })).rejects.toThrow('horaires indisponibles')
    expect(await FeatureService.loadSchedules('e')).toEqual([])
  })
})
