import { describe, expect, it } from 'vitest'
import { resoudreCasePlanning } from '../resoudreCasePlanning'

const jour = '2028-02-28'
const horaire = (debut = '08:00') => ({ debut, fin: '17:00', pause: false, pauseDebut: null, pauseFin: null })
const base = (h = horaire()) => ({ etat: 'horaire', horaire: h })
const ligne = (patch = {}) => ({ jour, actif: true, ...horaire('09:00'), repriseGeneral: false, revision: '1', ...patch })
const entree = (patch = {}) => ({ jour, personnelle: null, generale: null, basePersonnelle: null, baseGenerale: base(), ...patch })

describe('priorité des cases et des horaires existants', () => {
  it('donne la priorité à la case personnelle puis à la base personnelle', () => {
    const r = resoudreCasePlanning(entree({ personnelle: ligne(), generale: ligne({ debut: '10:00' }), basePersonnelle: base(horaire('11:00')) }))
    expect(r).toMatchObject({ etat: 'horaire', source: 'personnel', horaire: { debut: '09:00' } })
    expect(resoudreCasePlanning(entree({ generale: ligne(), basePersonnelle: base(horaire('11:00')) }))).toMatchObject({ source: 'personnel', horaire: { debut: '11:00' } })
  })
  it('hérite explicitement de la case générale, puis de la base générale', () => {
    const retour = ligne({ actif: false, debut: null, fin: null, pause: false, repriseGeneral: true })
    expect(resoudreCasePlanning(entree({ personnelle: retour, generale: ligne(), basePersonnelle: base(horaire('11:00')) }))).toMatchObject({ source: 'general', horaire: { debut: '09:00' } })
    expect(resoudreCasePlanning(entree({ personnelle: retour, basePersonnelle: base(horaire('11:00')) }))).toMatchObject({ source: 'general', horaire: { debut: '08:00' } })
  })
  it('respecte les repos personnels et généraux sans les remplacer par une base', () => {
    const repos = ligne({ actif: false, debut: null, fin: null, pause: false })
    expect(resoudreCasePlanning(entree({ personnelle: repos, generale: ligne() }))).toEqual({ etat: 'repos', source: 'personnel' })
    expect(resoudreCasePlanning(entree({ generale: repos }))).toEqual({ etat: 'repos', source: 'general' })
    expect(resoudreCasePlanning(entree({ basePersonnelle: { etat: 'repos' }, generale: ligne() }))).toEqual({ etat: 'repos', source: 'personnel' })
  })
  it('n’invente ni pause, ni horaire en cas de lecture incomplète ou invalide', () => {
    expect(resoudreCasePlanning(entree({ personnelle: undefined }))).toEqual({ etat: 'inconnu' })
    expect(resoudreCasePlanning(entree({ basePersonnelle: { etat: 'inconnu' }, generale: ligne() }))).toEqual({ etat: 'inconnu' })
    expect(resoudreCasePlanning(entree({ baseGenerale: base({ ...horaire(), pause: null }) }))).toEqual({ etat: 'inconnu' })
    expect(resoudreCasePlanning(entree({ generale: ligne({ jour: '2028-02-29' }) }))).toEqual({ etat: 'inconnu' })
    expect(resoudreCasePlanning(entree({ generale: ligne({ repriseGeneral: true, actif: false, debut: null, fin: null }) }))).toEqual({ etat: 'inconnu' })
  })
})
