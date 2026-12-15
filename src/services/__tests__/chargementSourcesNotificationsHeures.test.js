import { describe, expect, it, vi } from 'vitest'
import { creerAdaptateurNotificationsHeures, toutesLesPages } from '../../lib/chargementSourcesNotificationsHeures'
import { traiterAlerteHeures } from '../../lib/traitementAlerteHeures'

const ENT = '11111111-1111-4111-8111-111111111111'
const EMP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const JETON = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const travail = { entrepriseId: ENT, periode: '2026-03', bail: JETON, revision: 4 }
const pointages = ['02','03','04','05','06'].flatMap((j) => ['in','out'].map((type) => ({
  id: `${j}-${type}`, enterprise_id: ENT, employee_id: EMP, check_type: type,
  check_time: `2026-03-${j}T${type === 'in' ? '07' : '13'}:00:00Z`,
  is_auto_closed: false, anomalie: null, estimation_validee_le: null, estimation_remplacee_le: null,
})))
const donnees = () => ({
  enterprises: [{ id: ENT, country_code: 'BJ', is_active: true, timezone: 'UTC' }],
  employees: [{ id: EMP, enterprise_id: ENT, is_active: true }],
  employee_payroll_profiles: [{ id: 'p', enterprise_id: ENT, employee_id: EMP, is_active: true, salary_type: 'monthly', base_salary: 173330, contract_hours_per_month: 86.67 }],
  payroll_settings: [], attendances: pointages, encheck_reglages_pointage: [],
  public_holidays: [], enterprise_holiday_overrides: [], encheck_taux_heures_complementaires: [],
})
function clientSimulation(tables, options = {}) {
  const appels = []
  const rpc = vi.fn(async (nom) => ({ data: nom === 'encheck_heures_file_confirmer', error: null }))
  const from = (table) => {
    let liste = [...(tables[table] || [])], erreur = null, sansDate = false
    const q = {
      select: () => q,
      eq: (cle, valeur) => { liste = liste.filter((r) => r[cle] === valeur); return q },
      is: (cle, valeur) => { if (cle === 'check_time') sansDate = true; liste = liste.filter((r) => r[cle] === valeur); return q },
      gte: (cle, valeur) => { liste = liste.filter((r) => cle === 'check_time' ? Date.parse(r[cle]) >= Date.parse(valeur) : r[cle] >= valeur); return q },
      lt: (cle, valeur) => { liste = liste.filter((r) => cle === 'check_time' ? Date.parse(r[cle]) < Date.parse(valeur) : r[cle] < valeur); return q },
      or: () => { liste = liste.filter((r) => r.enterprise_id === ENT || r.enterprise_id === null); return q },
      order: () => { liste.sort((a,b) => a.id.localeCompare(b.id)); return q },
      range: async (debut, fin) => { appels.push({ table, debut, sansDate }); erreur = options.erreur === table ? { message: 'panne' } : null; return { data: erreur ? null : liste.slice(debut, Math.min(fin + 1, debut + (options.maxRows || 500))), count: liste.length, error: erreur } },
      limit: async (n) => ({ data: liste.slice(0,n), error: null }),
    }
    return q
  }
  return { from, rpc, appels }
}

