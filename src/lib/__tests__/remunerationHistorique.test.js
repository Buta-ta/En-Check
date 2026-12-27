import { describe, expect, it } from 'vitest'
import { profilAvecRemunerationHistorique } from '../remunerationHistorique'

describe('rémunération du bulletin original', () => {
  const employee = { id: 's1', salary_type: 'monthly', salaire_base: 200000 }
  const profile = { employee_id: 's1', salary_type: 'monthly', base_salary: 200000, payment_method: 'cash' }
  it.each([['monthly','base_salary',249999], ['hourly','hourly_rate',1500], ['daily','daily_rate',8000]])('reprend le montant historique %s sans conversion ni salaire courant', (salary_type, champ, montant) => {
    const bulletin = { employee_id: 's1', details: { profile: { salary_type, [champ]: montant } } }
    expect(profilAvecRemunerationHistorique(employee, profile, bulletin)).toMatchObject({ salary_type, [champ]: montant, payment_method: 'cash' })
  })
  it('refuse une photographie absente, ambiguë ou liée à une autre personne', () => {
    for (const bulletin of [null, { employee_id: 's2', details: { profile: { salary_type: 'monthly', base_salary: 200000 } } }, { employee_id: 's1', details: {} }, { employee_id: 's1', details: { profile: { salary_type: 'hourly', hourly_rate: 0 } } }, { employee_id: 's1', details: { profile: { salary_type: 'monthly', base_salary: '200000' } } }]) {
      expect(() => profilAvecRemunerationHistorique(employee, profile, bulletin)).toThrow()
    }
  })
})
