import { describe, expect, it } from 'vitest'
import { afficherRemuneration } from '../afficherRemuneration'

describe('rémunération commune à la liste et au document contrat', () => {
  it('affiche le montant du mode choisi, avec son unité', () => {
    expect(afficherRemuneration({ salary_type: 'monthly', salaire_base: 200000, hourly_rate: 1500 })).toContain('200 000 XOF / mois')
    expect(afficherRemuneration({ salary_type: 'hourly', salaire_base: 200000, hourly_rate: 1500 })).toContain('1 500 XOF / heure')
    expect(afficherRemuneration({ salary_type: 'daily', daily_rate: 12000 })).toContain('12 000 XOF / jour')
  })
  it('ne devine ni le mode ni un montant absent', () => {
    expect(afficherRemuneration({ salaire_base: 200000 })).toBe('non renseigné')
    expect(afficherRemuneration({ salary_type: 'hourly', salaire_base: 200000, hourly_rate: null })).toBe('non renseigné')
  })
})
