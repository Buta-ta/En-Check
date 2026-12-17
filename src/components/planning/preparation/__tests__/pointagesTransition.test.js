import { describe, expect, it, vi } from 'vitest'
vi.mock('../../../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { fenetrePointagesTransition, chargerBadgesTransition, calculerPointagesTransition } from '../pointagesTransition'

const revision = { type: 'semaine', id: '8' }
const ligne = { systeme: 'versionne', horaire: { etat: 'connu', source: 'general', revision }, parametres: { etat: 'connu', source: 'general', bascule: '04:00:00', tolerance_minutes: 0, revision } }
const periode = { etat: 'disponible', jours: { '2027-01-04': ligne, '2027-01-05': ligne, '2027-01-06': ligne } }
const badges = [
  { id: 'a', employee_id: 'p', check_type: 'in', check_time: '2027-01-05T22:00:00Z' },
  { id: 'b', employee_id: 'p', check_type: 'out', check_time: '2027-01-06T05:00:00Z' },
  { id: 'c', employee_id: 'p', check_type: 'in', check_time: '2027-01-06T05:30:00Z' },
]
const options = { referenceNow: '2027-01-06T05:40:00Z', enableAutoClose: true }
function clientReponses(reponses) {
  const appels = []
  const client = { from: vi.fn(() => {
    const q = {}
    for (const nom of ['select', 'in', 'gte', 'lt', 'order']) q[nom] = (...args) => { appels.push([nom, ...args]); return q }
    q.range = async (...args) => { appels.push(['range', ...args]); return reponses.shift() }
    return q
  }) }
  return { client, appels }
}

describe('raccordement des pointages à la lecture versionnée', () => {
  it('élargit les deux fenêtres autour du mois sans découper la nuit', () => {
    expect(fenetrePointagesTransition('2027-01-01', '2027-01-31')).toEqual({ debutBadges: '2026-12-23', finBadgesExclusive: '2027-02-10', debutLectures: '2026-12-21', finLectures: '2027-02-11' })
    expect(() => fenetrePointagesTransition('2027-02-30', '2027-03-01')).toThrow()
    expect(() => fenetrePointagesTransition('2027-01-01', '2027-03-01')).toThrow()
  })
  it('pagine les badges sans accepter une réponse étrangère ou incomplète', async () => {
    const cinqCents = Array.from({ length: 500 }, (_, i) => ({ id: String(i), employee_id: 'p' }))
    const { client, appels } = clientReponses([{ data: cinqCents }, { data: [{ id: '500', employee_id: 'p' }] }])
    const resultat = await chargerBadgesTransition(client, { employeeIds: ['p'], debut: '2027-01-01', fin: '2027-01-31', colonnes: 'id,employee_id' })
    expect(resultat).toHaveLength(501)
    expect(appels).toContainEqual(['range', 0, 499]); expect(appels).toContainEqual(['range', 500, 999])
    expect(appels).toContainEqual(['gte', 'check_time', '2026-12-23T00:00:00Z'])
    const autre = clientReponses([{ data: [{ id: 'x', employee_id: 'autre' }] }]).client
    await expect(chargerBadgesTransition(autre, { employeeIds: ['p'], debut: '2027-01-01', fin: '2027-01-31', colonnes: 'id' })).rejects.toThrow('Pointages indisponibles')
    const erreur = clientReponses([{ error: true }]).client
    await expect(chargerBadgesTransition(erreur, { employeeIds: ['p'], debut: '2027-01-01', fin: '2027-01-31', colonnes: 'id' })).rejects.toThrow('Pointages indisponibles')
  })
  it('fait suivre les deux journées par le même moteur et la même lecture', () => {
    const a = calculerPointagesTransition({ raw: badges, date: '2027-01-05', periode, fuseau: 'UTC', options })
    const b = calculerPointagesTransition({ raw: badges, date: '2027-01-06', periode, fuseau: 'UTC', options })
    expect(a.validPairs.map(p => [p.in.id, p.out.id])).toEqual([['a', 'b']])
    expect(a.totalSecondes).toBe(7 * 3600)
    expect(b.firstIn.id).toBe('c'); expect(b.lastOut).toBeNull()
  })
  it('refuse le mélange ancien/versionné et les données manquantes sans repli', () => {
    const mixte = { etat: 'disponible', jours: { ...periode.jours, '2027-01-03': { systeme: 'ancien' } } }
    const ancienne = { id: 'z', employee_id: 'p', check_type: 'in', check_time: '2027-01-03T08:00:00Z' }
    expect(() => calculerPointagesTransition({ raw: [ancienne, ...badges], date: '2027-01-05', periode: mixte, fuseau: 'UTC', options })).toThrow('Pointages indisponibles à la coupure')
    // Une ancienne lecture dans la marge ne bloque pas si aucun badge n'y tombe.
    expect(calculerPointagesTransition({ raw: badges, date: '2027-01-05', periode: mixte, fuseau: 'UTC', options }).firstIn.id).toBe('a')
    expect(() => calculerPointagesTransition({ raw: badges, date: '2027-01-07', periode, fuseau: 'UTC', options })).toThrow('Pointages indisponibles')
    expect(() => calculerPointagesTransition({ raw: badges, date: '2027-01-05', periode, fuseau: 'invalide', options })).toThrow('Pointages indisponibles')
  })
})
