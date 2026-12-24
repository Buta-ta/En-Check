import { describe, expect, it } from 'vitest'
import { analyserTravailNuit, minutesNuitHorairePlanifie } from '../travailNuit'

const badge = (id, time, type) => ({ id, employee_id: 'e1', check_time: time, check_type: type })

describe('analyse du travail de nuit', () => {
  it('repère le chevauchement d’un poste planifié et soustrait la pause située la nuit', () => {
    expect(minutesNuitHorairePlanifie({ codePays: 'BJ', debut: '20:00', fin: '06:00', pauseDebut: '23:00', pauseFin: '00:00' })).toBe(7 * 60)
    expect(minutesNuitHorairePlanifie({ codePays: 'BJ', debut: '09:00', fin: '17:00' })).toBe(0)
    expect(minutesNuitHorairePlanifie({ codePays: 'ZZ', debut: '22:00', fin: '06:00' })).toBeNull()
  })
  it('repère les heures 21 h–5 h et conserve les catégories de jour', () => {
    const analyse = analyserTravailNuit({
      codePays: 'BJ', fuseau: 'Africa/Porto-Novo', seuilHebdomadaireHeures: 40,
      pointages: [badge('1', '2026-06-08T20:30:00+01:00', 'in'), badge('2', '2026-06-08T22:30:00+01:00', 'out')],
    })
    expect(analyse.disponible).toBe(true)
    expect(analyse.segments).toHaveLength(1)
    expect(analyse.segments[0]).toMatchObject({ minutes: 90, dimanche: false, ferie: false, heuresSupplementaires: false })
  })

  it('compte deux heures sur la plage complète 21 h–5 h et garde la sortie après minuit', () => {
    const a = analyserTravailNuit({ codePays: 'BJ', fuseau: 'Africa/Porto-Novo', jusqua: '2026-06-08', pointages: [
      badge('1', '2026-06-08T21:30:00+01:00', 'in'), badge('2', '2026-06-08T23:30:00+01:00', 'out'),
    ] })
    expect(a.segments.reduce((s, x) => s + x.minutes, 0)).toBe(120)
  })

  it('distingue les heures après le seuil hebdomadaire sans inventer de cumul de taux', () => {
    const pointages = []
    for (let i = 0; i < 5; i += 1) {
      const day = 1 + i
      const date = `2026-06-${String(day).padStart(2, '0')}`
      pointages.push(badge(`${i}a`, `${date}T09:00:00+01:00`, 'in'), badge(`${i}b`, `${date}T17:00:00+01:00`, 'out'))
    }
    pointages.push(badge('night-in', '2026-06-05T20:00:00+01:00', 'in'), badge('night-out', '2026-06-05T23:00:00+01:00', 'out'))
    const a = analyserTravailNuit({ codePays: 'BJ', fuseau: 'Africa/Porto-Novo', seuilHebdomadaireHeures: 40, pointages })
    expect(a.segments.some(s => s.heuresSupplementaires)).toBe(true)
    expect(a.segments.reduce((sum, s) => sum + (s.minutesHS || 0), 0)).toBe(120)
  })

  it('ne donne pas de résultat juridique pour un pays sans règle de nuit vérifiée', () => {
    expect(analyserTravailNuit({ codePays: 'ZZ', pointages: [badge('1', '2026-06-08T21:30:00Z', 'in')] }).disponible).toBe(false)
  })

  it('signale les pointages non appariés comme incomplets', () => {
    const a = analyserTravailNuit({ codePays: 'BJ', pointages: [badge('1', '2026-06-08T21:30:00Z', 'in')] })
    expect(a.incomplets).toHaveLength(1)
  })
})
