import { describe, it, expect } from 'vitest'
import { coutMensuelRemuneration } from '../coutMensuelRemuneration'

describe('masse mensuelle par salarié', () => {
  it('mensuel : salaire de base plus compléments', () => {
    expect(coutMensuelRemuneration({ salary_type: 'monthly', base_salary: '150000', transport_allowance: 10000, fixed_bonus: 5000 })).toBe(165000)
  })
  it('horaire : taux × heures du contrat plus compléments', () => {
    expect(coutMensuelRemuneration({ salary_type: 'hourly', hourly_rate: 1000, contract_hours_per_month: 160, housing_allowance: 20000 })).toBe(180000)
  })
  it('journalier : taux × jours du contrat', () => {
    expect(coutMensuelRemuneration({ salary_type: 'daily', daily_rate: 5000, contract_days_per_month: 22 })).toBe(110000)
  })
  it('sans profil : zéro', () => {
    expect(coutMensuelRemuneration(undefined)).toBe(0)
  })
})