describe('chargeur serveur de sources de notifications', () => {
  it('reconstruit depuis les sources paginées et confirme avec la révision et le bail', async () => {
    const client = clientSimulation(donnees())
    const resultat = await traiterAlerteHeures(creerAdaptateurNotificationsHeures(client), travail)
    expect(resultat).toEqual({ ok: true, heures: 10, alerteNecessaire: true })
    expect(client.rpc).toHaveBeenCalledWith('encheck_heures_file_confirmer', { p_entreprise: ENT, p_periode: '2026-03-01', p_revision: 4, p_jeton: JETON, p_heures: 10 })
  })
  it('recueille plus de 500 lignes et respecte les surcharges des jours fériés', async () => {
    const t = donnees()
    t.public_holidays = [{ id: 'f', enterprise_id: null, country_code: 'BJ', date: '2025-03-04', is_recurring: true }]
    t.enterprise_holiday_overrides = [{ id: 'o', enterprise_id: ENT, holiday_id: 'f', is_enabled: false }]
    t.attendances = [...pointages, ...Array.from({ length: 501 }, (_,i) => ({ ...pointages[0], id: `z${String(i).padStart(4,'0')}`, employee_id: 'autre' }))]
    const client = clientSimulation(t)
    const a = creerAdaptateurNotificationsHeures(client)
    const instantane = await a.chargerInstantane(travail)
    expect(client.appels.filter((x) => x.table === 'attendances' && !x.sansDate).map((x) => x.debut)).toEqual([0,500])
    expect(instantane.feries).toEqual([])
    expect(instantane.salaries[0].pointages).toHaveLength(10)
  })
  it('ne confond pas une limite PostgREST basse avec la fin de la liste', async () => {
    const t = donnees()
    t.attendances = Array.from({ length: 501 }, (_,i) => ({ ...pointages[0], id: `z${String(i).padStart(4,'0')}` }))
    const client = clientSimulation(t, { maxRows: 100 })
    const instantane = await creerAdaptateurNotificationsHeures(client).chargerInstantane(travail)
    expect(instantane.salaries[0].pointages).toHaveLength(501)
    expect(client.appels.filter((x) => x.table === 'attendances' && !x.sansDate).map((x) => x.debut)).toEqual([0,100,200,300,400,500])
  })
  it('refuse un compte manquant ou changeant entre pages', async () => {
    const sansCompte = { order: () => sansCompte, range: async () => ({ data: [], error: null }) }
    await expect(toutesLesPages(() => sansCompte)).rejects.toThrow(/indisponibles/i)
    let appel = 0
    const changeant = { order: () => changeant, range: async () => ({ data: [{ id: String(++appel) }], count: appel === 1 ? 2 : 3, error: null }) }
    await expect(toutesLesPages(() => changeant)).rejects.toThrow(/modifiées/i)
  })
  it('une page en panne, une source ou un profil manquant ne produisent pas un faux vide', async () => {
    for (const options of [{ erreur: 'attendances' }, { erreur: 'encheck_taux_heures_complementaires' }]) {
      const client = clientSimulation(donnees(), options)
      expect(await traiterAlerteHeures(creerAdaptateurNotificationsHeures(client), travail)).toEqual({ ok: false, motif: 'traitement_indisponible' })
      expect(client.rpc).not.toHaveBeenCalledWith('encheck_heures_file_confirmer', expect.anything())
    }
    const sansDate = donnees(); sansDate.attendances = [...pointages, { ...pointages[0], id: 'sans-date', check_time: null }]
    const avecDateManquante = clientSimulation(sansDate)
    expect((await traiterAlerteHeures(creerAdaptateurNotificationsHeures(avecDateManquante), travail)).ok).toBe(false)
    expect(avecDateManquante.rpc).not.toHaveBeenCalledWith('encheck_heures_file_confirmer', expect.anything())
    const inactif = donnees(); inactif.employee_payroll_profiles[0].is_active = false
    const clientInactif = clientSimulation(inactif)
    expect((await traiterAlerteHeures(creerAdaptateurNotificationsHeures(clientInactif), travail)).ok).toBe(false)
    expect(clientInactif.rpc).not.toHaveBeenCalledWith('encheck_heures_file_confirmer', expect.anything())
    const t = donnees(); t.employee_payroll_profiles = []
    const client = clientSimulation(t)
    expect((await traiterAlerteHeures(creerAdaptateurNotificationsHeures(client), travail)).ok).toBe(false)
    expect(client.rpc).not.toHaveBeenCalledWith('encheck_heures_file_confirmer', expect.anything())
  })
  it('refuse de certifier les sessions à cheval sur les périodes et les dates locales divergentes', async () => {
    const badge = (id, type, date) => ({ ...pointages[0], id, check_type: type, check_time: date })
    for (const [tz, badges] of [
      ['UTC', [badge('a', 'in', '2026-03-31T23:00:00Z'), badge('b', 'out', '2026-04-01T07:00:00Z')]],
      ['UTC', [badge('a', 'in', '2026-02-28T23:00:00Z'), badge('b', 'out', '2026-03-01T07:00:00Z')]],
      ['Africa/Porto-Novo', [badge('a', 'in', '2026-03-01T23:30:00Z')]],
      ['Africa/Porto-Novo', [badge('a', 'in', '2026-02-28T23:30:00Z')]],
      ['America/New_York', [badge('a', 'in', '2026-04-01T03:30:00Z')]],
      ['America/New_York', [badge('a', 'in', '2026-03-01T03:30:00Z')]],
    ]) {
      const t = donnees(); t.enterprises[0].timezone = tz; t.attendances = badges
      const client = clientSimulation(t)
      expect((await traiterAlerteHeures(creerAdaptateurNotificationsHeures(client), travail)).ok).toBe(false)
      expect(client.rpc).not.toHaveBeenCalledWith('encheck_heures_file_confirmer', expect.anything())
    }
    const t = donnees(); t.enterprises[0].timezone = 'fuseau-invalide'
    expect((await traiterAlerteHeures(creerAdaptateurNotificationsHeures(clientSimulation(t)), travail)).ok).toBe(false)
  })
  it('la confirmation refuse une version ou un bail périmé', async () => {
    const client = clientSimulation(donnees()); const a = creerAdaptateurNotificationsHeures(client)
    expect(await a.confirmer(travail, { version: '3', heures: 10 })).toBe(false)
    client.rpc.mockResolvedValueOnce({ data: false, error: null })
    expect(await a.confirmer(travail, { version: '4', heures: 10 })).toBe(false)
  })
  it('arrête une lecture qui atteindrait la limite sans page finale', async () => {
    const q = { order: () => q, range: async () => ({ data: Array(500).fill({}), count: 50001, error: null }) }
    await expect(toutesLesPages(() => q)).rejects.toThrow(/limite/i)
  })
})
