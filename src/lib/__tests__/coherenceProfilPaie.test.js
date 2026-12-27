import { describe, expect, it } from 'vitest'
import { comparerSourcesPaie, copierRemunerationProfil } from '../coherenceProfilPaie'

describe('comparaison sans écriture des sources de paie', () => {
  it('détecte des écarts réels sans confondre les codes de virement', () => {
    expect(comparerSourcesPaie({ salaire_base: 200000, mode_paiement: 'virement', payment_frequency: 'monthly', preferred_payment_day: null }, { salary_type: 'monthly', base_salary: 249999, payment_method: 'virement_bancaire', payment_frequency: 'monthly', preferred_payment_day: 28 })).toEqual(['Salaire mensuel'])
  })
  it('distingue un profil horaire et ne conclut rien sur des champs manquants', () => {
    expect(comparerSourcesPaie({ salaire_base: 200000 }, { salary_type: 'hourly', base_salary: 0 })).toEqual(['Mode de rémunération : base mensuelle dans la fiche, profil non mensuel'])
    expect(comparerSourcesPaie({ salaire_base: null }, { salary_type: 'monthly', base_salary: 0 })).toEqual([])
  })
  it('préserve les coordonnées et le mode de paiement de la destination', () => {
    const source = { base_salary: 300000, salary_type: 'monthly', iban: 'SOURCE', payment_method: 'especes' }
    const cible = { base_salary: 200000, salary_type: 'monthly', iban: 'DEST', payment_method: 'virement_bancaire', preferred_payment_day: 14 }
    expect(copierRemunerationProfil(source, cible, 'employe')).toMatchObject({ base_salary: 200000, iban: 'DEST', payment_method: 'virement_bancaire', preferred_payment_day: 14, employee_id: 'employe' })
    expect(cible.iban).toBe('DEST')
  })
})
