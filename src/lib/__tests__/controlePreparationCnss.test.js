import { describe, expect, it } from 'vitest'
import { controlePreparationCnss, proposerPhotographieCnss } from '../controlePreparationCnss'
import { classeurCnss, classeurDepuisPhotographieCnss } from '../preparationCnssBenin'

const salarie = { id: 's', first_name: 'Awa', last_name: 'TEST', cnps_number: '001', hire_date: '2020-01-01', date_depart_effectif: null }
const bulletin = { id: 'r', employee_id: 's', status: 'sent', sent_at: '2026-12-01', gross_salary: 220000 }
const ligne = { employeeId: 's', nom: 'Awa TEST', type: 'hourly', profilHistoriqueVerifie: true, bulletinId: 'r',
  quantiteConfirmee: { valeur: 152, source: 'Registre signé', auteurId: 'admin' },
  ventilation: { brut: 200000, rappel: 0, retraite: 0, licenciement: 0, autres: 20000 } }
const controle = (changes = {}) => controlePreparationCnss({ diagnostic: { lignes: [ligne] }, salaries: [salarie], bulletins: [bulletin], numeroEmployeur: '100', annee: 2026, mois: 11, ...changes })

describe('raccordement indicatif de la préparation CNSS', () => {
  it('utilise la ventilation et la quantité confirmée du bulletin retenu, sans ouvrir l’export', () => {
    const p = controle()
    expect(p.groupes.heure[0]).toMatchObject({ id: 's', bulletinId: 'r', quantite: 152, brut: 200000, autres: 20000, source: 'Registre signé' })
    expect(p.deposable).toBe(false)
    expect(p.complet).toBe(false)
    expect(() => classeurCnss(p, 'heure')).toThrow()
  })
  it('ne prépare pas une quantité ou un type historique non confirmé, ni un bulletin non remis', () => {
    for (const l of [{ ...ligne, quantiteConfirmee: null }, { ...ligne, profilHistoriqueVerifie: false }]) {
      const p = controle({ diagnostic: { lignes: [l] } })
      expect(p.groupes.heure).toHaveLength(0)
      expect(p.anomalies).not.toHaveLength(0)
    }
    const p = controle({ bulletins: [{ ...bulletin, status: 'draft' }] })
    expect(p.groupes.heure).toHaveLength(0)
    expect(p.anomalies.join()).toMatch(/non remis/)
  })
  it('signale un type confirmé qui contredit le bulletin au lieu de le modifier', () => {
    const p = controle({ bulletins: [{ ...bulletin, details: { profile: { salary_type: 'monthly' } } }] })
    expect(p.groupes.heure).toHaveLength(0)
    expect(p.anomalies.join()).toMatch(/type confirmé différent du bulletin/)
  })
  it('ne masque pas une ventilation incohérente et distingue zéro confirmé', () => {
    const p = controle({ diagnostic: { lignes: [{ ...ligne, quantiteConfirmee: { ...ligne.quantiteConfirmee, valeur: 0 } }] } })
    expect(p.groupes.heure[0].quantite).toBe(0)
    const faux = controle({ bulletins: [{ ...bulletin, gross_salary: 200000 }] })
    expect(faux.groupes.heure).toHaveLength(0)
    expect(faux.anomalies.join()).toMatch(/différente/)
  })
})

// De la quantité validée au fichier : le contrôle intermédiaire ne doit pas
// réintroduire un plafond arbitraire ni perdre un zéro confirmé.
it.each([0, 31])('produit un brouillon mensuel avec %s jours confirmés', (jours) => {
  const b = { ...bulletin, enterprise_id: 'e', period_start: '2026-11-01', period_end: '2026-11-30',
    is_deleted: false, sent_at: '2026-12-01T00:00:00Z', version: 1 }
  const diagnostic = { lignes: [{ ...ligne, type: 'monthly', sourceProfil: 'Contrat',
    quantiteConfirmee: { valeur: jours, source: 'Registre confirmé' } }] }
  const args = { diagnostic, salaries: [salarie], bulletins: [b], numeroEmployeur: '100', annee: 2026, mois: 11 }
  const resultat = controlePreparationCnss(args)
  expect(resultat.anomalies).toEqual([])
  const proposition = proposerPhotographieCnss({ ...args, controle: resultat, validations: [], enterpriseId: 'e' })
  const fichier = classeurDepuisPhotographieCnss(proposition, 'mois')
  expect(fichier.Sheets.Feuil2.G2.v).toBe(jours)
})
