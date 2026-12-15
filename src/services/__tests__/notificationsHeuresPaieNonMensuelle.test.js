import { describe, expect, it } from 'vitest'
import { preparerAlerteHeuresPaie } from '../../lib/preparerAlerteHeuresPaie'
import { calculerInstantaneHeures } from '../../lib/traitementAlerteHeures'

const emp = { id: 'E1', enterprise_id: 'ENT' }
const points = ['02','03','04','05','06'].flatMap((j) => ['in','out'].map((t) => ({
  id: `${j}-${t}`, employee_id: 'E1', enterprise_id: 'ENT', check_type: t,
  check_time: `2026-03-${j}T${t === 'in' ? '07' : '13'}:00:00Z`, is_auto_closed: false,
  anomalie: null, estimation_validee_le: null, estimation_remplacee_le: null,
})))
const contexte = { entrepriseId: 'ENT', employe: emp, settings: { include_overtime_in_payroll: true }, pointages: points,
  feries: [], seuils: { appariementHeures: 16 }, countryCode: 'BJ', historique: [], taux: null, debut: '2026-03-01', fin: '2026-03-31' }
const profil = (salary_type) => ({ employee_id: 'E1', enterprise_id: 'ENT', salary_type, hourly_rate: 1000, daily_rate: 8000, contract_hours_per_month: 86.67 })

describe('paies non mensuelles : alerte de vérification sans inventer une dette', () => {
  for (const mode of ['hourly','daily']) {
    it(`signale les heures à vérifier en paie ${mode} sans affirmer qu’elles sont impayées`, () => {
      const r = preparerAlerteHeuresPaie({ ...contexte, profil: profil(mode) })
      expect(r).toMatchObject({ ok: true, heuresEnAttente: null, heuresAVerifier: 10, heuresComplementaires: 10, motif: 'traitement_paie_a_verifier' })
      const instantane = { version: 'v', entreprise: { id: 'ENT', country_code: 'BJ' }, debut: contexte.debut, fin: contexte.fin,
        settings: contexte.settings, seuils: contexte.seuils, feries: [], historique: [], taux: null,
        salaries: [{ employe: emp, profil: profil(mode), pointages: points }] }
      expect(calculerInstantaneHeures({ travail: { entrepriseId: 'ENT', periode: '2026-03', bail: 'b' }, instantane })).toMatchObject({ ok: true, heures: 10, deposer: true })
    })
    it(`confirme zéro heure complémentaire en paie ${mode} seulement si le contrat est connu`, () => {
      const r = preparerAlerteHeuresPaie({ ...contexte, profil: profil(mode), pointages: [] })
      expect(r).toMatchObject({ ok: true, heuresEnAttente: null, heuresAVerifier: 0 })
      expect(preparerAlerteHeuresPaie({ ...contexte, profil: { ...profil(mode), contract_hours_per_month: null }, pointages: [] }).ok).toBe(false)
    })
  }
  it('refuse un tarif de paie non mensuelle absent', () => {
    expect(preparerAlerteHeuresPaie({ ...contexte, profil: { ...profil('hourly'), hourly_rate: null } }).ok).toBe(false)
    expect(preparerAlerteHeuresPaie({ ...contexte, profil: { ...profil('daily'), daily_rate: null } }).ok).toBe(false)
  })
})
