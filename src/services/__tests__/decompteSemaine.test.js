import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {} }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({}) }) }))
import FeatureService from '../featureService'

// ═══════════════════════════════════════════════════════════════════════════
//  CE QUE LE CALCUL FAIT D'UNE SEMAINE DE 45 HEURES
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ LA MESURE QUI COMPTE, ET ELLE EST INCONFORTABLE.
//
//     La loi béninoise décompte à la SEMAINE : l'article 147 parle de « la
//     41e à la 48e heure », donc par semaine. Le calcul du produit découpe
//     jour par jour, contre le seuil du planning ou 8 h par défaut.
//
//     Une semaine de 45 h (5 jours × 9 h) ne produit alors AUCUNE heure
//     supplémentaire : chaque journée reste sous 8 h de dépassement — 9 h fait
//     1 h, donc 5 h au total, dans les faits. Mais dès que le planning porte
//     8 h, la marge se joue au jour, jamais à la semaine.

describe('Le décompte d’une semaine de 45 heures', () => {
  const jour = (heures, settings) => FeatureService.calculateOvertimeForEmployeeDay({
    totalWorkedSeconds: heures * 3600,
    employeeSchedule: null,
    enterpriseId: 'E',
    dateStr: '2026-10-05',
    allSchedules: [],
    overtimeSettings: settings,
  })

  it('⚠️ le calcul ne connaît PAS `calculation_mode` : il découpe au jour', () => {
    //  ⚠️ C'est le constat qui justifie la question posée au fondateur.
    //     `calculation_mode` est enregistré, contrôlé, affiché — et il
    //     n'entre nulle part dans `calculateOvertimeForEmployeeDay`.
    const src = FeatureService.calculateOvertimeForEmployeeDay.toString()
    expect(src).not.toContain('calculation_mode')
    expect(src).toContain('daily_threshold')
  })

  it('un réglage « weekly » ne change RIEN au calcul', () => {
    //  ⚠️ Si le mode était appliqué, ces deux appels donneraient des résultats
    //     différents. Ils donnent le même : c'est la preuve que le réglage est
    //     décoratif.
    const base = FeatureService.getDefaultOvertimeSettings()
    const a = jour(9, { ...base, calculation_mode: 'daily', daily_threshold: 8 })
    const b = jour(9, { ...base, calculation_mode: 'weekly', daily_threshold: 8 })
    expect(a.totalOvertimeSeconds).toBe(b.totalOvertimeSeconds)
  })

  it('la journée de 9 h produit 1 h supplémentaire, semaine ou non', () => {
    const base = FeatureService.getDefaultOvertimeSettings()
    const r = jour(9, { ...base, daily_threshold: 8, daily_threshold_major: 10 })
    expect(r.totalOvertimeSeconds).toBe(3600)
  })

  it('⚠️ la somme des jours ne vaut pas la semaine légale', () => {
    //  5 × 9 h = 45 h. La loi en voit 5 h (41e à 45e). Le calcul par jour en
    //  voit 5 h aussi — mais par coïncidence : si le planning dit 8 h, il en
    //  voit 5 ; s'il dit 7 h 48, il en voit 6. Le total est un accident, pas
    //  une règle.
    const base = FeatureService.getDefaultOvertimeSettings()
    const s = { ...base, daily_threshold: 8 }
    const total = [1, 2, 3, 4, 5].reduce((n, d) => n + FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: 9 * 3600,
      employeeSchedule: null,
      enterpriseId: 'E',
      dateStr: `2026-10-0${d}`,
      allSchedules: [],
      overtimeSettings: s,
    }).totalOvertimeSeconds, 0)
    expect(total / 3600).toBe(5)
  })
})
