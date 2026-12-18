import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { installerPlanningPaie } from './fixtures/planningGestesPaie'
const etat = vi.hoisted(() => ({ client: null }))
vi.mock('../../lib/db', () => ({ db: () => etat.client }))
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import PayrollService from '../payrollService'
import FeatureService from '../featureService'
import TaxationService from '../taxationService'
import HolidayService from '../holidayService'
import * as Seuils from '../seuilsPointage'
import { CONTRAT_GESTES_PAIE } from '../lectureGestesPaie'

const ent = '10000000-0000-0000-0000-000000000001', emp = '20000000-0000-0000-0000-000000000001'
const debut = '2027-01-04', fin = '2027-01-05'
const employee = { id: emp, enterprise_id: ent, is_active: true }
const opts = {}
const horaire = (debut = '08:00', fin = '16:00') => ({ type: 'horaire', debut, fin, pause: false })
let sql, tables, lectures, alterer, tronquer
function requete(nom) {
  // Aucun accès aux grilles/affectations historiques n'est admis dans ce candidat.
  if (['work_schedules', 'employee_schedules'].includes(nom)) throw new Error('Repli historique interdit')
  const q = {}
  for (const m of ['select', 'eq', 'gte', 'lte', 'lt', 'order']) q[m] = () => q
  q.maybeSingle = async () => ({ data: tables[nom], error: null })
  q.range = async (a, b) => ({ data: tables[nom].slice(a, b + 1), count: tables[nom].length + (tronquer === nom ? 1 : 0), error: null })
  return q
}
function client() {
  return {
    from: requete,
    rpc: (nom, args) => {
      if (nom === 'encheck_pauses_lire') return requete('pauses')
      if (nom !== 'encheck_planning_gestes_lire') throw new Error('Ancien lecteur interdit')
      return (async () => {
        lectures++
        const r = await sql.query('select encheck_planning_gestes_lire($1,$2,$3,$4) r', [args.p_enterprise, args.p_employees, args.p_debut, args.p_fin])
        const resultat = { data: r.rows[0].r, error: null }
        return alterer ? alterer(resultat) : resultat
      })()
    },
  }
}
const charger = (options = opts) => PayrollService.loadPayrollSourceData(ent, debut, fin, options)
const calculer = source => PayrollService.calculerDepuisSourcePaie(employee, source, debut, fin, { countryCode: source.countryCode, seuils: source.seuilsPointage })
const badge = (id, type, temps) => ({ id, employee_id: emp, enterprise_id: ent, check_type: type, check_time: temps })
async function poser(jour, valeur, employeeId = emp, revision = null) {
  const geste = valeur.type === 'reprise_general'
    ? { action: 'reprendre_general', cible: { employeeId, jour, revision } }
    : { action: 'poser', cible: { employeeId, jour, revision }, valeur }
  await sql.query('select encheck_planning_gestes_ecrire($1,$2,$3,$4)', [ent, crypto.randomUUID(), [geste], 'Correction fictive motivée'])
}

