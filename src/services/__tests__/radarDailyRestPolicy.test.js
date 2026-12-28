import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { calculerReposQuotidien, signalConfigEnabled } from '../../../supabase/functions/radar-daily-rest/policy.js'

const dailyRestWorker = readFileSync(new URL('../../../supabase/functions/radar-daily-rest/index.ts', import.meta.url), 'utf8')

const badge = (id, check_type, check_time, extra = {}) => ({ id, check_type, check_time, ...extra })

describe('producteur Radar de repos quotidien — règles de preuve', () => {
  it('désactive uniquement le producteur explicitement configuré sur off', () => {
    expect(signalConfigEnabled(null)).toBe(true)
    expect(signalConfigEnabled({ enabled: true })).toBe(true)
    expect(signalConfigEnabled({ enabled: false })).toBe(false)
  })

  it('traite les rappels retraite et contrat même quand le repos quotidien est désactivé', () => {
    const retirement = dailyRestWorker.indexOf("db.rpc('radar_retraite_rappel_enregistrer'")
    const contract = dailyRestWorker.indexOf("db.rpc('radar_contrat_echeance_enregistrer'")
    const dailyGuard = dailyRestWorker.indexOf('if (!dailyRestEnabled) continue')
    const dailyMeasure = dailyRestWorker.indexOf('calculerReposQuotidien(employeeBadges, minimum)')
    expect(retirement).toBeGreaterThan(-1)
    expect(contract).toBeGreaterThan(-1)
    expect(dailyGuard).toBeGreaterThan(retirement)
    expect(dailyGuard).toBeGreaterThan(contract)
    expect(dailyMeasure).toBeGreaterThan(dailyGuard)
  })

  it('mesure la durée réelle entre une sortie et la reprise', () => {
    const result = calculerReposQuotidien([
      badge('1', 'in', '2026-11-06T07:00:00Z'),
      badge('2', 'out', '2026-11-06T16:00:00Z'),
      badge('3', 'in', '2026-11-07T02:00:00Z'),
    ], 11)
    expect(result).toMatchObject({ status: 'violation', gap: { hours: 10, minimum: 11 } })
  })

  it('n’émet pas de violation quand la preuve est incomplète ou le seuil absent', () => {
    expect(calculerReposQuotidien([], 11)).toMatchObject({ status: 'unavailable', reason: 'insufficient_complete_attendance_evidence' })
    expect(calculerReposQuotidien([
      badge('1', 'in', '2026-11-06T07:00:00Z'),
      badge('2', 'out', '2026-11-06T16:00:00Z'),
      badge('3', 'in', '2026-11-07T02:00:00Z'),
    ], null)).toMatchObject({ status: 'unavailable', reason: 'minimum_not_configured' })
  })

  it('exclut les sorties estimées et remplacées de la preuve de repos', () => {
    const result = calculerReposQuotidien([
      badge('1', 'in', '2026-11-06T07:00:00Z'),
      badge('2', 'out', '2026-11-06T16:00:00Z', { is_auto_closed: true }),
      badge('3', 'in', '2026-11-07T02:00:00Z'),
    ], 11)
    expect(result.status).toBe('unavailable')
  })

  it('retient le statut conforme sans inventer de minimum légal', () => {
    expect(calculerReposQuotidien([
      badge('1', 'out', '2026-11-06T08:00:00Z'),
      badge('2', 'in', '2026-11-07T08:00:00Z'),
    ], 11)).toMatchObject({ status: 'compliant', gap: { hours: 24, minimum: 11 } })
  })
})
