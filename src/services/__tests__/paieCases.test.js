import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import PayrollService from '../payrollService'
import FeatureService from '../featureService'
import TaxationService from '../taxationService'
import { construirePlanningsParJour } from '../hoursCalculator'
import { calculerJourneesPaieCases } from '../calculPaieCases'
import { casesSalariePaie } from '../casesPaie'
import { fenetreSourcePaieCases } from '../sourcePaieCases'
import { resetActiveTimezone, setActiveTimezone } from '../../utils/timezoneUtils'

const employee = { id: 'emp', enterprise_id: 'ent' }
const debut = '2027-01-04', fin = '2027-01-05'
const ligne = (jour, extra = {}) => ({ jour, actif: true, debut: '08:00', fin: '16:00', pause: false, pauseDebut: null, pauseFin: null, repriseGeneral: false, revision: '1', ...extra })
const general = { id: 'def', enterprise_id: 'ent', is_default: true, is_active: true, start_time: '07:00', end_time: '15:00', has_break: false, work_days: [1, 2, 3, 4, 5, 6, 7], late_tolerance_minutes: 0 }
const affectation = { id: 'a', employee_id: 'emp', enterprise_id: 'ent', is_active: true, use_custom_hours: true, custom_start_time: '06:00', custom_end_time: '14:00', custom_work_days: [1, 2, 3, 4, 5], custom_has_break: false }
const badge = (id, type, instant) => ({ id, employee_id: 'emp', enterprise_id: 'ent', check_type: type, check_time: instant })
function source(personnelles = {}, generales = {}, fuseau = 'UTC') {
  return { lecture: { enterpriseId: 'ent', employeeIds: ['emp'], debut: '2027-01-02', fin: '2027-01-06', fuseau, personnelles: { emp: personnelles }, generales }, affectations: [], pauses: { emp: [] } }
}
function calcul(planningPaie, attendances = [], a = debut, b = fin) {
  return PayrollService.getEmployeeEnCheckData(employee, attendances, [], { daily_threshold: 8, rate_normal: 25, rate_major: 50, include_weekends: true }, [general], new Set(), new Map(), a, b,
    { countryCode: 'BJ', casesPartageesInterne: true, planningPaie })
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2028-01-01T00:00:00Z')) })
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); resetActiveTimezone() })

