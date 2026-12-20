// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const { requests } = vi.hoisted(() => ({ requests: [] }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: table => {
  const request = { table, filters: [] }; requests.push(request)
  const query = {
    insert: value => { request.insert = value; return query },
    update: value => { request.update = value; return query },
    delete: () => { request.delete = true; return query },
    eq: (key, value) => { request.filters.push([key, value]); return query },
    then: (ok, ko) => Promise.resolve({ error: null }).then(ok, ko),
  }; return query
} }) }))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
import HolidayService from '../holidayService'
beforeEach(() => { requests.length = 0; HolidayService._invalidateCache(); vi.stubGlobal('localStorage', { getItem: () => '{"id":"admin-1"}', setItem: vi.fn() }) })
afterEach(() => vi.unstubAllGlobals())
describe('écritures du registre', () => {
  it('crée dans l’entreprise fournie, en conservant une majoration zéro', async () => {
    expect(await HolidayService.createHoliday('e1', { name: ' Maison ', date: '2026-10-16', overtime_rate: '0', country_code: 'BJ' })).toEqual({ success: true })
    expect(requests[0].insert).toMatchObject({ enterprise_id: 'e1', name: 'Maison', overtime_rate: 0, country_code: 'BJ' })
  })
  it('borne la modification à l’ID et l’entreprise et ne rétablit pas 100 pour zéro', async () => {
    await HolidayService.updateHoliday('p1', 'e1', { name: 'Maison', date: '2026-10-16', overtime_rate: 0 })
    expect(requests[0].filters).toEqual([['id', 'p1'], ['enterprise_id', 'e1']])
    expect(requests[0].update.overtime_rate).toBe(0)
  })
  it('borne la suppression à l’ID et à l’entreprise', async () => {
    await HolidayService.deleteHoliday('p1', 'e1')
    expect(requests[0]).toMatchObject({ delete: true, filters: [['id', 'p1'], ['enterprise_id', 'e1']] })
  })
  it('invalide le cache ciblé et notifie les plannings après une écriture confirmée', async () => {
    HolidayService._cache.set('e1_2026', [{ date: '2026-01-01' }])
    HolidayService._cache.set('e10_2026', [{ date: '2026-01-01' }])
    const changement = vi.fn()
    const unsubscribe = HolidayService.subscribeToChanges(changement)

    await HolidayService.updateHoliday('p1', 'e1', { name: 'Maison', date: '2026-10-16' })
    unsubscribe()

    expect(HolidayService._cache.has('e1_2026')).toBe(false)
    expect(HolidayService._cache.has('e10_2026')).toBe(true)
    expect(changement).toHaveBeenCalledWith(expect.objectContaining({ enterpriseId: 'e1' }))
    expect(localStorage.setItem).toHaveBeenCalledWith('encheck:jours-feries:revision', expect.stringContaining('"enterpriseId":"e1"'))
  })
})
