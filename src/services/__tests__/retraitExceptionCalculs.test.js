import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  appliquerExceptionHoraireAuPlanning,
} from '../exceptionsHoraireDatees'
import { horairePointagesExceptionDatee } from '../../components/planning/preparation/horairePointagesExceptionDatee'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../lib/db', () => ({ db: {} }))

let FeatureService
let resolvePlanForExpected

beforeEach(async () => {
  FeatureService = (await import('../featureService')).default
  const { __internal } = await import('../hoursCalculator')
  resolvePlanForExpected = __internal.resolvePlanForExpected
})

const DATE = '2026-12-15' // mardi ouvré
const AFFECTATION = {
  is_active: true,
  use_custom_hours: false,
  schedule_id: 'recurrent',
  work_schedules: {
    start_time: '08:00:00',
    end_time: '17:00:00',
    work_days: [1, 2, 3, 4, 5],
  },
}
const RETRAIT = { statut: 'present', source: 'exception', etat: 'retire' }
const REGLAGES = {
  daily_threshold: 8,
  rate_normal: 12,
  rate_major: 35,
  overtime_major_after_hours: 2,
  include_weekends: true,
}

describe('consommateurs réels du retrait daté', () => {
  it('rend zéro heure contractuelle dans le calcul des heures supplémentaires', () => {
    const planningDate = appliquerExceptionHoraireAuPlanning(AFFECTATION, RETRAIT, DATE)
    const contrat = FeatureService.calculateEmployeeScheduleContractualSeconds(planningDate, DATE)
    const resultat = FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: 5 * 3600,
      employeeSchedule: planningDate,
      enterpriseId: 'ent-1',
      dateStr: DATE,
      allSchedules: [],
      overtimeSettings: REGLAGES,
    })

    expect(contrat).toMatchObject({ contractualSeconds: 0, isWorkDay: false })
    expect(resultat).toMatchObject({
      contractualSeconds: 0,
      thresholdSource: 'employee_non_work_day',
      totalOvertimeSeconds: 5 * 3600,
    })
    expect(resultat.appliedSchedule.custom_work_days).toEqual([])
  })

  it('ne fournit aucun plan d’auto-clôture récurrent pour Pointages', () => {
    const planningDate = appliquerExceptionHoraireAuPlanning(AFFECTATION, RETRAIT, DATE)
    const affichage = horairePointagesExceptionDatee(RETRAIT)

    expect(affichage).toMatchObject({
      mode: 'none',
      label: 'Créneau retiré pour cette date',
      startTime: null,
      endTime: null,
    })
    expect(resolvePlanForExpected(planningDate, {
      start_time: '08:00:00', end_time: '17:00:00', work_days: [1, 2, 3, 4, 5],
    })).toBeNull()
  })
})
