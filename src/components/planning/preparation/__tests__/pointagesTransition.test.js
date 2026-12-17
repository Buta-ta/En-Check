import { describe, expect, it, vi } from 'vitest'
vi.mock('../../../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { fenetrePointagesTransition, chargerBadgesTransition, chargerPausesPointagesTransition, calculerPointagesTransition, pausesAfficheesDesPairesVersionnees } from '../pointagesTransition'

const revision = { type: 'semaine', id: '8' }
const ligne = { systeme: 'versionne', horaire: { etat: 'connu', source: 'general', revision }, parametres: { etat: 'connu', source: 'general', bascule: '04:00:00', tolerance_minutes: 0, revision } }
const periode = { etat: 'disponible', jours: { '2027-01-04': ligne, '2027-01-05': ligne, '2027-01-06': ligne } }
const badges = [
  { id: 'a', employee_id: 'p', check_type: 'in', check_time: '2027-01-05T22:00:00Z' },
  { id: 'b', employee_id: 'p', check_type: 'out', check_time: '2027-01-06T05:00:00Z' },
  { id: 'c', employee_id: 'p', check_type: 'in', check_time: '2027-01-06T05:30:00Z' },
]
const options = { referenceNow: '2027-01-06T05:40:00Z', enableAutoClose: true, pauses: [], pausesCompletes: true }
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
    const { client, appels } = clientReponses([{ data: cinqCents, count: 501 }, { data: [{ id: '500', employee_id: 'p' }], count: 501 }])
    const params = { employeeIds: ['p'], debut: '2027-01-01', fin: '2027-01-31', colonnes: 'id,employee_id' }
    const resultat = await chargerBadgesTransition(client, params)
    expect(resultat).toHaveLength(501)
    expect(appels).toContainEqual(['select', 'id,employee_id', { count: 'exact' }])
    expect(appels).toContainEqual(['range', 0, 499]); expect(appels).toContainEqual(['range', 500, 999])
    expect(appels).toContainEqual(['gte', 'check_time', '2026-12-23T00:00:00Z'])
    const exacte = clientReponses([{ data: cinqCents, count: 500 }])
    expect(await chargerBadgesTransition(exacte.client, params)).toHaveLength(500)
    expect(exacte.appels.filter(a => a[0] === 'range')).toEqual([['range', 0, 499]])
    for (const reponses of [
      [{ data: [{ id: 'x', employee_id: 'autre' }], count: 1 }],
      [{ error: true }],
      [{ data: [{ id: 'x', employee_id: 'p' }], count: null }],
      [{ data: [{ id: 'x', employee_id: 'p' }], count: 2 }],
      [{ data: cinqCents, count: 501 }, { data: [{ id: '500', employee_id: 'p' }], count: 502 }],
      [{ data: cinqCents, count: 501 }, { data: [{ id: '0', employee_id: 'p' }], count: 501 }],
    ]) await expect(chargerBadgesTransition(clientReponses(reponses).client, params)).rejects.toThrow('Pointages indisponibles')
  })
  it('pagine les pauses par entreprise, vérifie le compte exact et refuse une lecture tronquée', async () => {
    const appels = []
    const lignePause = i => ({ id: String(i), employe_id: 'p', enterprise_id: 'e', jour: '2027-01-06', debut: '2027-01-06T01:00:00Z', fin: '2027-01-06T01:30:00Z', statut: 'reelle', source: 'pointee' })
    const creerClient = reponses => ({ rpc: vi.fn((...args) => {
      appels.push(args)
      const q = { order: () => q, range: async () => reponses.shift() }
      return q
    }) })
    const params = { personnes: [{ id: 'p', enterprise_id: 'e' }], debut: '2027-01-05', fin: '2027-01-05' }
    const client = creerClient([{ data: Array.from({ length: 500 }, (_, i) => lignePause(i)), count: 501 }, { data: [lignePause(500)], count: 501 }])
    expect((await chargerPausesPointagesTransition(client, params)).p).toHaveLength(501)
    expect(appels[0]).toEqual(['encheck_pauses_lire', { p_enterprise: 'e', p_du: '2026-12-27', p_au: '2027-01-15' }, { count: 'exact' }])
    const avant = appels.length
    expect((await chargerPausesPointagesTransition(creerClient([{ data: Array.from({ length: 500 }, (_, i) => lignePause(i)), count: 500 }]), params)).p).toHaveLength(500)
    expect(appels.length - avant).toBe(1)
    await expect(chargerPausesPointagesTransition(creerClient([{ data: [lignePause(1)], count: 2 }]), params)).rejects.toThrow('Pauses indisponibles')
    await expect(chargerPausesPointagesTransition(creerClient([{ data: [{ ...lignePause(1), enterprise_id: 'autre' }], count: 1 }]), params)).rejects.toThrow('Pauses indisponibles')
    await expect(chargerPausesPointagesTransition(creerClient([{ data: [lignePause(1)], count: null }]), params)).rejects.toThrow('Pauses indisponibles')
    await expect(chargerPausesPointagesTransition(creerClient([{ data: [{ ...lignePause(1), debut: null }], count: 1 }]), params)).rejects.toThrow('Pauses indisponibles')
    const page = Array.from({ length: 500 }, (_, i) => lignePause(i))
    await expect(chargerPausesPointagesTransition(creerClient([{ data: page, count: 501 }, { data: [lignePause(1)], count: 501 }]), params)).rejects.toThrow('Pauses indisponibles')
    await expect(chargerPausesPointagesTransition(creerClient([{ data: page, count: 501 }, { data: [lignePause(500)], count: 502 }]), params)).rejects.toThrow('Pauses indisponibles')
    const autres = await chargerPausesPointagesTransition(creerClient([{ data: [{ ...lignePause(1), employe_id: 'autre' }], count: 1 }]), params)
    expect(Object.keys(autres)).toEqual([])
  })
  it('refuse un total versionné sans preuve de lecture complète ou si une pause est ouverte', () => {
    const calculer = opts => calculerPointagesTransition({ raw: badges, date: '2027-01-05', periode, fuseau: 'UTC', options: opts })
    expect(() => calculer({ ...options, pausesCompletes: false })).toThrow('Pauses indisponibles')
    expect(() => calculer({ ...options, pauses: [{ debut: '2027-01-06T01:00:00Z', fin: null, statut: 'reelle', source: 'pointee' }] })).toThrow('Pause ouverte')
    const ancien = { etat: 'disponible', jours: Object.fromEntries(Object.keys(periode.jours).map(jour => [jour, { systeme: 'ancien' }])) }
    expect(() => calculerPointagesTransition({ raw: badges, date: '2027-01-05', periode: ancien, fuseau: 'UTC', options: { referenceNow: options.referenceNow } })).not.toThrow()
  })
  it('fait suivre les deux journées par le même moteur et la même lecture', () => {
    const a = calculerPointagesTransition({ raw: badges, date: '2027-01-05', periode, fuseau: 'UTC', options })
    const b = calculerPointagesTransition({ raw: badges, date: '2027-01-06', periode, fuseau: 'UTC', options })
    expect(a.validPairs.map(p => [p.in.id, p.out.id])).toEqual([['a', 'b']])
    expect(a.totalSecondes).toBe(7 * 3600)
    expect(b.firstIn.id).toBe('c'); expect(b.lastOut).toBeNull()
  })
  it('déduit la pause nocturne de la session de son entrée, pas de la session suivante', () => {
    const deuxSessions = [
      ...badges,
      { id: 'd', employee_id: 'p', check_type: 'out', check_time: '2027-01-06T09:30:00Z' },
    ]
    const pauses = [
      { id: 'nuit', debut: '2027-01-06T01:00:00Z', fin: '2027-01-06T01:30:00Z', statut: 'reelle', source: 'pointee' },
      { id: 'matin', debut: '2027-01-06T07:00:00Z', fin: '2027-01-06T07:15:00Z', statut: 'reelle', source: 'pointee' },
    ]
    const opts = { ...options, referenceNow: '2027-01-06T10:00:00Z', pauses }
    const nuit = calculerPointagesTransition({ raw: deuxSessions, date: '2027-01-05', periode, fuseau: 'UTC', options: opts })
    const matin = calculerPointagesTransition({ raw: deuxSessions, date: '2027-01-06', periode, fuseau: 'UTC', options: opts })
    expect(nuit.totalSecondes).toBe(6.5 * 3600)
    expect(nuit.pauseDeduitesSecondes).toBe(30 * 60)
    expect(matin.totalSecondes).toBe(3.75 * 3600)
    expect(matin.pauseDeduitesSecondes).toBe(15 * 60)
    expect(pausesAfficheesDesPairesVersionnees(pauses, nuit.validPairs).map(p => p.id)).toEqual(['nuit'])
    expect(pausesAfficheesDesPairesVersionnees(pauses, matin.validPairs).map(p => p.id)).toEqual(['matin'])
    expect(nuit.pausesDeductibles.map(p => p.id)).toEqual(['nuit'])
    expect(matin.pausesDeductibles.map(p => p.id)).toEqual(['matin'])
  })
  it('sélectionne les pauses des paires sans faire déduire une pause présumée', () => {
    const pauses = [{ id: 'presumee', debut: '2027-01-06T01:00:00Z', fin: '2027-01-06T01:30:00Z', statut: 'presumee', source: 'presumee' }]
    const resultat = calculerPointagesTransition({ raw: badges, date: '2027-01-05', periode, fuseau: 'UTC', options: { ...options, pauses } })
    expect(pausesAfficheesDesPairesVersionnees(pauses, resultat.validPairs).map(p => p.id)).toEqual(['presumee'])
    expect(resultat.pauseDeduitesSecondes).toBe(0)
  })
  it('ne masque pas une pause sur la session à cause de la tolérance des badges ou de l’arrondi', () => {
    const deuxSessions = [...badges, { id: 'd', employee_id: 'p', check_type: 'out', check_time: '2027-01-06T09:30:00Z' }]
    const pause = (debut, fin) => ({ id: 'pause', debut, fin, statut: 'reelle', source: 'pointee' })
    const calculer = (date, p) => calculerPointagesTransition({ raw: deuxSessions, date, periode, fuseau: 'UTC', options: { ...options, referenceNow: '2027-01-06T10:00:00Z', pauses: [p] } })
    const chevauche = pause('2027-01-06T04:58:00Z', '2027-01-06T05:30:00Z')
    expect(() => calculer('2027-01-05', chevauche)).toThrow('Pauses versionnées ambiguës')
    const dejaExclue = pause('2027-01-06T05:00:00Z', '2027-01-06T05:30:00Z')
    expect(calculer('2027-01-05', dejaExclue).totalSecondes).toBe(7 * 3600)
    expect(calculer('2027-01-06', dejaExclue).totalSecondes).toBe(4 * 3600)
    const courte = pause('2027-01-06T07:00:00Z', '2027-01-06T07:00:20Z')
    expect(calculer('2027-01-05', courte).totalSecondes).toBe(7 * 3600)
    expect(() => calculer('2027-01-06', courte)).toThrow('Pauses versionnées ambiguës')
    expect(() => calculer('2027-01-05', pause(null, '2027-01-06T05:30:00Z'))).toThrow('Pauses indisponibles')
  })
  it('refuse une pause partiellement hors session ou deux pauses qui se chevauchent', () => {
    const pause = (debut, fin) => ({ debut, fin, statut: 'reelle', source: 'pointee' })
    const calculer = pauses => calculerPointagesTransition({ raw: badges, date: '2027-01-05', periode, fuseau: 'UTC', options: { ...options, pauses } })
    expect(() => calculer([pause('2027-01-06T04:30:00Z', '2027-01-06T05:30:00Z')])).toThrow('Pauses versionnées ambiguës')
    expect(() => calculer([
      pause('2027-01-06T01:00:00Z', '2027-01-06T02:00:00Z'),
      pause('2027-01-06T01:30:00Z', '2027-01-06T02:30:00Z'),
    ])).toThrow('Pauses versionnées ambiguës')
    expect(calculer([pause('2027-01-05T12:00:00Z', '2027-01-05T13:00:00Z')]).totalSecondes).toBe(7 * 3600)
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
