import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import FeatureService from '../featureService'
import { calculerHeuresSupJourTransition } from '../../../supabase/preparations/horaires/heuresSupJourTransition'

const date = '2027-01-05' // mardi
const revision = { type: 'semaine', id: '42' }
const args = () => ({
  date, totalWorkedSeconds: 9 * 3600, countryCode: 'BJ', holiday: null,
  overtimeSettings: { rate_normal: 25, rate_major: 50, rate_sunday: 100, rate_holiday: 100, overtime_major_after_hours: 2, include_weekends: true },
  lecture: {
    systeme: 'versionne',
    horaire: { etat: 'connu', source: 'general', revision, plan: { work_days: [2], start_time: '22:00', end_time: '06:00', has_break: true, break_start: '23:30', break_end: '00:30' } },
    parametres: { etat: 'connu', source: 'general', revision },
  },
})

describe('prototype journalier des heures supplémentaires versionnées', () => {
  it('calcule le seuil de nuit et sa pause sur la journée de l’entrée', () => {
    const a = args(), r = calculerHeuresSupJourTransition(a)
    expect(r).toMatchObject({ etat: 'calcule_experimental', usage: 'simulation_hors_paie', revisions: 'presentes_non_comparees', resultat: { contractualSeconds: 7 * 3600, totalOvertimeSeconds: 2 * 3600, thresholdSource: 'planning_versionne' } })
    expect(r.revisionHoraire).toEqual(revision)
  })
  it('applique les jours fériés du moteur sans changer sa majoration', () => {
    const a = args(); a.holiday = { is_worked: false, overtime_rate: 100 }
    expect(calculerHeuresSupJourTransition(a).resultat).toMatchObject({ totalOvertimeSeconds: 9 * 3600, thresholdSource: 'holiday', rateApplied: 100 })
  })
  it('traite explicitement le repos sans substituer le seuil entreprise', () => {
    const a = args(); a.lecture.horaire = { etat: 'repos', source: 'general', revision }
    const r = calculerHeuresSupJourTransition(a).resultat
    expect(r).toMatchObject({ contractualSeconds: 0, totalOvertimeSeconds: 9 * 3600, thresholdSource: 'planning_versionne' })
  })
  it('refuse une date, une révision, une pause ou un férié non vérifiables', () => {
    for (const changer of [
      a => { a.date = '2027-02-30' },
      a => { a.lecture.horaire.revision = null },
      a => { a.lecture.parametres.revision = null },
      a => { a.lecture.horaire.plan.break_end = '10:00' },
      a => { a.holiday = undefined },
      a => { a.holiday = { is_worked: false } },
      a => { delete a.overtimeSettings.rate_major },
      a => { a.overtimeSettings.rate_normal = 0 },
      a => { a.overtimeSettings.rate_normal = true },
      a => { a.countryCode = 'inconnu' },
      a => { a.totalWorkedSeconds = -1 },
      a => { a.lecture.systeme = 'ancien' },
    ]) { const a = args(); changer(a); expect(() => calculerHeuresSupJourTransition(a)).toThrow() }
  })
  it('rejoint le calcul journalier historique pour un horaire de jour connu', () => {
    const a = args()
    a.lecture.horaire.plan = { work_days: [2], start_time: '08:00', end_time: '17:00', has_break: true, break_start: '12:00', break_end: '13:00' }
    const historique = FeatureService.calculateOvertimeForEmployeeDay({ totalWorkedSeconds: a.totalWorkedSeconds, enterpriseId: 'ent', dateStr: date, allSchedules: [a.lecture.horaire.plan], overtimeSettings: a.overtimeSettings, countryCode: a.countryCode, holiday: a.holiday })
    const nouveau = calculerHeuresSupJourTransition(a).resultat
    expect(nouveau.contractualSeconds).toBe(8 * 3600)
    for (const cle of ['overtimeSeconds', 'overtimeMajorSeconds', 'totalOvertimeSeconds', 'rateApplied', 'rateMajorApplied']) expect(nouveau[cle]).toBe(historique[cle])
  })
  it('conserve des révisions de planning et de paramètres distinctes sans prétendre les avoir comparées', () => {
    const a = args(); a.lecture.horaire.source = 'exception'; a.lecture.horaire.revision = { type: 'exception', id: '97' }
    const r = calculerHeuresSupJourTransition(a)
    expect(r.revisionHoraire).toEqual({ type: 'exception', id: '97' })
    expect(r.revisionParametres).toEqual({ type: 'semaine', id: '42' })
    expect(r.revisions).toBe('presentes_non_comparees')
  })
  it('rejette un seuil versionné incorrect sans toucher au calcul historique', () => {
    const base = { totalWorkedSeconds: 9 * 3600, enterpriseId: 'ent', dateStr: date, overtimeSettings: {}, holiday: null }
    const avant = FeatureService.calculateOvertimeForEmployeeDay(base)
    expect(() => FeatureService.calculateOvertimeForEmployeeDay({ ...base, seuilVersionne: { secondes: 0, jourTravaille: true } })).toThrow('Seuil versionné indisponible')
    expect(FeatureService.calculateOvertimeForEmployeeDay({ ...base })).toEqual(avant)
  })
})
