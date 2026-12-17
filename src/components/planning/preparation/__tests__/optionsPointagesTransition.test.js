import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../lib/supabase', () => ({ supabase: { from: vi.fn() }, supabaseEmployee: { from: vi.fn() }, default: { from: vi.fn() } }))
import { resoudrePointagesJournee } from '../../../../services/hoursCalculator'
import { optionsPointagesTransition } from '../optionsPointagesTransition'

const ancienne = { enableAutoClose: true, employeeSchedule: { use_custom_hours: true, custom_start_time: '08:00', custom_end_time: '17:00' }, defaultSchedule: { start_time: '08:00', end_time: '17:00' }, referenceNow: '2027-01-07T12:00:00Z', enterpriseCfg: { timezone: 'UTC' } }
const entree = { id: 'in', check_type: 'in', check_time: '2027-01-06T08:00:00Z' }

describe('protection des pointages du Planning en transition interne', () => {
  it('ne modifie pas les options du parcours historique ni des jours anciens', () => {
    expect(optionsPointagesTransition({ actif: false, options: ancienne })).toBe(ancienne)
    expect(optionsPointagesTransition({ actif: true, lecture: { systeme: 'ancien' }, options: ancienne })).toBe(ancienne)
  })
  it.each([{ systeme: 'versionne' }, undefined, { systeme: 'inconnu' }])('ne fabrique pas de sortie depuis une ancienne grille pour %s', lecture => {
    const options = optionsPointagesTransition({ actif: true, lecture, options: ancienne })
    expect(options).toMatchObject({ enableAutoClose: false, employeeSchedule: null, defaultSchedule: null, plan: null })
    const result = resoudrePointagesJournee([entree], '2027-01-06', options)
    expect(result.firstIn.id).toBe('in')
    expect(result.lastOut).toBeNull()
    expect(result.validPairs).toEqual([])
    expect(result.totalSecondesPresumes).toBe(0)
    expect(ancienne.enableAutoClose).toBe(true)
  })
  it('conserve les sorties réellement pointées et leur durée', () => {
    const options = optionsPointagesTransition({ actif: true, lecture: { systeme: 'versionne' }, options: ancienne })
    const sortie = { id: 'out', check_type: 'out', check_time: '2027-01-06T16:00:00Z' }
    const result = resoudrePointagesJournee([entree, sortie], '2027-01-06', options)
    expect(result.lastOut.id).toBe('out')
    expect(result.totalSecondes).toBe(8 * 3600)
  })
})
