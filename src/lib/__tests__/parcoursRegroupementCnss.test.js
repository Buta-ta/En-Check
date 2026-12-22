import { expect, it } from 'vitest'
import { diagnostiquerCnssBenin } from '../diagnosticCnssBenin'
import { controlePreparationCnss, proposerPhotographieCnss } from '../controlePreparationCnss'
import { classeurDepuisPhotographieCnss } from '../preparationCnssBenin'
const salarie = { id: 's', first_name: 'Awa', last_name: 'TEST', cnps_number: '001', hire_date: '2020-01-01' }
const bulletin = (id, debut, fin, brut, jours) => ({ id, enterprise_id: 'e', employee_id: 's', period_start: debut, period_end: fin,
  is_deleted: false, est_vivant: true, is_rectification: false, status: 'sent', sent_at: '2026-12-01T00:00:00Z', version: 1,
  gross_salary: brut, worked_days: jours, worked_hours: 80,
  details: { profile: { salary_type: 'monthly' }, earnings: [{ amount: brut, cnss_rubrique: 'brut' }] } })
const bulletins = [bulletin('a','2026-11-01','2026-11-15',100000,12), bulletin('b','2026-11-16','2026-11-30',110000,11)]
const validation = (b, nature) => ({ id: `${b.id}-${nature}`, enterprise_id: 'e', employee_id: 's', bulletin_id: b.id,
  periode_debut: b.period_start, periode_fin: b.period_end, nature, numero_ordre: 1, source: 'Contrat et registre', auteur_id: 'admin',
  bulletin_version: b.version, bulletin_brut: b.gross_salary, bulletin_jours: b.worked_days, bulletin_heures: b.worked_hours,
  bulletin_type: 'monthly', bulletin_gains: b.details.earnings, bulletin_remise: b.sent_at,
  ...(nature === 'profil' ? { valeur_texte: 'monthly' } : { valeur: b.worked_days }) })
const validations = bulletins.flatMap(b => [validation(b,'profil'), validation(b,'jours')])
const evenement = { id: 'r', enterprise_id: 'e', employee_id: 's', periode_debut: '2026-11-01', periode_fin: '2026-11-30', numero_ordre: 1,
  source: 'Employeur confirmé', confirmation_employeur: true, auteur_id: 'admin', cree_le: '2026-12-02T00:00:00Z',
  bulletins: bulletins.map(b => ({ id: b.id, period_start: b.period_start, period_end: b.period_end, version: b.version, sent_at: b.sent_at,
    gross_salary: b.gross_salary, worked_days: b.worked_days, worked_hours: b.worked_hours, earnings: b.details.earnings, salary_type: 'monthly' })) }
const args = { enterpriseId: 'e', debut: '2026-11-01', fin: '2026-11-30', salaries: [salarie], bulletins, validations }
it('produit une ligne mensuelle depuis les deux bulletins qualifiés et la confirmation tracée', () => {
  const diagnostic = diagnostiquerCnssBenin({ ...args, regroupements: [evenement] })
  expect(diagnostic.lignes).toHaveLength(1)
  expect(diagnostic.lignes[0]).toMatchObject({ bulletinIds: ['a','b'], totalPaie: 210000, quantiteConfirmee: { valeur: 23 } })
  const controle = controlePreparationCnss({ ...args, diagnostic, numeroEmployeur: '01', annee: 2026, mois: 11 })
  expect(controle.anomalies).toEqual([])
  const proposition = proposerPhotographieCnss({ ...args, controle, diagnostic, numeroEmployeur: '01', annee: 2026, mois: 11 })
  expect(proposition.bulletins).toHaveLength(2)
  const feuille = classeurDepuisPhotographieCnss(proposition, 'mois').Sheets.Feuil2
  expect(feuille.G2.v).toBe(23); expect(feuille.H2.v).toBe(210000)
})
it('ne regroupe pas si la confirmation est absente ou si un bulletin a changé', () => {
  expect(diagnostiquerCnssBenin({ ...args, regroupements: [] }).lignes).toHaveLength(0)
  expect(diagnostiquerCnssBenin({ ...args, bulletins: [bulletins[0], { ...bulletins[1], gross_salary: 120000 }], regroupements: [evenement] }).lignes).toHaveLength(0)
  expect(diagnostiquerCnssBenin({ ...args, validations: validations.filter(v => v.id !== 'b-jours'), regroupements: [evenement] }).lignes).toHaveLength(0)
})
