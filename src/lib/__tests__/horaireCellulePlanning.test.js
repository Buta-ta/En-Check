import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
import { horaireCellulePlanning, horaireCelluleTransition } from '../horaireCellulePlanning'
const employee = { id: 'p1', enterprise_id: 'ent1' }
const general = { id: 'g1', enterprise_id: 'ent1', name: 'Général', is_default: true, is_active: true, start_time: '08:00:00', end_time: '16:00:00', has_break: false, work_days: [1, 2, 3, 4, 5] }
const modele = { ...general, id: 's1', name: 'Matin', is_default: false, start_time: '09:00:00', end_time: '17:00:00', valide_du: '2026-10-22' }
const args = { employee, modeles: [general, modele], date: '2026-10-22', teinte: 'teinte-test' }
describe('horaire de base de la case Planning', () => {
  it('porte le modèle attribué, son nom et la teinte', () => {
    expect(horaireCellulePlanning({ ...args, affectation: { is_active: true, schedule_id: 's1', use_custom_hours: false } })).toMatchObject({ name: 'Matin', start_time: '09:00', source: 'assigned_schedule', color: 'teinte-test' })
  })
  it('respecte la date de validité et utilise le général avant le début du modèle', () => {
    expect(horaireCellulePlanning({ ...args, date: '2026-10-21', affectation: { is_active: true, schedule_id: 's1' } })).toMatchObject({ name: 'Général', source: 'default', color: 'teinte-test' })
  })
  it('porte le nom et la teinte du planning général', () => {
    expect(horaireCellulePlanning({ ...args, affectation: null })).toMatchObject({ name: 'Général', source: 'default', color: 'teinte-test' })
  })
  it('porte les heures personnelles et la teinte, sans remplacer la source', () => {
    expect(horaireCellulePlanning({ ...args, affectation: { is_active: true, use_custom_hours: true, custom_start_time: '20:00', custom_end_time: '06:00', custom_has_break: false, custom_work_days: [4] } })).toMatchObject({ name: 'Horaire personnalisé', start_time: '20:00', source: 'custom', variant: 'nuit', color: 'teinte-test' })
  })
  it('ne présente pas un modèle d’une autre entreprise comme attribué', () => {
    const etranger = { ...modele, enterprise_id: 'ent2' }
    expect(horaireCellulePlanning({ ...args, affectation: { is_active: true, schedule_id: 's2', work_schedules: { ...etranger, id: 's2' } }, modeles: [general, etranger] })).toBeNull()
  })
  it('ne renvoie rien un jour hors planning ni en l’absence de grille', () => {
    expect(horaireCellulePlanning({ ...args, date: '2026-10-25', affectation: null })).toBeNull()
    expect(horaireCellulePlanning({ ...args, modeles: [], affectation: null })).toBeNull()
  })
  it('ne choisit pas un modèle non déclaré général et ne complète pas les horaires manquants', () => {
    expect(horaireCellulePlanning({ ...args, modeles: [modele], affectation: null })).toBeNull()
    expect(horaireCellulePlanning({ ...args, affectation: { is_active: true, use_custom_hours: true, custom_work_days: [4] } })).toBeNull()
  })
  it('ne conserve pas une ancienne jointure après un changement de modèle local', () => {
    expect(horaireCellulePlanning({ ...args, affectation: { is_active: true, schedule_id: 's1', work_schedules: general } })).toMatchObject({ name: 'Matin', source: 'assigned_schedule' })
  })
})

describe('préparation des cases pendant la transition', () => {
  const travail = { systeme: 'versionne', horaire: { etat: 'connu', source: 'exception', plan: { work_days: [4], start_time: '20:00', end_time: '06:00', has_break: true, break_start: '23:00', break_end: '23:30' } } }
  it('utilise le parcours existant uniquement quand le serveur indique ancien', () => {
    expect(horaireCelluleTransition({ ...args, affectation: null }, { systeme: 'ancien' })).toMatchObject({ etat: 'ancien', shift: { start_time: '08:00', source: 'default' } })
  })
  it('présente le nouvel horaire avec sa portée et sa pause de nuit', () => {
    expect(horaireCelluleTransition({ ...args, affectation: null }, travail)).toMatchObject({ etat: 'horaire', shift: { name: 'Exception du jour', start_time: '20:00', end_time: '06:00', has_break: true, break_start: '23:00', variant: 'nuit', versionne: true } })
  })
  it('distingue repos, inconnue et erreur, sans réutiliser l’ancien général', () => {
    expect(horaireCelluleTransition(args, { systeme: 'versionne', horaire: { etat: 'repos', source: 'personnel' } })).toEqual({ etat: 'repos', source: 'personnel' })
    expect(horaireCelluleTransition(args, { systeme: 'versionne', horaire: { etat: 'inconnu' } })).toEqual({ etat: 'inconnu' })
    expect(horaireCelluleTransition(args, { systeme: 'versionne', horaire: null })).toEqual({ etat: 'indisponible' })
    expect(horaireCelluleTransition(args, undefined)).toEqual({ etat: 'indisponible' })
  })
  it('refuse un horaire d’un autre jour ou invalide sans repli', () => {
    const autreJour = structuredClone(travail); autreJour.horaire.plan.work_days = [3]
    const pauseFausse = structuredClone(travail); pauseFausse.horaire.plan.break_end = '07:00'
    const dateFausse = { ...args, date: '2026-02-30' }
    for (const [param, lecture] of [[args, autreJour], [args, pauseFausse], [dateFausse, travail]]) expect(horaireCelluleTransition(param, lecture)).toEqual({ etat: 'indisponible' })
  })
})
