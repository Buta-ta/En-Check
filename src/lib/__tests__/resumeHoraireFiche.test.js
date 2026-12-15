import { describe, expect, it } from 'vitest'
import { resumerHoraireHabituel } from '../resumeHoraireFiche'
const grille = { id: 's1', name: 'Journée', is_active: true, is_default: true, start_time: '08:00:00', end_time: '17:00:00', work_days: [1, 2, 3, 4, 5], has_break: true, break_start: '12:00:00', break_end: '13:00:00', valide_du: null, valide_au: null }
const data = { enabled: true, assignments: [], models: [grille] }
describe('résumé prudent des horaires habituels', () => {
  it('présente un unique planning général complet non daté', () => {
    expect(resumerHoraireHabituel(data)).toBe('Planning général · Journée : Lun., Mar., Mer., Jeu., Ven., 08:00–17:00')
  })
  it('distingue un modèle attribué et un horaire personnel', () => {
    expect(resumerHoraireHabituel({ ...data, assignments: [{ is_active: true, use_custom_hours: false, schedule_id: 's1' }] })).toContain('Modèle attribué · Journée')
    expect(resumerHoraireHabituel({ ...data, assignments: [{ is_active: true, use_custom_hours: true, custom_start_time: '21:00', custom_end_time: '06:00', custom_work_days: [7, 1], custom_has_break: false }] })).toBe('Horaire personnel habituel : Lun., Dim., 21:00–06:00')
  })
  it('ne complète jamais les heures, jours ou pauses manquants', () => {
    const personnel = { is_active: true, use_custom_hours: true, custom_work_days: [1], custom_start_time: null, custom_end_time: null }
    expect(resumerHoraireHabituel({ ...data, assignments: [personnel] })).toContain('incomplet')
    expect(resumerHoraireHabituel({ ...data, models: [{ ...grille, break_end: null }] })).toContain('à vérifier')
    expect(resumerHoraireHabituel({ ...data, models: [{ ...grille, work_days: null }] })).toContain('à vérifier')
  })
  it('refuse les données datées, multiples, incohérentes ou de validité indéterminée', () => {
    expect(resumerHoraireHabituel({ ...data, models: [{ ...grille, valide_au: '2025-12-31' }] })).toContain('à vérifier')
    expect(resumerHoraireHabituel({ ...data, models: [grille, { ...grille, id: 's2' }] })).toContain('à vérifier')
    expect(resumerHoraireHabituel({ ...data, assignments: [{ is_active: true, schedule_id: 'autre' }] })).toContain('à vérifier')
    expect(resumerHoraireHabituel({ ...data, assignments: [{ is_active: null }] })).toContain('à vérifier')
    expect(resumerHoraireHabituel({ ...data, assignments: [{ is_active: true }, { is_active: true }] })).toContain('à vérifier')
  })
  it('distingue module désactivé, aucune donnée et résultat impossible à lire', () => {
    expect(resumerHoraireHabituel({ enabled: false })).toContain('non activé')
    expect(resumerHoraireHabituel({ enabled: true, assignments: [], models: [] })).toContain('Aucun horaire')
    expect(resumerHoraireHabituel(null)).toContain('à vérifier')
  })
})
