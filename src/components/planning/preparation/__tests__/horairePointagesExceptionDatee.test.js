import { describe, expect, it } from 'vitest'
import { horairePointagesExceptionDatee } from '../horairePointagesExceptionDatee'

const sansHeure = {
  mode: 'none',
  startTime: null,
  endTime: null,
  hasBreak: false,
  breakStart: null,
  breakEnd: null,
  toleranceMinutes: 0,
}

describe('horairePointagesExceptionDatee', () => {
  it('ne transforme pas un retrait daté en repos ou en horaire sentinelle', () => {
    expect(horairePointagesExceptionDatee({ statut: 'present', etat: 'retire' })).toEqual({
      ...sansHeure,
      label: 'Créneau retiré pour cette date',
    })
  })

  it('distingue un repos daté du retrait', () => {
    expect(horairePointagesExceptionDatee({ statut: 'present', etat: 'repos' })).toEqual({
      ...sansHeure,
      label: 'Repos prévu',
    })
  })

  it('affiche l’horaire daté à la place du récurrent', () => {
    expect(horairePointagesExceptionDatee({
      statut: 'present', source: 'exception', etat: 'travail',
      debut: '08:30', fin: '16:30', pause: true,
      pause_debut: '12:00', pause_fin: '12:30',
    }, {
      employeeSchedule: { work_schedules: { late_tolerance_minutes: 7 } },
    })).toEqual({
      mode: 'personal', label: 'Exception datée',
      startTime: '08:30', endTime: '16:30', hasBreak: true,
      breakStart: '12:00', breakEnd: '12:30', toleranceMinutes: 7,
    })
  })

  it('affiche l’horaire d’entreprise lu pour cette date', () => {
    expect(horairePointagesExceptionDatee({
      statut: 'present', source: 'entreprise', etat: 'travail',
      debut: '09:00', fin: '17:00', pause: false,
      pause_debut: null, pause_fin: null,
    }, {
      defaultSchedule: { name: 'Accueil', late_tolerance_minutes: 12 },
    })).toEqual({
      mode: 'enterprise', label: 'Planning général · Accueil',
      startTime: '09:00', endTime: '17:00', hasBreak: false,
      breakStart: null, breakEnd: null, toleranceMinutes: 12,
    })
  })

  it('ne remplace pas le récurrent quand la lecture prouve une absence', () => {
    expect(horairePointagesExceptionDatee({ statut: 'absent' })).toBeNull()
    expect(horairePointagesExceptionDatee(null)).toBeNull()
  })

  it('échoue fermé sur une lecture présente mal formée', () => {
    expect(() => horairePointagesExceptionDatee({ statut: 'present', etat: 'retire' }, {}))
      .not.toThrow()
    expect(() => horairePointagesExceptionDatee({
      statut: 'present', source: 'exception', etat: 'travail',
      debut: '00:00', fin: '00:01', pause: true,
    })).toThrow('Exception horaire indisponible')
    expect(() => horairePointagesExceptionDatee({ statut: 'indisponible' }))
      .toThrow('Exception horaire indisponible')
  })
})
