import { describe, it, expect } from 'vitest'
import { horairePointagesRecurrent } from '../horairePointagesRecurrent'

const date = '2026-12-27' // dimanche

describe('horaire Pointages résolu pour le jour sélectionné', () => {
  it('n’affiche pas le shift personnel du reste de la semaine le jour de repos', () => {
    const resultat = horairePointagesRecurrent({
      date,
      planningActive: true,
      employeeSchedule: {
        use_custom_hours: true,
        custom_work_days: [1, 2, 3, 4, 5],
        custom_start_time: '11:30:00',
        custom_end_time: '21:30:00',
      },
      defaultSchedule: { work_days: [1, 2, 3, 4, 5, 6, 7], start_time: '08:00', end_time: '17:00' },
    })
    expect(resultat).toMatchObject({ mode: 'none', label: 'Aucun horaire prévu ce jour-là', startTime: null })
  })

  it('affiche le shift individuel si le jour sélectionné est planifié', () => {
    const resultat = horairePointagesRecurrent({
      date: '2026-12-25', // vendredi
      planningActive: true,
      employeeSchedule: {
        use_custom_hours: true,
        custom_work_days: [1, 2, 3, 4, 5],
        custom_start_time: '11:30:00',
        custom_end_time: '21:30:00',
      },
    })
    expect(resultat).toMatchObject({ mode: 'personal', startTime: '11:30', endTime: '21:30' })
  })

  it('utilise le planning général uniquement si le jour y figure', () => {
    expect(horairePointagesRecurrent({
      date,
      planningActive: true,
      defaultSchedule: { work_days: [1, 2, 3, 4, 5], start_time: '08:00', end_time: '17:00' },
    }).label).toBe('Aucun horaire prévu ce jour-là')
    expect(horairePointagesRecurrent({
      date,
      planningActive: true,
      defaultSchedule: { work_days: [7], start_time: '09:00', end_time: '13:00' },
    })).toMatchObject({ mode: 'enterprise', startTime: '09:00', endTime: '13:00' })
  })
})
