import { describe, expect, it } from 'vitest'
import { quantiteAutomatiqueCnss } from '../quantiteAutomatiqueCnss'
import { diagnostiquerCnssBenin } from '../diagnosticCnssBenin'
import { controlePreparationCnss, proposerPhotographieCnss } from '../controlePreparationCnss'

const contexte = { enterpriseId: 'e', employeeId: 's', debut: '2026-11-01', fin: '2026-11-30', nature: 'jours', validations: [] }
const bulletin = { id: 'b', enterprise_id: 'e', employee_id: 's', period_start: contexte.debut, period_end: contexte.fin, is_deleted: false, is_rectification: false, est_vivant: true, status: 'sent', sent_at: '2026-12-01T00:00:00Z', version: 1, gross_salary: 100, worked_days: 20, worked_hours: 160, details: { profile: { salary_type: 'monthly' }, earnings: [{ amount: 100, cnss_rubrique: 'brut' }], sources: { encheck: { workedDays: 20, totalWorkedMinutes: 9600 }, cnss_qualite: { version: 1, lecture_pointages: 'reussie', completude_pointages: 'verifiee', jours_fiables: true, heures_fiables: true, origine_profil: 'profil_lu', profil_effectif_periode: 'verifie', diagnostic_pointages: { disponible: true, anomalies: [] } } } } }
const calculer = (b, ctx = {}) => quantiteAutomatiqueCnss({ ...contexte, bulletin: b, ...ctx })
describe('quantités CNSS automatiques issues de sources qualifiées', () => {
  it('prépare une liste si les preuves conservées sont complètes et concordantes', () => {
    const salaries = [{ id: 's', first_name: 'Awa', last_name: 'Test', cnps_number: '01', hire_date: '2020-01-01' }]
    expect(calculer(bulletin)).toMatchObject({ valeur: 20, automatique: true })
    expect(calculer(bulletin, { nature: 'heures' })).toMatchObject({ valeur: 160 })
    const diagnostic = diagnostiquerCnssBenin({ ...contexte, salaries, bulletins: [bulletin] })
    const controle = controlePreparationCnss({ diagnostic, salaries, bulletins: [bulletin], numeroEmployeur: 'E1', annee: 2026, mois: 11 })
    expect(controle.anomalies).toEqual([])
    const p = proposerPhotographieCnss({ ...contexte, controle, diagnostic, salaries, bulletins: [bulletin], numeroEmployeur: 'E1', annee: 2026, mois: 11 })
    expect(p.groupes.mois[0].quantite).toBe(20)
  })
  it('rejette les sources non vérifiées, divergentes ou présentant une anomalie', () => {
    for (const modification of [
      b => { b.details.sources.cnss_qualite.completude_pointages = 'non_verifiee' },
      b => { b.details.sources.cnss_qualite.jours_fiables = false },
      b => { b.details.sources.cnss_qualite.diagnostic_pointages.anomalies = ['entree_sans_sortie'] },
      b => { b.details.sources.encheck.workedDays = 8 },
      b => { b.worked_days = 0 },
      b => { b.worked_days = 31; b.details.sources.encheck.workedDays = 31 },
      b => { b.status = 'draft' },
    ]) { const b = structuredClone(bulletin); modification(b); expect(calculer(b)).toBeNull() }
  })
  it('ne contourne pas une validation indisponible ou périmée', () => {
    expect(calculer(bulletin, { validations: null })).toBeNull()
    expect(calculer(bulletin, { validations: [{ ...contexte, enterprise_id: 'e', employee_id: 's', periode_debut: contexte.debut, periode_fin: contexte.fin, nature: 'jours' }] })).toBeNull()
  })
})
