import { describe, expect, it } from 'vitest'
import { appliquerExceptionHoraireAuPlanning } from '../exceptionsHoraireDatees'

describe('appliquerExceptionHoraireAuPlanning', () => {
  const recurrent = { schedule_id: 'schedule-1', use_custom_hours: false }

  it('conserve l’affectation récurrente quand la date n’a aucune exception', () => {
    expect(appliquerExceptionHoraireAuPlanning(recurrent, undefined, '2026-12-15')).toBe(recurrent)
    expect(appliquerExceptionHoraireAuPlanning(recurrent, { statut: 'absent' }, '2026-12-15')).toBe(recurrent)
  })

  it('ne réutilise pas le planning salarié quand la semaine entreprise est indéfinie', () => {
    expect(appliquerExceptionHoraireAuPlanning(
      recurrent,
      { statut: 'present', etat: 'indefini', source: 'entreprise' },
      '2026-12-15',
    )).toBeNull()
  })

  it('applique un horaire de travail daté à la place de l’affectation récurrente', () => {
    expect(appliquerExceptionHoraireAuPlanning(
      recurrent,
      {
        statut: 'present',
        etat: 'travail',
        debut: '08:30',
        fin: '16:30',
        pause: true,
        pause_debut: '12:00',
        pause_fin: '12:30',
      },
      '2026-12-15',
    )).toEqual({
      is_active: true,
      use_custom_hours: true,
      schedule_id: null,
      custom_start_time: '08:30:00',
      custom_end_time: '16:30:00',
      custom_has_break: true,
      custom_break_start: '12:00:00',
      custom_break_end: '12:30:00',
      custom_work_days: [2],
    })
  })

  it('refuse les horaires datés incomplets et les dates calendaires invalides', () => {
    expect(() => appliquerExceptionHoraireAuPlanning(
      recurrent,
      { statut: 'present', etat: 'travail', debut: '08:30', fin: '16:30', pause: true },
      '2026-12-15',
    )).toThrow('Exception horaire datée invalide')
    expect(() => appliquerExceptionHoraireAuPlanning(
      recurrent,
      { statut: 'present', etat: 'travail', debut: '08:30', fin: '16:30', pause: false },
      '2026-02-31',
    )).toThrow('Date d’exception horaire invalide')
  })

  it('refuse une exception dont la lecture est indisponible', () => {
    expect(() => appliquerExceptionHoraireAuPlanning(
      recurrent,
      { statut: 'indisponible' },
      '2026-12-15',
    )).toThrow('Exception horaire indisponible')
  })
})
