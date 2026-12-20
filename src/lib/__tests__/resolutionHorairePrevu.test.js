import { describe, expect, it } from 'vitest'
import { resoudreHorairePrevu } from '../resolutionHorairePrevu'

describe('resoudreHorairePrevu — retrait daté', () => {
  it('fait primer le retrait sur la semaine récurrente sans le convertir en repos', () => {
    expect(resoudreHorairePrevu({
      exception: { statut: 'present', jour: { etat: 'retire' } },
      semaineEmploye: { statut: 'present', jour: {
        etat: 'travail', debut: '08:00', fin: '17:00', pause: false,
      } },
    })).toEqual({ etat: 'retire', source: 'exception', minutes_prevues: 0 })
  })

  it('ne réactive pas la semaine récurrente quand le retrait est illisible', () => {
    expect(resoudreHorairePrevu({
      exception: { statut: 'present', jour: { etat: 'retire' } },
      semaineEmploye: { statut: 'indisponible' },
    })).toEqual({ etat: 'retire', source: 'exception', minutes_prevues: 0 })
  })
})
