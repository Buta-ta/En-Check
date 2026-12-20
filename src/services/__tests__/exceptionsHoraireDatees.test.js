import { describe, expect, it, vi } from 'vitest'
import {
  appliquerExceptionHoraireAuPlanning,
  chargerExceptionsHoraireDatees,
} from '../exceptionsHoraireDatees'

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

  it('applique un retrait explicite sans retomber sur le récurrent ni le nommer repos', () => {
    expect(appliquerExceptionHoraireAuPlanning(
      recurrent,
      { statut: 'present', etat: 'retire', source: 'exception' },
      '2026-12-15',
    )).toEqual({
      is_active: true,
      use_custom_hours: true,
      schedule_id: null,
      custom_start_time: '00:00:00',
      custom_end_time: '00:01:00',
      custom_has_break: false,
      custom_break_start: null,
      custom_break_end: null,
      custom_work_days: [],
      exception_date_etat: 'retire',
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

it('lit le retrait daté comme exception prioritaire et non comme repos', async () => {
  const date = '2026-12-15'
  const client = {
    rpc: vi.fn(async () => ({
      data: {
        complet: true,
        du: date,
        au: date,
        nombre_exceptions: 1,
        jours: [{
          date,
          statut: 'present',
          revision: 3,
          exception: { etat: 'retire', horaire: null },
        }],
      },
      error: null,
    })),
  }

  const lecture = await chargerExceptionsHoraireDatees(
    client,
    [{ id: 'emp-1', enterprise_id: 'ent-1' }],
    date,
    date,
  )

  expect(lecture.parEmploye['emp-1'].jours[date]).toEqual({
    statut: 'present', revision: 3, source: 'exception', etat: 'retire',
  })
  expect(appliquerExceptionHoraireAuPlanning(
    { schedule_id: 'recurrent', use_custom_hours: false },
    lecture.parEmploye['emp-1'].jours[date],
    date,
  )).toMatchObject({ custom_work_days: [], exception_date_etat: 'retire' })
})
