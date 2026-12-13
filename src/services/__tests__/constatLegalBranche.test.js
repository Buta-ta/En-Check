import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {} }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({}) }) }))
import { construireSemaine } from '../hoursCalculator'
import { reglesPays } from '../../lib/conformiteTempsTravail'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 175 — LE CONSTAT LÉGAL ARRIVE-T-IL VRAIMENT À L'ÉCRAN ?
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ Un module correct que personne n'appelle est exactement le défaut que
//     ce dépôt a déjà payé une fois : `calculateOvertimeForEmployeeWeek`
//     vivait avec 12 tests et ZÉRO appelant. Le calcul était juste, la
//     semaine était muette.
//
//     Ces tests vérifient le BRANCHEMENT, pas la règle. La règle est testée
//     dans `src/lib/__tests__/decompteHebdomadaire.test.js`.

const REGLES_BJ = reglesPays('BJ', 'heures_supplementaires')
const SETTINGS = { calculation_mode: 'weekly', daily_threshold: 8, weekly_threshold: 40 }

const jours = (heures, debut = '2026-10-05') =>
  heures.map((h, i) => {
    const d = new Date(`${debut}T12:00:00`)
    d.setDate(d.getDate() + i)
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return { dateStr, totalSeconds: h * 3600, totalWorkedSeconds: h * 3600 }
  })

describe('le constat légal sort du moteur', () => {
  it('⚠️ 6 × 7 h 30 : la sortie PORTE les 5 h que le jour ne voyait pas', () => {
    const s = construireSemaine({
      jours: jours([7.5, 7.5, 7.5, 7.5, 7.5, 7.5]),
      overtimeSettings: SETTINGS,
      planningActif: true,
      reglesPaysHS: REGLES_BJ,
    })
    expect(s.constat_legal).not.toBeNull()
    expect(s.constat_legal.totalHeuresSupp).toBe(5)
    expect(s.constat_legal.article).toContain('147')
    expect(s.constat_legal.tauxPalier1).toBe(12)
    expect(s.constat_legal.tauxPalier2).toBe(35)
  })

  it('⚠️ 5 × 10 h : 8 h à 12 % + 2 h à 35 %, tranches conservées', () => {
    const s = construireSemaine({
      jours: jours([10, 10, 10, 10, 10]),
      overtimeSettings: SETTINGS,
      planningActif: true,
      reglesPaysHS: REGLES_BJ,
    })
    expect(s.constat_legal.totalPalier1).toBe(8)
    expect(s.constat_legal.totalPalier2).toBe(2)
    const t = s.constat_legal.semaines[0].tauxParTranche
    expect(t).toHaveLength(2)
    expect(t[1].taux).toBe(35)
  })

  it('sans module paie, le constat est null — pas « 0 h »', () => {
    //  ⚠️ « 0 h » voudrait dire « rien à payer ». « null » dit « non évalué ».
    const s = construireSemaine({
      jours: jours([7.5, 7.5, 7.5, 7.5, 7.5, 7.5]),
      overtimeSettings: SETTINGS,
      planningActif: false,
      reglesPaysHS: REGLES_BJ,
    })
    expect(s.constat_legal).toBeNull()
  })

  it('⚠️ sans barème pays, la sortie DIT que c’est un repli', () => {
    //  Un 25 / 50 présenté sans mention serait un faux taux légal béninois.
    const s = construireSemaine({
      jours: jours([9, 9, 9, 9, 9]),
      overtimeSettings: SETTINGS,
      planningActif: true,
      reglesPaysHS: [],
    })
    expect(s.constat_legal.source).toBe('defaut_produit')
    expect(s.constat_legal.article).toBeNull()
  })

  it('le contrat d’affichage existant ne bouge pas', () => {
    const s = construireSemaine({
      jours: jours([9, 9, 9, 9, 9]),
      overtimeSettings: SETTINGS,
      planningActif: true,
      reglesPaysHS: REGLES_BJ,
    })
    expect(typeof s.total).toBe('string')
    expect(s.days).toHaveLength(5)
    expect(typeof s.days[0].hours).toBe('string')
    expect(s.supplementaires).not.toBeNull()
  })
})
