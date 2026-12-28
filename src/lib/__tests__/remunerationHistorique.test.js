import { describe, expect, it } from 'vitest'
import { profilAvecRemunerationHistorique } from '../remunerationHistorique'

describe('rémunération du bulletin original', () => {
  const employee = { id: 's1', salary_type: 'monthly', salaire_base: 200000 }
  const profile = { employee_id: 's1', salary_type: 'monthly', base_salary: 200000, payment_method: 'cash' }
  it.each([['monthly','base_salary',249999], ['hourly','hourly_rate',1500], ['daily','daily_rate',8000]])('reprend le montant historique %s sans conversion ni salaire courant', (salary_type, champ, montant) => {
    const bulletin = { employee_id: 's1', details: { profile: { salary_type, [champ]: montant } } }
    expect(profilAvecRemunerationHistorique(employee, profile, bulletin)).toMatchObject({ salary_type, [champ]: montant, payment_method: 'cash' })
  })
  it('utilise le choix historique et non celui du profil actuel', () => {
    const bulletin = { employee_id: 's1', details: { profile: { salary_type: 'monthly', base_salary: 200000, overtime_eligible: true } } }
    expect(profilAvecRemunerationHistorique(employee, { ...profile, overtime_eligible: false }, bulletin).overtime_eligible).toBe(true)
    delete bulletin.details.profile.overtime_eligible
    expect(profilAvecRemunerationHistorique(employee, { ...profile, overtime_eligible: false }, bulletin).overtime_eligible).toBeNull()
  })
  it('conserve les montants fixes enregistrés dans le bulletin', () => {
    const bulletin = { employee_id: 's1', details: { profile: { salary_type: 'monthly', base_salary: 200000, transport_allowance: 0, fixed_deduction: 2500 } } }
    expect(profilAvecRemunerationHistorique(employee, { ...profile, transport_allowance: 5000, fixed_deduction: 0 }, bulletin)).toMatchObject({ transport_allowance: 0, fixed_deduction: 2500 })
  })
  it('refuse une photographie absente, ambiguë ou liée à une autre personne', () => {
    for (const bulletin of [null, { employee_id: 's2', details: { profile: { salary_type: 'monthly', base_salary: 200000 } } }, { employee_id: 's1', details: {} }, { employee_id: 's1', details: { profile: { salary_type: 'hourly', hourly_rate: 0 } } }, { employee_id: 's1', details: { profile: { salary_type: 'monthly', base_salary: '200000' } } }]) {
      expect(() => profilAvecRemunerationHistorique(employee, profile, bulletin)).toThrow()
    }
  })
})
