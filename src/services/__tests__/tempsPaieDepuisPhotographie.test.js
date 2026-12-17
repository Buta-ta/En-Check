import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { simulerTempsPaieDepuisPhotographie } from '../../../supabase/preparations/horaires/tempsPaieDepuisPhotographie.js'

const ent = 'entreprise', emp = 'personne'
const revision = { type: 'semaine', id: '8' }
const ligne = { systeme: 'versionne', horaire: { etat: 'connu', source: 'general', revision }, parametres: { etat: 'connu', source: 'general', bascule: '04:00:00', tolerance_minutes: 0, revision } }
const periode = { etat: 'disponible', jours: { '2027-01-04': ligne, '2027-01-05': ligne, '2027-01-06': ligne } }
const badge = (id, check_type, check_time) => ({ id, employee_id: emp, enterprise_id: ent, check_type, check_time })
const photographie = {
  ok: true, enterprise_id: ent, debut: '2026-12-27T00:00:00Z', fin_exclusive: '2027-01-16T00:00:00Z',
  badges: [badge('a', 'in', '2027-01-05T22:00:00Z'), badge('b', 'out', '2027-01-06T05:00:00Z'), badge('c', 'in', '2027-01-06T05:30:00Z'), badge('d', 'out', '2027-01-06T09:30:00Z')],
  pauses: [{ id: 'pause', employee_id: emp, enterprise_id: ent, jour: '2027-01-06', debut: '2027-01-06T01:00:00Z', fin: '2027-01-06T01:30:00Z', statut: 'reelle', source: 'pointee' }],
}
const args = { photographie, enterpriseId: ent, employeeId: emp, debut: '2027-01-05', fin: '2027-01-06', fuseau: 'UTC', periode, referenceNow: '2027-01-06T10:00:00Z', seuils: { appariementHeures: 16, gardeMaxHeures: 22, oubliSortieHeures: 12, seuilRebondSecondes: 60 } }

describe('pont privé de temps travaillé pour une simulation de paie', () => {
  it('calcule les sessions sur le jour de leur entrée et déduit la pause nocturne sans produire de montant', () => {
    const r = simulerTempsPaieDepuisPhotographie(args)
    expect(r.usage).toBe('simulation_hors_paie')
    expect(r.jours).toEqual([
      { dateStr: '2027-01-05', totalWorkedSeconds: 23400, totalBrutSecondes: 25200, pausesDeduitesSecondes: 1800 },
      { dateStr: '2027-01-06', totalWorkedSeconds: 14400, totalBrutSecondes: 14400, pausesDeduitesSecondes: 0 },
    ])
    expect(r).not.toHaveProperty('payable')
    expect(r).not.toHaveProperty('montant')
  })
  it('refuse une pause arrondie aux badges si elle chevauche encore une session', () => {
    const pause = { ...photographie.pauses[0], debut: '2027-01-06T04:58:00Z', fin: '2027-01-06T05:30:00Z' }
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, pauses: [pause] } })).toThrow('Pause sans session certaine')
    const dejaSortie = { ...pause, debut: '2027-01-06T05:00:00Z' }
    expect(simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, pauses: [dejaSortie] } }).jours[0].totalWorkedSeconds).toBe(25200)
    const courte = { ...pause, debut: '2027-01-06T01:00:00Z', fin: '2027-01-06T01:00:20Z' }
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, pauses: [courte] } })).toThrow('Pause sans session certaine')
  })
  it('refuse fenêtre trop courte, source indisponible ou périmètre étranger', () => {
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, fin_exclusive: '2027-01-07T00:00:00Z' } })).toThrow('Photographie incomplète')
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, ok: false } })).toThrow('Photographie incomplète')
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, badges: [{ ...photographie.badges[0], enterprise_id: 'autre' }] } })).toThrow('Photographie incohérente')
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, seuils: null })).toThrow('Contexte de simulation indisponible')
  })
  it('ne convertit pas une session incomplète, une pause ouverte ou une ancienne période en zéro', () => {
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, badges: photographie.badges.slice(0, 3) } })).toThrow('Session incomplète')
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, pauses: [{ ...photographie.pauses[0], fin: null }] } })).toThrow('Photographie incohérente')
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, periode: { ...periode, jours: { ...periode.jours, '2027-01-05': { systeme: 'ancien' } } } })).toThrow()
    const pauseHorsSession = { ...photographie.pauses[0], debut: '2027-01-06T10:00:00Z', fin: '2027-01-06T10:30:00Z' }
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, pauses: [pauseHorsSession] } })).toThrow('Pause sans session certaine')
    const sortieInvalide = photographie.badges.map(p => p.id === 'b' ? { ...p, check_time: '2027-01-05T22:00:30Z' } : p)
    expect(() => simulerTempsPaieDepuisPhotographie({ ...args, photographie: { ...photographie, badges: sortieInvalide } })).toThrow('Session incomplète')
  })
})
