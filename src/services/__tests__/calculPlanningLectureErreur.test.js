import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { __internal } from '../hoursCalculator'

function client(affectations, grilles) {
  const tables = { employee_schedules: affectations, work_schedules: grilles }
  const from = vi.fn(nom => {
    const chaine = {
      select: () => chaine, eq: () => chaine, or: () => chaine,
      maybeSingle: vi.fn(() => { throw new Error('repli interdit') }),
      then: (ok, ko) => Promise.resolve(tables[nom]).then(ok, ko),
    }
    return chaine
  })
  return { from }
}
const lire = supabase => __internal.loadPlanningsDeLaPeriode({ supabase, employeeId: 'e', enterpriseId: 'ent', startDate: '2026-01-01', endDate: '2026-12-31' })

describe('lecture du planning pour le calcul des heures', () => {
  it.each(['affectations', 'grilles'])('refuse une erreur de %s sans recharger les lignes actuelles', async champ => {
    const erreur = { data: null, error: { message: 'détail privé' } }
    const ok = { data: [], error: null }
    const supabase = client(champ === 'affectations' ? erreur : ok, champ === 'grilles' ? erreur : ok)
    await expect(lire(supabase)).rejects.toThrow(/^Planning indisponible pour le calcul$/)
    expect(supabase.from).toHaveBeenCalledTimes(2)
  })
  it('masque également une erreur réseau rejetée', async () => {
    const supabase = client(Promise.reject(new Error('détail privé')), { data: [], error: null })
    await expect(lire(supabase)).rejects.toThrow(/^Planning indisponible pour le calcul$/)
    expect(supabase.from).toHaveBeenCalledTimes(2)
  })
  it('distingue une lecture vide réussie d’une erreur', async () => {
    const supabase = client({ data: [], error: null }, { data: [], error: null })
    const resultat = await lire(supabase)
    expect(resultat).toEqual({ plansParJour: {}, employeeScheduleRow: null, defaultScheduleRow: null })
  })
})

describe('clôture virtuelle avec planning daté', () => {
  const jour = '2020-01-06' // lundi
  const planCourant = { start_time: '08:00', end_time: '19:00', work_days: [1] }
  const resumer = plansParJour => __internal.buildDaySummariesStrict({
    attendances: [{ id: 'in', check_type: 'in', check_time: `${jour}T08:00:00Z` }],
    enterpriseCfg: { timezone: 'UTC', autoCloseEnabled: false },
    debutAnnee: '2020-01-01', finAnnee: '2020-12-31', debutMois: '2020-01-01', finMois: '2020-01-31',
    plan: planCourant, planPerso: planCourant, planDefaut: planCourant, plansParJour,
  })[jour]
  it('ne réutilise pas le planning actuel lorsque le jour daté est absent', () => {
    expect(resumer({}).lastOutISO).toBe(`${jour}T16:00:00.000Z`)
  })
  it('ne réutilise pas le planning actuel un jour explicitement au repos', () => {
    expect(resumer({ [jour]: { ...planCourant, work_days: [] } }).lastOutISO).toBe(`${jour}T16:00:00.000Z`)
  })
  it('emploie la grille datée pour un jour travaillé', () => {
    expect(resumer({ [jour]: { ...planCourant, end_time: '17:00' } }).lastOutISO).toBe(`${jour}T17:00:00.000Z`)
  })
  it('conserve le comportement historique pour un appel sans série datée', () => {
    expect(resumer(null).lastOutISO).toBe(`${jour}T19:00:00.000Z`)
  })
})
