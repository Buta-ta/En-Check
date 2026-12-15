import { describe, expect, it, vi } from 'vitest'
import { preparerAlerteHeuresPaie } from '../../lib/preparerAlerteHeuresPaie'
import { optionsHeuresComplementaires } from '../tauxHeuresComplementairesService'

const CONFIG = { enterprise_id: 'ENT', country_code: 'BJ', currency: 'XOF', hourly_divisor: 173.33, working_days_divisor: 22, include_overtime_in_payroll: true }
const requete = () => {
  const q = { select: () => q, eq: () => q, in: () => q, gte: () => q, lte: () => q, order: () => q,
    maybeSingle: async () => ({ data: CONFIG, error: null }), single: async () => ({ data: CONFIG, error: null }),
    range: async () => ({ data: [CONFIG], error: null }) }
  return q
}
vi.mock('../../lib/db', () => ({ db: () => ({ from: requete, rpc: async () => ({ data: null, error: null }) }) }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: requete, rpc: async () => ({ data: null, error: null }) } }))
const { default: PayrollService } = await import('../payrollService')

const entrepriseId = 'ENT'
const employe = { id: 'E1', enterprise_id: entrepriseId }
const profil = { employee_id: 'E1', enterprise_id: entrepriseId, salary_type: 'monthly', base_salary: 173330, contract_hours_per_month: 86.67 }
const base = { entrepriseId, employe, profil, settings: CONFIG, seuils: { appariementHeures: 20 }, countryCode: 'BJ', historique: [], taux: null, debut: '2026-03-01', fin: '2026-03-31', feries: [] }
const make = (j, h, type, extras = {}) => ({ id: `${j}-${h}-${type}`, is_auto_closed: false, anomalie: null, estimation_validee_le: null, estimation_remplacee_le: null, enterprise_id: 'ENT', employee_id: 'E1', check_type: type, check_time: `2026-03-${j}T${h}:00:00Z`, ...extras })
const semaine = ['02','03','04','05','06'].flatMap((j) => [make(j, '07', 'in'), make(j, '13', 'out')])

async function comparer(pointages, feries = [], modifications = {}) {
  const args = { ...base, pointages, feries, ...modifications }
  const dates = new Set(feries.map((f) => f.date))
  const donnees = PayrollService.getEmployeeEnCheckData(employe, pointages, [], {}, [], dates, new Map(feries.map((f) => [f.date, f])), args.debut, args.fin,
    optionsHeuresComplementaires({ heuresParMois: profil.contract_hours_per_month, taux: args.taux, historique: args.historique, countryCode: args.countryCode, seuils: args.seuils }))
  const bulletin = await PayrollService.buildPayrollSlip({ employee: employe, profile: profil, settings: CONFIG, enCheckData: donnees, periodStart: args.debut, periodEnd: args.fin })
  const result = preparerAlerteHeuresPaie(args)
  expect(result.ok).toBe(true)
  expect(result.heuresEnAttente).toBe(bulletin.heures_complementaires?.heures_en_attente ?? 0)
  return result
}

describe('préparation des sources partagée avec la paie', () => {
  it('reconstruit les heures en attente depuis les pointages', async () => {
    expect((await comparer(semaine)).heuresEnAttente).toBe(10)
  })
  it('respecte les fériés, dimanches et sorties non validées comme le moteur', async () => {
    const pointages = [...semaine, make('08', '07', 'in'), make('08', '13', 'out'), make('09', '07', 'in'), make('09', '13', 'out', { is_auto_closed: true })]
    await comparer(pointages, [{ date: '2026-03-04' }])
  })
  it('applique le seuil de garde fourni pour une sortie le lendemain', async () => {
    const pointages = [make('02', '08', 'in'), make('03', '01', 'out')]
    await comparer(pointages)
    await comparer(pointages, [], { seuils: { appariementHeures: 16 } })
  })
  it('refuse sources incomplètes, périmètres étrangers et dates malformées', () => {
    for (const modif of [
      { pointages: null }, { feries: null }, { historique: null }, { seuils: null }, { countryCode: null },
      { employe: { ...employe, enterprise_id: 'autre' } }, { profil: { ...profil, employee_id: 'autre' } },
      { pointages: [make('02', '07', 'in', { enterprise_id: 'autre' })] },
      { pointages: [{ ...semaine[0], is_auto_closed: undefined }] },
      { pointages: [{ ...semaine[0], check_time: '2026-03-02T07:00:00' }] },
      { pointages: [semaine[0], semaine[0]] }, { pointages: [make('32', '07', 'in')] },
      { pointages: [make('02', '07', 'in', { check_time: '2026-04-01T07:00:00Z' })] },
      { feries: [{ date: '2026-02-30' }] }, { fin: '2026-02-30' },
    ]) expect(preparerAlerteHeuresPaie({ ...base, pointages: semaine, ...modif })).toMatchObject({ ok: false, heuresEnAttente: null })
  })
})
