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

describe('détail des points vérifiés dans la fiche', () => {
  it('détecte les informations réellement requises par les contrôles sans imposer un montant mensuel à un salarié horaire', async () => {
    const { detailCompletudeFiche } = await import('../completudePaie')
    const p = { ...personne, profilPaie: undefined }
    const profil = { payment_method: 'especes', payment_frequency: 'monthly', overtime_eligible: false }
    expect(detailCompletudeFiche(p, 'BJ', profil).pourcentage).toBe(100)
    for (const valeur of [null, 0, -10, ' ', 'non numérique']) {
      const d = detailCompletudeFiche({ ...p, hourly_rate: valeur, salaire_base: 200000 }, 'BJ', profil)
      expect(d.pourcentage).toBeLessThan(100)
      expect(d.champs.find(x => x.label === 'Mode et montant de rémunération').rempli).toBe(false)
    }
    expect(detailCompletudeFiche({ ...p, salary_type: '', salaire_base: 200000 }, 'BJ', profil).pourcentage).toBeLessThan(100)
  })
  it('signale CNSS, coordonnées, fréquence ambiguë et éligibilité non renseignée', async () => {
    const { detailCompletudeFiche } = await import('../completudePaie')
    const d = detailCompletudeFiche({ ...personne, cnps_number: '' }, 'BJ', { payment_method: 'virement_bancaire', bank_account: '  ', payment_frequency: 'biweekly', overtime_eligible: null })
    expect(d.champs.filter(c => !c.rempli).map(c => c.label)).toEqual(['Numéro CNSS', 'Éligibilité aux heures supplémentaires', 'Mode et coordonnées de paiement', 'Fréquence de paiement'])
    expect(d.pourcentage).toBeLessThan(100)
  })
  it('ne prétend pas imposer le numéro CNSS béninois à un autre pays', async () => {
    const { detailCompletudeFiche } = await import('../completudePaie')
    expect(detailCompletudeFiche(personne, 'CG', {}).champs.some(c => c.label === 'Numéro CNSS')).toBe(false)
  })
})
