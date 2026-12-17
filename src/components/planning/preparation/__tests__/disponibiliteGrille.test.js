import { describe, expect, it } from 'vitest'
import { grilleTransitionComplete } from '../disponibiliteGrille'

const personnes = [{ id: 'p', enterprise_id: 'e' }]
const dates = ['2027-01-04', '2027-01-05']
const ancien = { systeme: 'ancien' }
const repos = { systeme: 'versionne', horaire: { etat: 'repos', source: 'general' } }
const connu = { systeme: 'versionne', horaire: { etat: 'connu', source: 'personnel', plan: { start_time: '08:00', end_time: '17:00', work_days: [2], has_break: false, break_start: null, break_end: null } } }
const lecture = jours => ({ etat: 'disponible', personnes: { p: { etat: 'disponible', jours } } })

describe('disponibilité de la grille de recette', () => {
  it('accepte une période mixte complète et le repos explicite', () => {
    expect(grilleTransitionComplete(lecture({ [dates[0]]: ancien, [dates[1]]: connu }), personnes, dates)).toBe(true)
    expect(grilleTransitionComplete(lecture({ [dates[0]]: ancien, [dates[1]]: repos }), personnes, dates)).toBe(true)
  })
  it('refuse un chargement, une erreur, une personne ou une date absente', () => {
    expect(grilleTransitionComplete({ etat: 'chargement' }, personnes, dates)).toBe(false)
    expect(grilleTransitionComplete({ etat: 'erreur' }, personnes, dates)).toBe(false)
    expect(grilleTransitionComplete({ etat: 'disponible', personnes: {} }, personnes, dates)).toBe(false)
    expect(grilleTransitionComplete(lecture({ [dates[0]]: ancien }), personnes, dates)).toBe(false)
    expect(grilleTransitionComplete(lecture({ [dates[0]]: ancien, [dates[1]]: connu }), [...personnes, { id: 'autre' }], dates)).toBe(false)
  })
  it('refuse une journée inconnue ou mal formée plutôt que de compter un faux horaire', () => {
    expect(grilleTransitionComplete(lecture({ [dates[0]]: ancien, [dates[1]]: { systeme: 'versionne', horaire: { etat: 'inconnu' } } }), personnes, dates)).toBe(false)
    expect(grilleTransitionComplete(lecture({ [dates[0]]: ancien, [dates[1]]: { ...connu, horaire: { ...connu.horaire, plan: { ...connu.horaire.plan, work_days: [1] } } } }), personnes, dates)).toBe(false)
  })
  it('accepte une sélection vide uniquement après une lecture disponible', () => {
    expect(grilleTransitionComplete({ etat: 'disponible', personnes: {} }, [], dates)).toBe(true)
    expect(grilleTransitionComplete({ etat: 'disponible', personnes: {} }, [], [])).toBe(false)
  })
})
