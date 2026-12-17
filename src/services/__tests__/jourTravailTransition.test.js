import { describe, expect, it } from 'vitest'
import { jourEntreeTransition } from '../../../supabase/preparations/horaires/jourTravailTransition'

const ligne = (bascule = '04:00:00') => ({ systeme: 'versionne',
  horaire: { etat: 'connu', source: 'personnel', revision: { type: 'semaine', id: '12345678901234567890' } },
  parametres: { etat: 'connu', source: 'personnel', bascule, tolerance_minutes: 0, revision: { type: 'semaine', id: '12345678901234567890' } },
})
const lecture = () => ({ etat: 'disponible', jours: { '2027-01-04': ligne(), '2027-01-05': ligne() } })
const argumentsValides = () => ({ instant: '2027-01-05T03:59:59Z', fuseau: 'UTC', lecture: lecture() })

describe('jour de l’entrée en transition versionnée', () => {
  it('rattache avant et après la bascule sans changer les révisions', () => {
    const args = argumentsValides(), avant = structuredClone(args)
    expect(jourEntreeTransition(args)).toMatchObject({ etat: 'connu', jour: '2027-01-04', basculeMinutes: 240, revisionHoraire: { type: 'semaine', id: '12345678901234567890' } })
    args.instant = '2027-01-05T04:00:00Z'
    expect(jourEntreeTransition(args)).toMatchObject({ etat: 'connu', jour: '2027-01-05', basculeMinutes: 240 })
    args.instant = avant.instant
    expect(args).toEqual(avant)
  })
  it('respecte le fuseau explicite et une bascule connue à minuit', () => {
    const args = argumentsValides(); args.fuseau = 'Africa/Porto-Novo'
    expect(jourEntreeTransition(args)).toMatchObject({ etat: 'connu', jour: '2027-01-05' })
    args.lecture.jours['2027-01-04'].parametres.bascule = null
    args.lecture.jours['2027-01-05'].parametres.bascule = null
    args.instant = '2027-01-05T00:00:00Z'; args.fuseau = 'UTC'
    expect(jourEntreeTransition(args)).toMatchObject({ etat: 'connu', jour: '2027-01-05', basculeMinutes: 0 })
  })
  it('refuse un instant sans fuseau, un fuseau inconnu et les données manquantes', () => {
    expect(jourEntreeTransition(null)).toEqual({ etat: 'inconnu', raison: 'fuseau' })
    for (const instant of [null, '2027-01-05T03:00:00', 'invalide', new Date(NaN)]) {
      expect(jourEntreeTransition({ ...argumentsValides(), instant })).toEqual({ etat: 'inconnu', raison: 'instant' })
    }
    expect(jourEntreeTransition({ ...argumentsValides(), fuseau: 'invalide' })).toEqual({ etat: 'inconnu', raison: 'fuseau' })
    const args = argumentsValides(); delete args.lecture.jours['2027-01-04']
    expect(jourEntreeTransition(args)).toEqual({ etat: 'inconnu', raison: 'source_transition' })
  })
  it('ne déduit pas une bascule inconnue, imprécise, différente ou une lecture ancienne', () => {
    for (const [modifier, raison] of [
      [a => { a.lecture.jours['2027-01-04'].systeme = 'ancien' }, 'source_transition'],
      [a => { a.lecture.jours['2027-01-05'].parametres.etat = 'inconnu' }, 'parametres'],
      [a => { a.lecture.jours['2027-01-05'].parametres.bascule = '04:00:01' }, 'precision_bascule'],
      [a => { a.lecture.jours['2027-01-05'].parametres.bascule = '05:00:00' }, 'bascules_differentes'],
      [a => { delete a.lecture.jours['2027-01-04'].parametres.revision }, 'revision'],
      [a => { delete a.lecture.jours['2027-01-04'].horaire.revision }, 'revision'],
      [a => { a.lecture.jours['2027-01-04'].horaire.etat = 'inconnu' }, 'horaire'],
    ]) {
      const args = argumentsValides(); modifier(args)
      expect(jourEntreeTransition(args)).toEqual({ etat: 'inconnu', raison })
    }
  })
})
