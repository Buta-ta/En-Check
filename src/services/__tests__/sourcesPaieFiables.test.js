import { beforeEach, describe, expect, it, vi } from 'vitest'

const etat = vi.hoisted(() => ({ reponses: {}, appels: [] }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: table => {
  const q = {}
  for (const nom of ['select', 'eq', 'gte', 'lte', 'order']) q[nom] = (...args) => { etat.appels.push([table, nom, ...args]); return q }
  q.range = async (...args) => { etat.appels.push([table, 'range', ...args]); return etat.reponses[table].shift() }
  q.maybeSingle = async () => etat.reponses[table].shift()
  return q
} }) }))
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
vi.mock('../featureService', () => ({ default: {
  getOvertimeSettingsParEntreprise: vi.fn(async () => ({ ent: { weekly_threshold: 40 } })),
  loadSchedules: vi.fn(async () => []),
} }))
vi.mock('../holidayService', () => ({ default: {
  getHolidaysForRange: vi.fn(async () => []),
  buildHolidaySet: vi.fn(() => new Set()), buildHolidayMap: vi.fn(() => new Map()),
} }))
vi.mock('../seuilsPointage', () => ({ chargerSeuilsPointage: vi.fn(async () => ({ chargement: 'base' })) }))

import PayrollService from '../payrollService'
import FeatureService from '../featureService'
import HolidayService from '../holidayService'

const row = id => ({ id, enterprise_id: 'ent' })
const charger = () => PayrollService.loadPayrollSourceData('ent', '2027-01-01', '2027-01-31')
beforeEach(() => {
  vi.clearAllMocks()
  etat.appels = []
  etat.reponses = {
    employees: [{ data: [row('p')], count: 1 }],
    attendances: [{ data: [row('a')], count: 1 }],
    absences: [{ data: [], count: 0 }],
    enterprises: [{ data: { id: 'ent', country_code: 'BJ', module_planning: false }, error: null }],
  }
})

describe('sources de paie : échec visible plutôt que listes inventées', () => {
  it('raccorde au service réel les trois lectures contrôlées et les services stricts', async () => {
    const result = await charger()
    expect(result.employees).toEqual([row('p')]); expect(result.attendances).toEqual([row('a')]); expect(result.absences).toEqual([])
    for (const table of ['employees', 'attendances', 'absences']) {
      expect(etat.appels).toContainEqual([table, 'range', 0, 499])
      expect(etat.appels.some(a => a[0] === table && a[1] === 'select' && a[3]?.count === 'exact')).toBe(true)
    }
    expect(FeatureService.loadSchedules).toHaveBeenCalledWith('ent', { strict: true })
    expect(FeatureService.getOvertimeSettingsParEntreprise).toHaveBeenCalledWith(['ent'], { strict: true })
    expect(HolidayService.getHolidaysForRange).toHaveBeenCalledWith('ent', '2027-01-01', '2027-01-31', { strict: true })
  })
  it.each(['employees', 'attendances', 'absences'])('refuse une erreur ou troncature de %s sans renvoyer un lot vide', async table => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    etat.reponses[table] = [{ data: null, error: { message: 'refus' }, count: null }]
    await expect(charger()).rejects.toThrow('Données source de paie indisponibles')
    etat.reponses = { employees: [{ data: [row('p')], count: 1 }], attendances: [{ data: [row('a')], count: 1 }], absences: [{ data: [], count: 0 }], enterprises: [{ data: { id: 'ent', country_code: 'BJ', module_planning: false } }] }
    etat.reponses[table] = [{ data: [row('x')], count: 2 }]
    await expect(charger()).rejects.toThrow('Données source de paie indisponibles')
    vi.restoreAllMocks()
  })
  it('refuse une erreur de réglage ou une entreprise inaccessible', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(FeatureService.getOvertimeSettingsParEntreprise).mockRejectedValueOnce(new Error('réseau'))
    await expect(charger()).rejects.toThrow('Données source de paie indisponibles')
    etat.reponses = { employees: [{ data: [row('p')], count: 1 }], attendances: [{ data: [row('a')], count: 1 }], absences: [{ data: [], count: 0 }], enterprises: [{ data: null, error: { message: 'refus' } }] }
    await expect(charger()).rejects.toThrow('Données source de paie indisponibles')
    vi.restoreAllMocks()
  })
  it('refuse la perte des fériés ou du planning au lieu de les considérer absents', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(HolidayService.getHolidaysForRange).mockRejectedValueOnce(new Error('réseau'))
    await expect(charger()).rejects.toThrow('Données source de paie indisponibles')
    etat.reponses = { employees: [{ data: [row('p')], count: 1 }], attendances: [{ data: [row('a')], count: 1 }], absences: [{ data: [], count: 0 }], enterprises: [{ data: { id: 'ent', country_code: 'BJ', module_planning: false } }] }
    vi.mocked(FeatureService.loadSchedules).mockRejectedValueOnce(new Error('réseau'))
    await expect(charger()).rejects.toThrow('Données source de paie indisponibles')
    vi.restoreAllMocks()
  })
})
