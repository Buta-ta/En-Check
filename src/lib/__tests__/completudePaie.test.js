import { describe, expect, it } from 'vitest'
import { verifierCompletudePaie } from '../completudePaie'
const personne = { first_name: 'A', last_name: 'B', date_of_birth: '1990-01-01', nationality: 'BJ', hire_date: '2020-01-01', contract_type: 'CDI', cnps_number: '123', salary_type: 'hourly', hourly_rate: 1500, profilPaie: { payment_method: 'especes' } }
describe('complétude paie', () => {
  it('reconnaît la rémunération horaire sans exiger une base mensuelle', () => expect(verifierCompletudePaie(personne)).toBe(100))
  it('ne transforme pas une base mensuelle en taux horaire manquant', () => expect(verifierCompletudePaie({ ...personne, hourly_rate: null, salaire_base: 200000 })).toBeLessThan(100))
  it('ne considère pas des coordonnées bancaires sans mode valide comme complètes', () => expect(verifierCompletudePaie({ ...personne, profilPaie: { iban: 'BJ123' } })).toBeLessThan(100))
  it('vérifie les coordonnées selon le mode de paiement', () => {
    expect(verifierCompletudePaie({ ...personne, profilPaie: { payment_method: 'mobile_money', mobile_money_number: '01' } })).toBeLessThan(100)
    expect(verifierCompletudePaie({ ...personne, profilPaie: { payment_method: 'virement_bancaire', bank_account: '123' } })).toBe(100)
  })
})
