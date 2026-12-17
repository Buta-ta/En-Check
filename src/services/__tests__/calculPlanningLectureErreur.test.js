import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { __internal } from '../hoursCalculator'
import { resetActiveTimezone, setActiveTimezone } from '../../utils/timezoneUtils'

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

describe('appariement des entrées en heure locale de l’entreprise', () => {
  it('documente le désaccord sur une première entrée isolée avant la bascule', () => {
    setActiveTimezone('UTC')
    try {
      const atts = [{ id: 'in1', check_type: 'in', check_time: '2020-01-07T03:00:00Z' }]
      const pointages = __internal.resoudrePointagesJournee(atts, '2020-01-07', { referenceNow: '2020-01-07T03:30:00Z' })
      const resume = __internal.buildDaySummariesStrict({
        attendances: atts, enterpriseCfg: { timezone: 'UTC', autoCloseEnabled: false }, basculeMinutes: 240,
        debutAnnee: '2020-01-01', finAnnee: '2020-12-31', debutMois: '2020-01-01', finMois: '2020-01-31',
      })
      expect(pointages.firstIn.id).toBe('in1')
      expect(resume['2020-01-06'].firstInISO).toBe('2020-01-07T03:00:00Z')
    } finally { resetActiveTimezone() }
  })
  it('documente le désaccord existant entre Pointages et le calcul pour une reprise après la bascule', () => {
    setActiveTimezone('UTC')
    try {
      const atts = [
        { id: 'in1', check_type: 'in', check_time: '2020-01-06T22:00:00Z' },
        { id: 'out1', check_type: 'out', check_time: '2020-01-07T05:00:00Z' },
        { id: 'in2', check_type: 'in', check_time: '2020-01-07T05:30:00Z' },
      ]
      const pointages = __internal.resoudrePointagesJournee(atts, '2020-01-06', { referenceNow: '2020-01-07T05:40:00Z' })
      const resume = __internal.buildDaySummariesStrict({
        attendances: atts, enterpriseCfg: { timezone: 'UTC', autoCloseEnabled: false }, basculeMinutes: 240,
        debutAnnee: '2020-01-01', finAnnee: '2020-12-31', debutMois: '2020-01-01', finMois: '2020-01-31',
      })
      // Pointages rattache une reprise avant 06 h à la veille ; le calcul
      // considère l'entrée après 04 h comme une nouvelle journée.
      expect(pointages.attendances.map(a => a.id)).toContain('in2')
      expect(resume['2020-01-07'].firstInISO).toBe('2020-01-07T05:30:00Z')
    } finally { resetActiveTimezone() }
  })
  it('ne confond pas 06 h 30 locale avec 05 h 30 UTC quand la session active est en UTC', () => {
    setActiveTimezone('UTC')
    try {
      const resume = __internal.buildDaySummariesStrict({
        attendances: [
          { id: 'in1', check_type: 'in', check_time: '2020-01-06T21:00:00Z' },
          { id: 'in2', check_type: 'in', check_time: '2020-01-07T05:30:00Z' },
        ],
        enterpriseCfg: { timezone: 'Africa/Porto-Novo', autoCloseEnabled: false },
        basculeMinutes: 0,
        debutAnnee: '2020-01-01', finAnnee: '2020-12-31', debutMois: '2020-01-01', finMois: '2020-01-31',
      })
      expect(resume['2020-01-06'].openSessionsCount).toBe(1)
      expect(resume['2020-01-07'].openSessionsCount).toBe(1)
      expect(resume['2020-01-07'].firstInISO).toBe('2020-01-07T05:30:00Z')
    } finally { resetActiveTimezone() }
  })
})