describe('paie : cases datées réellement consommées', () => {
  it('utilise deux horaires distincts, le seuil et le retard datés sans changer le barème légal', () => {
    const p = source({ [debut]: ligne(debut, { debut: '09:00', fin: '15:00' }), [fin]: ligne(fin, { debut: '10:00', fin: '18:00' }) })
    const spy = vi.spyOn(FeatureService, 'calculateOvertimeForEmployeeDay')
    const r = calcul(p, [badge('i', 'in', `${debut}T09:20:00Z`), badge('o', 'out', `${debut}T16:20:00Z`), badge('i2', 'in', `${fin}T10:00:00Z`), badge('o2', 'out', `${fin}T18:00:00Z`)])
    expect(r.totalWorkedMinutes).toBe(900)
    expect(r.retardsCount).toBe(1); expect(r.retardsMinutes).toBe(20)
    expect(spy.mock.calls.map(([x]) => x.seuilVersionne)).toEqual([{ secondes: 21600, jourTravaille: true }, { secondes: 28800, jourTravaille: true }])
    expect(r.planningParJour[debut].provenance).toMatchObject({ source: 'personnelle', revision: '1' })
    expect(r.recetteCases).toBe(true)
  })
  it('préserve la priorité individuelle historique, puis le retour explicite au général daté', () => {
    const p = source({}, { [debut]: ligne(debut, { debut: '10:00', fin: '18:00' }) }); p.affectations = [affectation]
    expect(calcul(p).planningParJour[debut].plan.start_time).toBe('06:00')
    p.lecture.personnelles.emp[debut] = ligne(debut, { actif: false, debut: null, fin: null, repriseGeneral: true })
    expect(calcul(p).planningParJour[debut].plan.start_time).toBe('10:00')
    delete p.lecture.generales[debut]
    expect(calcul(p).planningParJour[debut].plan.start_time).toBe('07:00')
  })
  it('garde le repos personnel au lieu du général et ne lui attribue pas de retard', () => {
    const p = source({ [debut]: ligne(debut, { actif: false, debut: null, fin: null }) }, { [debut]: ligne(debut) })
    const r = calcul(p, [badge('i', 'in', `${debut}T09:00:00Z`), badge('o', 'out', `${debut}T10:00:00Z`)])
    expect(r.totalWorkedMinutes).toBe(60)
    expect(r.planningParJour[debut].seuil).toEqual({ secondes: 0, jourTravaille: false })
    expect(r.retardsCount).toBe(0)
  })
  it('déduit la pause réelle après minuit et ne recompte pas la nuit le lendemain', () => {
    const p = source({ [debut]: ligne(debut, { debut: '22:00', fin: '06:00', pause: true, pauseDebut: '01:00', pauseFin: '02:00' }) })
    p.pauses.emp = [{ id: 'p', statut: 'reelle', source: 'pointee', debut: `${fin}T01:00:00Z`, fin: `${fin}T02:00:00Z` }]
    const r = calcul(p, [badge('i', 'in', `${debut}T22:00:00Z`), badge('o', 'out', `${fin}T06:00:00Z`)])
    expect(r.totalWorkedMinutes).toBe(420)
    expect(r.planningParJour[debut]).toMatchObject({ secondes: 25200, pauseSecondes: 3600, seuil: { secondes: 25200 } })
    expect(r.planningParJour[fin].minutes).toBe(0)
  })
  it('transmet les heures nettes au montant du bulletin horaire, sans écrire de bulletin', async () => {
    const p = source({ [debut]: ligne(debut) })
    p.pauses.emp = [{ id: 'p', statut: 'reelle', source: 'pointee', debut: `${debut}T12:00:00Z`, fin: `${debut}T13:00:00Z` }]
    const enCheckData = calcul(p, [badge('i', 'in', `${debut}T08:00:00Z`), badge('o', 'out', `${debut}T16:00:00Z`)])
    const taxes = vi.spyOn(TaxationService, 'calculateDetailedPayslip').mockResolvedValue({ contributions: { employee: [], employer: [] }, tax: { totalTax: 0 }, impot_a_verifier: true })
    const bulletin = await PayrollService.buildPayrollSlip({ employee, enCheckData,
      profile: { salary_type: 'hourly', hourly_rate: 1000 }, settings: { ...PayrollService.getDefaultPayrollSettings(), currency: 'XOF' },
      periodStart: debut, periodEnd: fin, overtimeSettings: { rate_normal: 25, rate_major: 50 }, importedData: {} })
    expect(taxes.mock.calls[0][3]).toBe(7000)
    expect(bulletin).toMatchObject({ grossSalary: 7000, netSalary: 7000, recetteCases: true, impot_a_verifier: true })
    expect(bulletin.sources.encheck.totalWorkedMinutes).toBe(420)
  })
  it('attribue les fragments nocturnes au jour de départ, sans double comptage', () => {
    const p = source({ [debut]: ligne(debut, { debut: '22:00', fin: '06:00' }), [fin]: ligne(fin, { actif: false, debut: null, fin: null }) })
    const r = calcul(p, [badge('i', 'in', `${debut}T22:00:00Z`), badge('o', 'out', `${fin}T01:00:00Z`), badge('i2', 'in', `${fin}T02:00:00Z`), badge('o2', 'out', `${fin}T05:00:00Z`)])
    expect(r.totalWorkedMinutes).toBe(360)
    expect(r.planningParJour[debut].minutes).toBe(360); expect(r.planningParJour[fin].minutes).toBe(0)
  })
  it('utilise le jour et le fuseau entreprise, pas UTC ou celui du navigateur', () => {
    setActiveTimezone('UTC')
    const p = source({ [debut]: ligne(debut) }, {}, 'Asia/Tokyo')
    const r = calcul(p, [badge('i', 'in', '2027-01-03T23:00:00Z'), badge('o', 'out', '2027-01-04T07:00:00Z')])
    expect(r.totalWorkedMinutes).toBe(480)
    expect(r.planningParJour[debut].minutes).toBe(480)
    expect(r.retardsCount).toBe(0)
    expect(fenetreSourcePaieCases(debut, fin, 'Asia/Tokyo')).toEqual({ debut: '2027-01-02T15:00:00.000Z', finExclusive: '2027-01-06T15:00:00.000Z' })
  })
  it('compte les instants réels au changement d’heure, pas huit heures forfaitaires', () => {
    const a = '2027-03-27', b = '2027-03-28', p = source({ [a]: ligne(a, { debut: '22:00', fin: '06:00' }) }, {}, 'Europe/Paris')
    p.lecture.debut = '2027-03-25'; p.lecture.fin = '2027-03-29'
    const r = calcul(p, [badge('i', 'in', `${a}T21:00:00Z`), badge('o', 'out', `${b}T04:00:00Z`)], a, b)
    expect(r.totalWorkedMinutes).toBe(420)
    expect(r.planningParJour[a].seuil.secondes).toBe(28800)
  })
  it('une correction passée change le nouveau calcul, sans muter le précédent', () => {
    const p = source({ [debut]: ligne(debut) }), avant = calcul(p)
    p.lecture.personnelles.emp[debut] = ligne(debut, { debut: '10:00', fin: '18:00', revision: '2' })
    const apres = calcul(p)
    expect(avant.planningParJour[debut].plan.start_time).toBe('08:00')
    expect(apres.planningParJour[debut].provenance.revision).toBe('2')
    expect(apres.planningParJour[debut].plan.start_time).toBe('10:00')
  })
  it('refuse une lecture absente, une case invalide, une pause ouverte ou un pointage incomplet', () => {
    expect(() => calcul(null)).toThrow(/requise/)
    const mauvais = source({ [debut]: ligne(debut, { pause: true, pauseDebut: '20:00', pauseFin: '21:00' }) })
    expect(() => calcul(mauvais)).toThrow(/invalide/)
    expect(() => calcul(source(), [badge('i', 'in', `${debut}T08:00:00Z`)])).toThrow(/incomplets/)
    const p = source(); p.pauses.emp = [{ id: 'p', debut: `${debut}T12:00:00Z`, statut: 'reelle', source: 'pointee' }]
    expect(() => calcul(p, [badge('i', 'in', `${debut}T08:00:00Z`), badge('o', 'out', `${debut}T16:00:00Z`)])).toThrow(/Pause ouverte/)
  })
  it('refuse les périmètres incohérents et ne transforme pas une affectation illisible en général', () => {
    const p = source(); p.lecture.enterpriseId = 'autre'
    expect(() => calcul(p)).toThrow(/périmètre/)
    const a = source(); a.affectations = [{ ...affectation, custom_end_time: null }]
    expect(() => calcul(a)).toThrow(/illisible/)
    const b = source(); b.affectations = [{ ...affectation, enterprise_id: 'autre' }]
    expect(() => calcul(b)).toThrow(/périmètre/)
  })
  it('ne paie aucune estimation non validée et refuse de fabriquer les heures manquantes', () => {
    const out = { ...badge('o', 'out', `${debut}T16:00:00Z`), is_auto_closed: true }
    expect(() => calcul(source(), [badge('i', 'in', `${debut}T08:00:00Z`), out])).toThrow(/incomplets/)
    expect(calcul(source(), [badge('i', 'in', `${debut}T08:00:00Z`), { ...out, estimation_validee_le: '2027-01-10T12:00:00Z' }]).totalWorkedMinutes).toBe(480)
  })
  it('raccorde construirePlanningsParJour sans changer ses appels historiques', () => {
    const p = source({ [debut]: ligne(debut, { debut: '10:00', fin: '18:00' }) })
    const args = { affectations: [], grilles: [general], startDate: debut, endDate: fin }
    expect(construirePlanningsParJour(args)[debut].start_time).toBe('07:00')
    expect(construirePlanningsParJour({ ...args, casesPlanning: casesSalariePaie(p.lecture, 'emp', 'ent', debut, fin) })[debut].start_time).toBe('10:00')
  })
  it('refuse un travail sans créneau plutôt que reprendre un seuil de secours', () => {
    const p = source()
    expect(() => calculerJourneesPaieCases({ employee, attendances: [badge('i', 'in', `${debut}T08:00:00Z`), badge('o', 'out', `${debut}T16:00:00Z`)],
      affectations: [], schedules: [], lecture: p.lecture, pauses: [], debut, fin, seuils: null })).toThrow(/Aucun créneau/)
  })
})
