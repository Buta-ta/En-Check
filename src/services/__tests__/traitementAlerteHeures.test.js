import { describe, expect, it, vi } from 'vitest'
import { calculerInstantaneHeures, traiterAlerteHeures } from '../../lib/traitementAlerteHeures'

const travail = { entrepriseId: 'ENT', periode: '2026-03', bail: 'jeton' }
const employe = { id: 'E1', enterprise_id: 'ENT' }
const profil = { employee_id: 'E1', enterprise_id: 'ENT', salary_type: 'monthly', base_salary: 173330, contract_hours_per_month: 86.67 }
const pointages = ['02','03','04','05','06'].flatMap((jour) => ['in', 'out'].map((type) => ({
  id: `${jour}-${type}`, is_auto_closed: false, anomalie: null, estimation_validee_le: null, estimation_remplacee_le: null, enterprise_id: 'ENT', employee_id: 'E1', check_type: type,
  check_time: `2026-03-${jour}T${type === 'in' ? '07' : '13'}:00:00Z`,
})))
const instantane = { version: 'v1', entreprise: { id: 'ENT', country_code: 'BJ' }, debut: '2026-03-01', fin: '2026-03-31',
  settings: { include_overtime_in_payroll: true }, seuils: { appariementHeures: 16 }, feries: [], historique: [], taux: null,
  salaries: [{ employe, profil, pointages }] }
const adapter = () => ({ chargerInstantane: vi.fn().mockResolvedValue(instantane), confirmer: vi.fn().mockResolvedValue(true), signalerEchec: vi.fn().mockResolvedValue() })

describe('traitement serveur préparatoire des alertes heures', () => {
  it('prépare le constat et ne confirme qu’au dépôt transactionnel', async () => {
    const a = adapter()
    expect(await traiterAlerteHeures(a, travail)).toEqual({ ok: true, heures: 10, alerteNecessaire: true })
    expect(a.confirmer).toHaveBeenCalledWith(travail, { ok: true, version: 'v1', heures: 10, deposer: true })
    expect(a.signalerEchec).not.toHaveBeenCalled()
  })
  it('un vrai zéro est confirmé sans créer de message', async () => {
    const a = adapter(); a.chargerInstantane.mockResolvedValue({ ...instantane, salaries: [] })
    expect(await traiterAlerteHeures(a, travail)).toEqual({ ok: true, heures: 0, alerteNecessaire: false })
  })
  it('sans aucun badge confirmé, un profil absent ne fabrique pas des heures', async () => {
    const a = adapter(); a.chargerInstantane.mockResolvedValue({ ...instantane, salaries: [{ employe, profil: null, pointages: [] }] })
    expect(await traiterAlerteHeures(a, travail)).toEqual({ ok: true, heures: 0, alerteNecessaire: false })
    expect(a.confirmer).toHaveBeenCalled()
    a.chargerInstantane.mockResolvedValue({ ...instantane, salaries: [{ employe, profil: null, pointages: [pointages[0]] }] })
    a.confirmer.mockClear()
    expect((await traiterAlerteHeures(a, travail)).ok).toBe(false)
    expect(a.confirmer).not.toHaveBeenCalled()
    a.chargerInstantane.mockResolvedValue({ ...instantane, salaries: [{ employe: { ...employe, enterprise_id: 'autre' }, profil: null, pointages: [] }] })
    expect((await traiterAlerteHeures(a, travail)).ok).toBe(false)
  })
  it('refuse une source illisible plutôt que de confirmer le zéro partiel', async () => {
    const a = adapter(); a.chargerInstantane.mockResolvedValue({ ...instantane, salaries: [{ employe, profil, pointages: null }] })
    expect(await traiterAlerteHeures(a, travail)).toEqual({ ok: false, motif: 'sources_incompletes' })
    expect(a.confirmer).not.toHaveBeenCalled()
    expect(a.signalerEchec).toHaveBeenCalledWith(travail, 'sources_incompletes')
  })
  it('refuse un bail expiré ou une version périmée au dépôt', async () => {
    const a = adapter(); a.confirmer.mockResolvedValue(false)
    expect(await traiterAlerteHeures(a, travail)).toEqual({ ok: false, motif: 'instantane_perime' })
    expect(a.signalerEchec).toHaveBeenCalledWith(travail, 'instantane_perime')
  })
  it('ne révèle pas les données ou erreurs du chargeur', async () => {
    const a = adapter(); a.chargerInstantane.mockRejectedValue(new Error('secret de paie'))
    expect(await traiterAlerteHeures(a, travail)).toEqual({ ok: false, motif: 'traitement_indisponible' })
    expect(a.confirmer).not.toHaveBeenCalled()
  })
  it('refuse les mois ou années impossibles', () => {
    for (const periode of ['2026-00', '2026-13', '0000-01']) expect(calculerInstantaneHeures({ travail: { ...travail, periode }, instantane }).ok).toBe(false)
  })
  it('refuse doublons, entreprise différente et périodes incomplètes', () => {
    for (const changes of [
      { salaries: [...instantane.salaries, ...instantane.salaries] },
      { entreprise: { id: 'autre', country_code: 'BJ' } }, { debut: '2026-03-02' }, { fin: '2026-03-30' },
      { salaries: null }, { version: null },
      { salaries: [], feries: null }, { salaries: [], historique: null }, { salaries: [], seuils: null },
      { salaries: [], settings: null }, { salaries: [], taux: undefined }, { salaries: [], entreprise: { id: 'ENT', country_code: null } },
      { salaries: [], feries: [{ date: '2026-02-30' }] }, { salaries: [], historique: [{ date_effet: '2026-13-01' }] },
    ]) expect(calculerInstantaneHeures({ travail, instantane: { ...instantane, ...changes } }).ok).toBe(false)
  })
})
