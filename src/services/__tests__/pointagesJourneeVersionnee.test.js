import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { __internal, resoudrePointagesJournee } from '../hoursCalculator'

const badge = (id, type, check_time, extra = {}) => ({ id, check_type: type, check_time, ...extra })
const options = (fuseau = 'UTC') => ({
  referenceNow: '2027-01-07T12:00:00Z',
  jourTravailVersionne: { fuseau, resoudreEntree: instant => ({ etat: 'connu', jour: __internal.cleJourDeTravail(new Date(instant), 240, fuseau) }) },
})

describe('jour de pointage versionné : entrée, bascule et fuseau', () => {
  it('rattache une entrée isolée avant 04 h à la veille et conserve la sortie sur cette journée', () => {
    const badges = [badge('in', 'in', '2027-01-06T03:00:00Z'), badge('out', 'out', '2027-01-06T07:00:00Z')]
    const veille = resoudrePointagesJournee(badges, '2027-01-05', options())
    const jour = resoudrePointagesJournee(badges, '2027-01-06', options())
    expect(veille.validPairs.map(p => [p.in.id, p.out.id])).toEqual([['in', 'out']])
    expect(veille.totalSecondes).toBe(4 * 3600)
    expect(jour.firstIn).toBeNull()
    // Les anciens appels conservent leur attribution civile.
    expect(resoudrePointagesJournee(badges, '2027-01-06', { referenceNow: '2027-01-07T12:00:00Z' }).firstIn.id).toBe('in')
  })
  it('ouvre une nouvelle session après une sortie, sans la rattacher artificiellement à la veille', () => {
    const badges = [badge('in1', 'in', '2027-01-05T22:00:00Z'), badge('out1', 'out', '2027-01-06T05:00:00Z'), badge('in2', 'in', '2027-01-06T05:30:00Z')]
    const veille = resoudrePointagesJournee(badges, '2027-01-05', options())
    const jour = resoudrePointagesJournee(badges, '2027-01-06', options())
    expect(veille.validPairs.map(p => [p.in.id, p.out.id])).toEqual([['in1', 'out1']])
    expect(veille.totalSecondes).toBe(7 * 3600)
    expect(veille.lastOut.id).toBe('out1')
    expect(jour.firstIn.id).toBe('in2')
    expect(jour.lastOut).toBeNull()
  })
  it('utilise le fuseau de l’entreprise même si celui du navigateur diffère', () => {
    const badges = [badge('in', 'in', '2027-01-06T03:30:00Z')]
    expect(resoudrePointagesJournee(badges, '2027-01-06', options('Africa/Porto-Novo')).firstIn.id).toBe('in')
    expect(resoudrePointagesJournee(badges, '2027-01-05', options('UTC')).firstIn.id).toBe('in')
  })
  it('ne ferme pas une entrée sur un rebond et ignore la double entrée d’une garde', () => {
    const badges = [badge('in1', 'in', '2027-01-05T22:00:00Z'), badge('rebond', 'out', '2027-01-05T22:00:30Z'), badge('in2', 'in', '2027-01-06T00:30:00Z'), badge('out', 'out', '2027-01-06T05:00:00Z')]
    const r = resoudrePointagesJournee(badges, '2027-01-05', options())
    expect(r.validPairs.map(p => [p.in.id, p.out.id])).toEqual([['in1', 'out']])
    expect(r.totalSecondes).toBe(7 * 3600)
  })
  it('refuse une version inconnue, une ancienne clôture automatique ou une session ambiguë', () => {
    const entree = badge('in', 'in', '2027-01-05T22:00:00Z')
    expect(() => resoudrePointagesJournee([entree], '2027-01-05', { ...options(), jourTravailVersionne: { fuseau: 'UTC', resoudreEntree: () => ({ etat: 'inconnu' }) } })).toThrow('Journée versionnée indisponible')
    expect(() => resoudrePointagesJournee([entree], '2027-01-05', { ...options(), enableAutoClose: true })).toThrow('Journée versionnée indisponible')
    expect(() => resoudrePointagesJournee([entree], '2027-01-05', options('fuseau-invalide'))).toThrow('Journée versionnée indisponible')
    expect(() => resoudrePointagesJournee([badge('out', 'out', '2027-01-05T20:00:00Z'), entree], '2027-01-05', options())).toThrow('Pointages versionnés indisponibles')
    expect(() => resoudrePointagesJournee([entree, badge('out', 'out', '2027-01-05T22:00:00Z')], '2027-01-05', options())).toThrow('Pointages versionnés indisponibles')
    expect(() => resoudrePointagesJournee([entree, badge('out', 'out', '2027-01-06T20:00:00Z')], '2027-01-05', options())).toThrow('Pointages versionnés indisponibles')
  })
})
