import { describe, expect, it } from 'vitest'
import { associerFerieAuPlanning, indexerFeriesPlanning } from '../planningFeries'

const ferieTravaille = {
  id: 'jour-pays',
  date: '2026-10-15',
  name: 'Fête nationale',
  is_worked: true,
  overtime_rate: 100,
}

describe('jours fériés dans le Planning', () => {
  it('indexe aussi les fériés travaillés au lieu de les masquer', () => {
    const index = indexerFeriesPlanning([
      ferieTravaille,
      { id: 'jour-entreprise', date: '2026-10-16', name: 'Jour de l’entreprise', is_worked: false },
    ])

    expect([...index.dates]).toEqual(['2026-10-15', '2026-10-16'])
    expect(index.parDate.get('2026-10-15')).toMatchObject({ name: 'Fête nationale', is_worked: true })
  })

  it('conserve les heures planifiées et ajoute le férié comme métadonnée', () => {
    const horaire = { name: 'Équipe matin', start_time: '08:00', end_time: '16:00', has_break: false }

    expect(associerFerieAuPlanning(horaire, ferieTravaille)).toEqual({
      ...horaire,
      holiday: ferieTravaille,
    })
    expect(associerFerieAuPlanning(horaire, ferieTravaille)).not.toHaveProperty('isHoliday', true)
  })

  it('affiche un repère férié quand aucun horaire n’est encore planifié', () => {
    expect(associerFerieAuPlanning(null, ferieTravaille)).toMatchObject({
      start_time: 'Férié',
      end_time: 'Fête nationale',
      isHoliday: true,
      isHolidayOnly: true,
      holiday: ferieTravaille,
    })
  })

  it('retire un ancien repère quand un horaire est déplacé vers une date ordinaire', () => {
    expect(associerFerieAuPlanning({
      start_time: '09:00', end_time: '17:00', holiday: ferieTravaille, isHoliday: true,
    }, null)).toEqual({ start_time: '09:00', end_time: '17:00' })
    expect(associerFerieAuPlanning(null, null)).toBeNull()
  })
})