beforeAll(async () => {
  sql = new PGlite()
  await installerPlanningPaie(sql, ent, emp)
})
afterAll(async () => sql?.close())
beforeEach(async () => {
  vi.stubEnv('DEV', false) // Le chemin livré ne dépend plus du mode DEV.
  vi.useFakeTimers(); vi.setSystemTime(new Date('2028-01-01T00:00:00Z'))
  await sql.exec(`begin; insert into encheck_planning_gestes_activation values('${ent}','gestes-v1'); set local role authenticated;`)
  tables = { enterprises: { id: ent, country_code: 'BJ', module_planning: true, timezone: 'UTC' }, employees: [employee], attendances: [], absences: [], pauses: [] }
  lectures = 0; alterer = null; tronquer = null; etat.client = client()
  vi.spyOn(FeatureService, 'loadSchedules').mockImplementation(() => { throw new Error('Repli historique interdit') })
  vi.spyOn(FeatureService, 'getOvertimeSettingsParEntreprise').mockResolvedValue({ [ent]: { daily_threshold: 8, rate_normal: 25, rate_major: 50, include_weekends: true } })
  vi.spyOn(HolidayService, 'getHolidaysForRange').mockResolvedValue([])
  vi.spyOn(Seuils, 'chargerSeuilsPointage').mockResolvedValue({ ...Seuils.SEUILS_PAR_DEFAUT, chargement: 'base' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await poser(debut, horaire(), null)
  await poser(fin, { type: 'repos' }, null)
})
afterEach(async () => { await sql.exec('rollback'); vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('RPC de production A → chargement paie réel → calcul, environnement fictif', () => {
  it('relit dans un second client la priorité personnelle et calcule réellement heures, seuil et retard', async () => {
    await poser(debut, horaire('09:00', '17:00'))
    tables.attendances = [badge('i', 'in', `${debut}T09:15:00Z`), badge('o', 'out', `${debut}T17:15:00Z`)]
    etat.client = client() // Autre contexte transport, même persistance SQL.
    const source = await charger(), r = calculer(source)
    expect(r.totalWorkedMinutes).toBe(480)
    expect(r.retardsMinutes).toBe(15)
    expect(r.planningParJour[debut].provenance).toMatchObject({ source: 'personnelle', type: 'horaire', contrat: CONTRAT_GESTES_PAIE })
    expect(source.schedules).toEqual([])
    expect(source.planningPaie.affectations).toEqual([])
    expect(FeatureService.loadSchedules).not.toHaveBeenCalled()
    expect(lectures).toBe(1)
    vi.spyOn(TaxationService, 'calculateDetailedPayslip').mockResolvedValue({ contributions: { employee: [], employer: [] }, tax: { totalTax: 0 }, impot_a_verifier: true })
    const bulletin = await PayrollService.buildPayrollSlip({ employee, enCheckData: r,
      profile: { salary_type: 'hourly', hourly_rate: 1000 }, settings: { ...PayrollService.getDefaultPayrollSettings(), currency: 'XOF' },
      periodStart: debut, periodEnd: fin, overtimeSettings: source.overtimeSettings, importedData: {} })
    expect(bulletin).toMatchObject({ grossSalary: 8000, netSalary: 8000, contratPlanning: 'gestes-v1' })
  })
  it('une correction invalide l’aperçu précédent sans le réécrire ni établir un bulletin', async () => {
    const bulletin = vi.spyOn(PayrollService, 'buildPayrollSlip')
    const source = await charger(), avant = calculer(source)
    await PayrollService.verifierPlanningPaieSource(source, debut, fin)
    await poser(debut, horaire('10:00', '18:00'), null, '1')
    await expect(PayrollService.verifierPlanningPaieSource(source, debut, fin)).rejects.toThrow(/changé/)
    expect(calculer(await charger()).planningParJour[debut].plan.start_time).toBe('10:00')
    expect(avant.planningParJour[debut].plan.start_time).toBe('08:00')
    expect(bulletin).not.toHaveBeenCalled()
  })
  it('le retour général consomme la case générale, sans aucune grille historique', async () => {
    await poser(debut, horaire('10:00', '18:00'))
    await poser(debut, { type: 'reprise_general' }, emp, '1')
    expect(calculer(await charger()).planningParJour[debut].provenance).toMatchObject({ source: 'generale', reprise: true })
  })
  it('une case vide masque le général et bloque une journée pointée, sans la payer zéro', async () => {
    await poser(debut, { type: 'vide' })
    tables.attendances = [badge('i', 'in', `${debut}T08:00:00Z`), badge('o', 'out', `${debut}T16:00:00Z`)]
    const source = await charger()
    expect(() => calculer(source)).toThrow(/Aucun créneau/)
  })
  it.each([{ type: 'conge' }, { type: 'pause_autonome', debut: '12:00', fin: '13:00' }])('ne transforme pas $type en repos ou absence approuvée', async valeur => {
    await poser(debut, valeur)
    const source = await charger()
    expect(source.absences).toEqual([])
    expect(() => calculer(source)).toThrow(/non calculable/)
  })
  it('conserve les nuits et les pauses réelles, pas une déduction automatique de la pause prévue', async () => {
    await poser(debut, { ...horaire('22:00', '06:00'), pause: true, pauseDebut: '01:00', pauseFin: '02:00' }, null, '1')
    tables.attendances = [badge('i', 'in', `${debut}T22:00:00Z`), badge('o', 'out', `${fin}T06:00:00Z`)]
    const sansPause = calculer(await charger())
    expect(sansPause.totalWorkedMinutes).toBe(480)
    tables.pauses = [{ id: 'p', enterprise_id: ent, employe_id: emp, jour: fin, debut: `${fin}T01:00:00Z`, fin: `${fin}T02:00:00Z`, statut: 'reelle', source: 'pointee' }]
    expect(calculer(await charger()).totalWorkedMinutes).toBe(420)
  })
  it.each([
    r => ({ ...r, error: { message: 'Lecture interdite' } }),
    r => ({ ...r, data: { ...r.data, contrat: 'inconnu' } }),
    r => ({ ...r, data: { ...r.data, contrat: undefined } }),
    r => ({ ...r, data: { ...r.data, employeeIds: [] } }),
    r => ({ ...r, data: { ...r.data, debut: debut } }),
    r => ({ ...r, data: { ...r.data, fin: fin } }),
    r => ({ ...r, data: { ...r.data, complet: undefined } }),
    r => ({ ...r, data: { ...r.data, enterpriseId: 'autre' } }),
    r => ({ ...r, data: { ...r.data, complet: false } }),
    r => ({ ...r, data: { ...r.data, lignes: null } }),
    r => ({ ...r, data: { ...r.data, lignes: [...r.data.lignes, r.data.lignes[0]] } }),
    r => ({ ...r, data: { ...r.data, lignes: r.data.lignes.map(l => ({ ...l, valeur: { type: 'inconnu' } })) } }),
  ])('bloque la réponse incompatible/incomplète %# sans repli', async transformer => {
    alterer = transformer
    await expect(charger()).rejects.toThrow(/Aucun calcul/)
    expect(FeatureService.loadSchedules).not.toHaveBeenCalled()
  })
  it('une liste vide ou une journée manquante ne permet aucun calcul sur le général historique', async () => {
    alterer = r => ({ ...r, data: { ...r.data, lignes: [] } })
    const source = await charger()
    expect(() => calculer(source)).toThrow(/incompatible ou incomplète/)
  })
  it('bloque une source de pointages tronquée', async () => {
    tronquer = 'attendances'
    await expect(charger()).rejects.toThrow(/Aucun calcul/)
  })
  it('refuse une ancienne option de recette au lieu de changer de contrat', async () => {
    await expect(charger({ contratLecturePaie: 'gestes-preparation-v1' })).rejects.toThrow(/Aucun calcul/)
    expect(lectures).toBe(0)
    expect(FeatureService.loadSchedules).not.toHaveBeenCalled()
  })
  it('refuse une activation absente, sans repli ni tentative de la créer', async () => {
    await sql.exec('reset role; delete from encheck_planning_gestes_activation; set local role authenticated;')
    await expect(charger()).rejects.toThrow(/Aucun calcul/)
    expect(FeatureService.loadSchedules).not.toHaveBeenCalled()
  })
  it('un état entreprise inconnu ne devient pas Planning désactivé', async () => {
    delete tables.enterprises.module_planning
    await expect(charger()).rejects.toThrow(/Aucun calcul/)
    expect(lectures).toBe(0)
    expect(FeatureService.loadSchedules).not.toHaveBeenCalled()
  })
  it('un appel direct avec les sources de production utilise les horaires sans drapeau de recette', async () => {
    const source = await charger()
    const ancien = vi.spyOn(PayrollService, 'calculateWorkedMinutesByDay')
    const r = PayrollService.getEmployeeEnCheckData(employee, source.attendances, source.absences,
      source.overtimeSettings, source.schedules, source.holidaySet, source.holidayMap, debut, fin,
      { countryCode: source.countryCode, seuils: source.seuilsPointage, planningPaie: source.planningPaie })
    expect(r.contratPlanning).toBe('gestes-v1')
    expect(r.recetteCases).toBeUndefined()
    expect(ancien).not.toHaveBeenCalled()
  })
  it('une source privée de sa lecture ne valide ni fraîcheur ni calcul', async () => {
    const source = await charger()
    source.planningPaie = null
    expect(() => calculer(source)).toThrow(/incompatible ou incomplète/)
    await expect(PayrollService.verifierPlanningPaieSource(source, debut, fin)).rejects.toThrow(/incompatible ou incomplète/)
  })
  it('un appel direct avec un contrat inconnu ou des grilles injectées ne peut calculer', async () => {
    const source = await charger()
    const ancien = vi.spyOn(PayrollService, 'calculateWorkedMinutesByDay')
    source.schedules = [{ id: 'ancienne', enterprise_id: ent, is_default: true }]
    expect(() => calculer(source)).toThrow(/Repli historique interdit/)
    source.schedules = []; source.planningPaie.lecture.contrat = 'inconnu'
    expect(() => calculer(source)).toThrow(/incompatible|inconnu/)
    expect(ancien).not.toHaveBeenCalled()
  })
})
