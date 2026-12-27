import { describe, it, expect } from 'vitest'
import { profilAvecRemunerationFiche } from '../remunerationFiche'

describe('rémunération de la fiche salarié', () => {
  it('prend la base mensuelle de la fiche et conserve les autres réglages', () => {
    const employee = { id: 's1', salary_type: 'monthly', salaire_base: 200000 }
    const profil = { base_salary: 249999, payment_method: 'virement_bancaire', fixed_bonus: 3000 }
    expect(profilAvecRemunerationFiche(employee, profil)).toMatchObject({ base_salary: 200000, salary_type: 'monthly', payment_method: 'virement_bancaire', fixed_bonus: 3000 })
    expect(profil.base_salary).toBe(249999)
  })
  it('reprend le taux explicitement saisi sans conversion', () => {
    expect(profilAvecRemunerationFiche({ id: 's', salary_type: 'hourly', salaire_base: 200000, hourly_rate: 1500 }, { hourly_rate: 2000 })).toMatchObject({ salary_type: 'hourly', hourly_rate: 1500, base_salary: 200000 })
    expect(profilAvecRemunerationFiche({ id: 's', salary_type: 'daily', daily_rate: '12000' }, {})).toMatchObject({ salary_type: 'daily', daily_rate: 12000 })
  })
  it.each([
    [{ salary_type: 'monthly', salaire_base: null }, { base_salary: 100000 }],
    [{ salary_type: 'hourly', salaire_base: 200000, hourly_rate: null }, { hourly_rate: 1000 }],
    [{ salary_type: 'daily', daily_rate: 0 }, { daily_rate: 5000 }],
    [{ salary_type: null, salaire_base: 200000 }, { salary_type: 'monthly' }],
  ])('refuse une donnée manquante plutôt que de deviner : %o', (employee, profile) => {
    expect(() => profilAvecRemunerationFiche(employee, profile)).toThrow(/fiche salarié/)
  })
})
