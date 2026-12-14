import { beforeEach, describe, expect, it, vi } from 'vitest'
const { state, calls } = vi.hoisted(() => ({ state: {}, calls: [] }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: table => {
  calls.push({ table })
  let global = false
  const result = () => ({ data: table === 'enterprises' ? state.enterprise : table === 'enterprise_holiday_overrides' ? state.overrides : global ? state.globals : state.own,
    error: state.failure === (table === 'public_holidays' ? global ? 'globals' : 'own' : table) ? Error('Lecture refusée') : null })
  const chain = {
    select: () => chain,
    eq: (key, value) => { calls.push({ table, key, value }); return chain },
    is: () => { global = true; return chain },
    or: filter => { calls.push({ filter }); return chain },
    order: async () => result(), maybeSingle: async () => result(),
    then: (ok, ko) => Promise.resolve(result()).then(ok, ko),
  }
  return chain
} }) }))
import HolidayService from '../holidayService'
const holiday = (id, country = 'BJ', enterprise = null, extra = {}) => ({
  id, name: id, country_code: country, enterprise_id: enterprise,
  date: '2000-01-01', is_recurring: true, is_worked: false, ...extra,
})
beforeEach(() => {
  calls.length = 0
  Object.assign(state, { enterprise: { id: 'e1', country_code: 'BJ' }, globals: [holiday('bj'), holiday('fr', 'FR'), holiday('sans', null)],
    own: [holiday('own', 'FR', 'e1', { date: '2026-10-16', is_recurring: false }), holiday('other', 'BJ', 'e2')], overrides: [], failure: null })
  HolidayService._invalidateCache()
})
describe('périmètre strict du registre et des consommateurs partagés', () => {
  it('demande le pays et jamais toutes les fêtes', async () => {
    await HolidayService.getRegisterForEnterprise('e1')
    expect(calls.find(c => c.filter)?.filter).toBe('country_code.eq.BJ')
    expect(calls).toContainEqual({ table: 'public_holidays', key: 'enterprise_id', value: 'e1' })
  })
  it('exclut étrangers, sans pays et autre entreprise même si le backend renvoie trop large', async () => {
    const result = await HolidayService.getRegisterForEnterprise('e1')
    expect(result.globals.map(h => h.id)).toEqual(['bj'])
    expect(result.own.map(h => h.id)).toEqual(['own'])
  })
  it('un ancien override actif étranger ne contourne plus le pays', async () => {
    state.overrides = [{ holiday_id: 'fr', is_enabled: true }, { holiday_id: 'sans', is_enabled: true }]
    expect((await HolidayService.getHolidaysForEnterprise('e1', 2026, { strict: true })).map(h => h.id)).toEqual(['bj', 'own'])
  })
  it('un jour désactivé reste dans le registre mais pas dans les calculs', async () => {
    state.overrides = [{ holiday_id: 'bj', is_enabled: false }]
    expect((await HolidayService.getRegisterForEnterprise('e1')).globals).toHaveLength(1)
    expect((await HolidayService.getHolidaysForEnterprise('e1', 2026, { strict: true })).map(h => h.id)).toEqual(['own'])
  })
  it('sans pays, aucune requête globale et uniquement les jours propres', async () => {
    state.enterprise.country_code = null
    expect((await HolidayService.getHolidaysForEnterprise('e1', 2026, { strict: true })).map(h => h.id)).toEqual(['own'])
    expect(calls.filter(c => c.table === 'public_holidays' && !c.key)).toHaveLength(1)
    expect(calls.some(c => c.filter)).toBe(false)
  })
  it.each(['BEN', ' bj ', 'BJ'])('normalise le pays %s', async code => {
    state.enterprise.country_code = code
    expect((await HolidayService.getRegisterForEnterprise('e1')).country).toBe('BJ')
  })
  it('un code mal formé ne fabrique pas de filtre PostgREST', async () => {
    state.enterprise.country_code = 'BJ,country_code.eq.FR'
    expect((await HolidayService.getRegisterForEnterprise('e1')).globals).toEqual([])
    expect(calls.some(c => c.filter)).toBe(false)
  })
  it('les récurrences sont projetées, pas filtrées par année en SQL', async () => {
    expect((await HolidayService.getHolidaysForEnterprise('e1', 2027, { strict: true }))[0].date).toBe('2027-01-01')
    expect(calls.some(c => c.key === 'date' || c.filter?.includes('2027'))).toBe(false)
  })
  it('ne fabrique pas le 29 février d’une année non bissextile', async () => {
    state.globals = [holiday('leap', 'BJ', null, { date: '2024-02-29' })]
    state.own = []
    expect(await HolidayService.getHolidaysForEnterprise('e1', 2025, { strict: true })).toEqual([])
    expect((await HolidayService.getHolidaysForEnterprise('e1', 2028, { strict: true }))[0].date).toBe('2028-02-29')
  })
  it('le jour propre gagne à date identique', async () => {
    state.own = [holiday('own', 'FR', 'e1', { is_worked: true })]
    const result = await HolidayService.getHolidaysForEnterprise('e1', 2026, { strict: true })
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 'own', is_worked: true })
  })
  it.each(['enterprises', 'globals', 'own', 'enterprise_holiday_overrides'])('propage la panne de %s', async failure => {
    state.failure = failure
    await expect(HolidayService.getRegisterForEnterprise('e1')).rejects.toThrow('Lecture refusée')
  })
  it('ne retombe pas sur toutes les entreprises en l’absence de sélection', async () => {
    await expect(HolidayService.getRegisterForEnterprise(null)).rejects.toThrow('Choisissez')
    expect(calls).toEqual([])
  })
  it('refuse une entreprise inexistante', async () => {
    state.enterprise = null
    await expect(HolidayService.getRegisterForEnterprise('e1')).rejects.toThrow('introuvable')
  })
})
