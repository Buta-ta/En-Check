import { describe, expect, it } from 'vitest'
import { evaluerReposDuJour } from '../chargerDureeTravailPeriode'

const pointages = [
  { check_time: '2026-12-27T09:03:20Z', check_type: 'in' },
  { check_time: '2026-12-27T21:36:00Z', check_type: 'out' },
  { check_time: '2026-12-28T02:18:23Z', check_type: 'in' },
]
const employe = { id: 'employee-1', enterprises: { timezone: 'Africa/Porto-Novo' } }
const resolutionSansRegle = { valeur: null, origine: 'aucune' }

describe('Alerte quotidienne intégrée au calcul des périodes', () => {
  it('applique une règle personnelle effective avant le réglage général', () => {
    const resultat = evaluerReposDuJour({
      pointages,
      employe,
      date: '2026-12-28',
      resolution: { valeur: 8, origine: 'employe', dateEffet: '2026-11-28', verrouille: true },
      seuilEntreprise: 10,
    })
    expect(resultat.alerte).toBe(true)
    expect(resultat.minimum).toBe(8)
    expect(resultat.origine).toBe('employe')
    expect(resultat.ecart.heures).toBe(4.71)
  })

  it('utilise le seuil général de pointage si aucune règle versionnée ne s’applique', () => {
    const resultat = evaluerReposDuJour({
      pointages,
      employe,
      date: '2026-12-28',
      resolution: resolutionSansRegle,
      seuilEntreprise: 6,
    })
    expect(resultat.alerte).toBe(true)
    expect(resultat.minimum).toBe(6)
    expect(resultat.origine).toBe('reglage_pointage')
  })

  it('ne transforme pas une erreur d’accès en seuil par défaut ni en conformité', () => {
    const resultat = evaluerReposDuJour({
      pointages,
      employe,
      date: '2026-12-28',
      erreur: 'Accès refusé',
      seuilEntreprise: 6,
    })
    expect(resultat.disponible).toBe(false)
    expect(resultat.alerte).toBe(false)
  })
})
