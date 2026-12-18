import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { installerPlanningPaie } from './fixtures/planningGestesPaie'
const etat = vi.hoisted(() => ({ client: null }))
vi.mock('../../lib/db', () => ({ db: () => etat.client }))
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import PayrollService from '../payrollService'
import FeatureService from '../featureService'
import HolidayService from '../holidayService'
import * as SeuilsPointage from '../seuilsPointage'

const ent = '10000000-0000-0000-0000-000000000001', emp = '20000000-0000-0000-0000-000000000001'
const debut = '2027-01-04', fin = '2027-01-05'
const employee = { id: emp, enterprise_id: ent, is_active: true }
const defaut = { id: 'def', enterprise_id: ent, is_default: true, is_active: true, work_days: [1, 2, 3, 4, 5, 6, 7], start_time: '07:00', end_time: '15:00', has_break: false }
let sql, tables, panne, compteTronque
const ligne = (jour, extra = {}) => ({ jour, actif: true, debut: '09:00', fin: '17:00', pause: false, pauseDebut: null, pauseFin: null, repriseGeneral: false, revision: null, ...extra })
const badge = (id, type, instant) => ({ id, employee_id: emp, enterprise_id: ent, check_type: type, check_time: instant })
function requete(data, erreur = false, tronque = false) {
  const q = {}
  let lignes = data
  for (const nom of ['select', 'order']) q[nom] = () => q
  for (const nom of ['eq', 'gte', 'lte', 'lt']) q[nom] = (cle, valeur) => {
    if (Array.isArray(lignes)) lignes = lignes.filter(l => {
      const a = cle === 'check_time' ? Date.parse(l[cle]) : l[cle]
      const b = cle === 'check_time' ? Date.parse(valeur) : valeur
      return nom === 'eq' ? a === b : nom === 'gte' ? a >= b : nom === 'lte' ? a <= b : a < b
    })
    return q
  }
  const resultat = () => ({ data: erreur ? null : lignes, error: erreur ? { message: 'refus simulé' } : null, count: Array.isArray(lignes) ? lignes.length + (tronque ? 1 : 0) : null })
  q.range = async (a, b) => ({ ...resultat(), data: erreur ? null : lignes.slice(a, b + 1) })
  q.maybeSingle = async () => resultat()
  q.then = (ok, ko) => Promise.resolve(resultat()).then(ok, ko)
  return q
}
beforeAll(async () => {
  sql = new PGlite()
  await installerPlanningPaie(sql, ent, emp)
})
afterAll(async () => { await sql?.close() })
beforeEach(async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2028-01-01T00:00:00Z'))
  // Les révisions sont immuables : isoler chaque scénario par rollback.
  await sql.exec(`begin; insert into encheck_planning_gestes_activation values('${ent}','gestes-v1'); set local role authenticated;`)
  panne = null; compteTronque = null
  tables = { enterprises: { id: ent, country_code: 'BJ', timezone: 'UTC', module_planning: true }, employees: [employee], attendances: [], absences: [], employee_schedules: [], pauses: [] }
  etat.client = {
    from: nom => requete(tables[nom], panne === nom, compteTronque === nom),
    rpc: (nom, args) => {
      if (nom === 'encheck_pauses_lire') return requete(tables.pauses, panne === 'pauses', compteTronque === 'pauses')
      if (panne === 'cases') return Promise.resolve({ data: null, error: { message: 'refus' } })
      return (async () => {
        try {
          if (nom !== 'encheck_planning_gestes_lire') throw new Error('Ancien lecteur interdit')
          const r = await sql.query('select encheck_planning_gestes_lire($1,$2,$3,$4) r', [args.p_enterprise, args.p_employees, args.p_debut, args.p_fin])
          return { data: r.rows[0].r, error: null }
        } catch (error) { return { data: null, error } }
      })()
    },
  }
  vi.spyOn(FeatureService, 'getOvertimeSettingsParEntreprise').mockResolvedValue({ [ent]: { daily_threshold: 8, rate_normal: 25, rate_major: 50, include_weekends: true } })
  vi.spyOn(FeatureService, 'loadSchedules').mockResolvedValue([defaut])
  vi.spyOn(HolidayService, 'getHolidaysForRange').mockResolvedValue([])
  vi.spyOn(SeuilsPointage, 'chargerSeuilsPointage').mockResolvedValue({ ...SeuilsPointage.SEUILS_PAR_DEFAUT, chargement: 'base' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await ecrire([ligne(debut), ligne(fin)], null)
})
afterEach(async () => { await sql.exec('rollback'); vi.useRealTimers(); vi.restoreAllMocks() })
const charger = () => PayrollService.loadPayrollSourceData(ent, debut, fin)
async function ecrire(jours, employeeId = emp) {
  const gestes = jours.map(j => ({ action: j.repriseGeneral ? 'reprendre_general' : 'poser',
    cible: { employeeId, jour: j.jour, revision: j.revision },
    ...(j.repriseGeneral ? {} : { valeur: j.actif ? { type: 'horaire', debut: j.debut, fin: j.fin, pause: j.pause,
      ...(j.pause ? { pauseDebut: j.pauseDebut, pauseFin: j.pauseFin } : {}) } : { type: 'repos' } }) }))
  return sql.query('select encheck_planning_gestes_ecrire($1,$2,$3,$4)', [ent, crypto.randomUUID(), gestes, 'Recette fictive'])
}
const calculer = s => PayrollService.calculerDepuisSourcePaie(employee, s, debut, fin,
  { countryCode: s.countryCode, seuils: s.seuilsPointage })

describe('Planning SQL → chargement réel de paie → résultat, transport fictif', () => {
  it('relit deux cases écrites avec la RPC de Planning et leurs corrections, sans stockage navigateur', async () => {
    await ecrire([ligne(debut), ligne(fin, { debut: '10:00', fin: '18:00' })])
    tables.attendances = [badge('i', 'in', `${debut}T09:10:00Z`), badge('o', 'out', `${debut}T17:10:00Z`)]
    const a = await charger(), avant = calculer(a)
    expect(avant.totalWorkedMinutes).toBe(480); expect(avant.retardsMinutes).toBe(10)
    expect(avant.planningParJour[fin].plan.start_time).toBe('10:00')
    await PayrollService.verifierPlanningPaieSource(a, debut, fin)
    await ecrire([ligne(debut, { debut: '08:00', fin: '16:00', revision: '1' })])
    await expect(PayrollService.verifierPlanningPaieSource(a, debut, fin)).rejects.toThrow(/changé/)
    const b = await charger(), apres = calculer(b)
    expect(apres.retardsMinutes).toBe(70)
    expect(apres.planningParJour[debut].provenance.revision).toBe('2')
    expect(avant.retardsMinutes).toBe(10)
  })
  it('invalide aussi un aperçu si les badges ou les cases générales ont changé', async () => {
    const a = await charger()
    tables.attendances = [badge('i', 'in', `${debut}T08:00:00Z`)]
    await expect(PayrollService.verifierPlanningPaieSource(a, debut, fin)).rejects.toThrow(/changé/)
    tables.attendances = []
    const b = await charger()
    await ecrire([ligne(debut, { debut: '08:00', fin: '16:00', revision: '1' })], null)
    await expect(PayrollService.verifierPlanningPaieSource(b, debut, fin)).rejects.toThrow(/changé/)
  })
  it('lit la sortie de la dernière nuit et la pause du lendemain en dehors de la période civile', async () => {
    await ecrire([ligne(fin, { debut: '22:00', fin: '06:00', pause: true, pauseDebut: '01:00', pauseFin: '02:00' })])
    tables.attendances = [badge('i', 'in', `${fin}T22:00:00Z`), badge('o', 'out', '2027-01-06T06:00:00Z')]
    tables.pauses = [{ id: 'pause', enterprise_id: ent, employe_id: emp, jour: '2027-01-06', debut: '2027-01-06T01:00:00Z', fin: '2027-01-06T02:00:00Z', statut: 'reelle', source: 'pointee' }]
    const r = calculer(await charger())
    expect(r.totalWorkedMinutes).toBe(420)
    expect(r.planningParJour[fin].pauseSecondes).toBe(3600)
  })
  it('consomme le repos et le retour général persistés, pas une copie en mémoire', async () => {
    await ecrire([ligne(debut, { debut: '10:00', fin: '18:00', revision: '1' })], null)
    await ecrire([ligne(debut, { actif: false, debut: null, fin: null, repriseGeneral: true }), ligne(fin, { actif: false, debut: null, fin: null })])
    const r = calculer(await charger())
    expect(r.planningParJour[debut].plan.start_time).toBe('10:00')
    expect(r.planningParJour[fin].seuil).toEqual({ secondes: 0, jourTravaille: false })
  })
  it.each(['cases', 'pauses'])('arrête le chargement si %s est illisible', async nom => {
    panne = nom
    await expect(charger()).rejects.toThrow(/Données source de paie indisponibles/)
  })
  it.each(['pauses'])('refuse un compte incomplet pour %s', async nom => {
    compteTronque = nom
    await expect(charger()).rejects.toThrow(/Données source de paie indisponibles/)
  })
  it('refuse les seuils de secours au lieu de calculer sur une lecture échouée', async () => {
    SeuilsPointage.chargerSeuilsPointage.mockResolvedValue({ ...SeuilsPointage.SEUILS_PAR_DEFAUT, chargement: 'secours' })
    await expect(charger()).rejects.toThrow(/Données source de paie indisponibles/)
  })
  it('ne lit pas les cases privées lorsque Planning est désactivé', async () => {
    tables.enterprises.module_planning = false; panne = 'cases'
    const s = await charger()
    expect(s.planningPaie).toBeNull(); expect(s.planningActif).toBe(false); expect(s.contratLecturePaie).toBeNull()
  })
})
