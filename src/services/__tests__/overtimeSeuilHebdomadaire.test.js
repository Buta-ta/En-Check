// src/services/__tests__/overtimeSeuilHebdomadaire.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧪 LES QUATRE FAILLES DU CALCUL D'HEURES SUPPLÉMENTAIRES
//
// Mesures faites sur la PRODUCTION avant d'écrire une ligne de code :
//
//   pointages analysés ......................  3 059
//   paires entrée/sortie ....................  1 503
//   semaines employé × entreprise ...........    273
//   semaines dépassant le seuil hebdo .......     99  (36 %)
//   heures au-delà du seuil hebdo ...........  416,9 h
//   heures déjà comptées au journalier ......  159,2 h
//   heures JAMAIS comptées ..................  355,5 h
//   employés concernés ......................  6 sur 12
//
// ─── FAILLE 1 : le seuil hebdomadaire ne sert à RIEN ──────────────────────
//   `weekly_threshold` est configuré (40 h et 48 h), affiché dans l'écran de
//   réglages, et JAMAIS lu par le calcul. Un employé à 60 h/semaine est payé
//   comme s'il n'avait rien dépassé.
//
// ─── FAILLE 2 : deux champs se contredisent, un seul agit ─────────────────
//   `daily_threshold_major` (10 h) et `overtime_major_after_hours` (2 h)
//   disent la même chose. Seul le second est lu. Modifier le premier ne
//   change RIEN — sans aucun avertissement.
//
// ─── FAILLE 3 : le week-end travaille gratuitement, en silence ────────────
//   Avec `include_weekends = false`, 10 h le samedi donnent 0 h d'heures sup.
//   Le code SAIT qu'il a exclu (`weekend_excluded`) mais renvoie 0 sans rien
//   dire. Le défaut en base est `false`.
//
// ─── FAILLE 4 : le taux « majoré » n'est pas majoré ───────────────────────
//   Entreprise réelle : rate_normal = 20 %, rate_major = 20 %. Les heures les
//   plus pénibles sont payées comme les autres. Ce n'est pas un bug de calcul
//   — c'est une incohérence de configuration qu'aucun écran ne signale.
//
// ⚠️ RÈGLE D'OR : la correction ne doit PAS compter deux fois la même heure.
//    Une heure déjà payée comme « dépassement journalier » ne doit pas être
//    repayée comme « dépassement hebdomadaire ».
//        ajout = max(0,  dépassement hebdo  −  heures sup. déjà comptées)
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {} }))
vi.mock('../../lib/db', () => ({ db: () => ({}) }))

const { default: FeatureService } = await import('../featureService.js')

const H = (heures) => Math.round(heures * 3600)
const heures = (secondes) => Math.round((secondes / 3600) * 100) / 100

//  Configuration réelle de l'entreprise ff74f1bd (lue en production).
const REGLAGES_REELS = {
  calculation_mode: 'daily',
  daily_threshold: 8,
  daily_threshold_major: 10,
  overtime_major_after_hours: 2,
  weekly_threshold: 40,
  weekly_threshold_major: 48,
  rate_normal: 20,
  rate_major: 20,
  rate_sunday: 100,
  rate_holiday: 100,
  include_weekends: true,
  auto_calculate: true,
  alerte_hebdo_activee: false,
}

/** Une semaine de 5 jours (lundi 26 → vendredi 30 octobre 2026). */
const SEMAINE = ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30']

const jours = (heuresParJour, dates = SEMAINE) =>
  dates.map((dateStr, i) => ({ dateStr, totalWorkedSeconds: H(heuresParJour[i]) }))

describe('calcul hebdomadaire', () => {
  it('expose une fonction de calcul à la semaine', () => {
    expect(typeof FeatureService.calculateOvertimeForEmployeeWeek).toBe('function')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// FAILLE 1 — le seuil hebdomadaire
// ═══════════════════════════════════════════════════════════════════════════
describe('FAILLE 1 — le seuil hebdomadaire est enfin appliqué', () => {
  it('ne compte rien pour une semaine sous le seuil', () => {
    const r = FeatureService.calculateOvertimeForEmployeeWeek({
      jours: jours([8, 8, 8, 8, 8]), // 40 h = seuil
      overtimeSettings: REGLAGES_REELS,
    })
    expect(heures(r.heuresSuppHebdo)).toBe(0)
  })

  it('compte le dépassement d’une semaine de 60 h (5 × 12 h)', () => {
    //  5 × 12 h = 60 h. Seuil 40 h → 20 h au-dessus du seuil.
    //  Déjà compté au journalier : 4 h/jour × 5 = 20 h.
    //  Donc RIEN de nouveau — le journalier a déjà tout payé.
    //  Si le calcul hebdo ajoutait 20 h, on paierait 40 h pour 20 h dues.
    const r = FeatureService.calculateOvertimeForEmployeeWeek({
      jours: jours([12, 12, 12, 12, 12]),
      overtimeSettings: REGLAGES_REELS,
    })
    expect(heures(r.heuresTravaillees)).toBe(60)
    expect(heures(r.heuresSuppJournalieres)).toBe(20)
    expect(heures(r.heuresSuppHebdo)).toBe(0) // anti-double-comptage
    expect(heures(r.heuresSuppTotales)).toBe(20)
  })

  it('compte le dépassement quand les journées restent courtes', () => {
    //  6 jours de 8 h = 48 h. Aucun dépassement journalier (8 h pile).
    //  Seuil 40 h → 8 h au-dessus, jamais comptées aujourd'hui.
    const sixJours = [...SEMAINE, '2026-10-31'] // + samedi
    const r = FeatureService.calculateOvertimeForEmployeeWeek({
      jours: sixJours.map((dateStr) => ({ dateStr, totalWorkedSeconds: H(8) })),
      overtimeSettings: REGLAGES_REELS,
    })
    expect(heures(r.heuresTravaillees)).toBe(48)
    expect(heures(r.heuresSuppJournalieres)).toBe(0)
    expect(heures(r.heuresSuppHebdo)).toBe(8)
    expect(heures(r.heuresSuppTotales)).toBe(8)
  })

  it('ne compte jamais la même heure deux fois (semaine 52 h, journées de 9 h)', () => {
    //  5 × 9 h = 45 h. Journalier : 1 h/jour × 4 (lun-jeu) ... non : 9 > 8 partout
    //  → 1 h × 5 = 5 h au journalier.
    //  Hebdo : 45 − 40 = 5 h. Total dû = 5 h, pas 10 h.
    const r = FeatureService.calculateOvertimeForEmployeeWeek({
      jours: jours([9, 9, 9, 9, 9]),
      overtimeSettings: { ...REGLAGES_REELS, weekly_threshold: 42 },
    })
    expect(heures(r.heuresTravaillees)).toBe(45)
    expect(heures(r.heuresSuppJournalieres)).toBe(5)
    expect(heures(r.heuresSuppHebdo)).toBe(0) // 45−42 = 3 h, déjà couvertes par les 5 h
    expect(heures(r.heuresSuppTotales)).toBe(5)
  })

  it('applique le complément quand le journalier ne couvre pas tout', () => {
    //  6 jours × 9 h = 54 h. Journalier : 1 h × 6 = 6 h.
    //  Hebdo (seuil 40) : 14 h. Complément = 14 − 6 = 8 h.
    const sixJours = [...SEMAINE, '2026-10-31']
    const r = FeatureService.calculateOvertimeForEmployeeWeek({
      jours: sixJours.map((dateStr) => ({ dateStr, totalWorkedSeconds: H(9) })),
      overtimeSettings: REGLAGES_REELS,
    })
    expect(heures(r.heuresTravaillees)).toBe(54)
    expect(heures(r.heuresSuppJournalieres)).toBe(6)
    expect(heures(r.heuresSuppHebdo)).toBe(8)
    expect(heures(r.heuresSuppTotales)).toBe(14)
  })

  it('respecte le seuil de CHAQUE entreprise (40 h contre 48 h)', () => {
    const sixJours = [...SEMAINE, '2026-10-31']
    const j = sixJours.map((dateStr) => ({ dateStr, totalWorkedSeconds: H(8) })) // 48 h
    const seuil40 = FeatureService.calculateOvertimeForEmployeeWeek({
      jours: j,
      overtimeSettings: { ...REGLAGES_REELS, weekly_threshold: 40 },
    })
    const seuil48 = FeatureService.calculateOvertimeForEmployeeWeek({
      jours: j,
      overtimeSettings: { ...REGLAGES_REELS, weekly_threshold: 48 },
    })
    expect(heures(seuil40.heuresSuppHebdo)).toBe(8)
    expect(heures(seuil48.heuresSuppHebdo)).toBe(0)
  })

  it('n’invente pas d’heures sur une semaine vide', () => {
    const r = FeatureService.calculateOvertimeForEmployeeWeek({
      jours: [],
      overtimeSettings: REGLAGES_REELS,
    })
    expect(r.heuresTravaillees).toBe(0)
    expect(r.heuresSuppTotales).toBe(0)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// FAILLE 2 — les deux champs qui se contredisent
// ═══════════════════════════════════════════════════════════════════════════
describe('FAILLE 2 — les seuils incohérents sont SIGNALÉS', () => {
  it('ne signale AUCUN écart de seuil sur les réglages réels', () => {
    //  Réglages réels : 8 + 2 = 10, et daily_threshold_major = 10 → cohérent.
    //  ⚠️ Ces réglages ont bien UN écart (le taux 20 % / 20 %, voir plus bas),
    //  mais AUCUN écart de seuil majoré.
    const ecarts = FeatureService.verifierCoherenceSeuils(REGLAGES_REELS)
    expect(ecarts.some((e) => e.code === 'seuil_majore_contradictoire')).toBe(false)
  })

  it('signale quand daily_threshold_major contredit overtime_major_after_hours', () => {
    //  L'employeur met le seuil majoré à 9 h : le code continuera d'appliquer
    //  10 h. On doit le DIRE, pas le taire.
    const ecarts = FeatureService.verifierCoherenceSeuils({
      ...REGLAGES_REELS,
      daily_threshold_major: 9,
    })
    const seuil = ecarts.find((e) => e.code === 'seuil_majore_contradictoire')
    expect(seuil).toBeTruthy()
    expect(seuil.message).toContain('10')
    expect(seuil.declare).toBe(9)
    expect(seuil.applique).toBe(10)
  })

  it('signale un taux majoré qui n’est pas supérieur au taux normal', () => {
    //  Configuration RÉELLE de l'entreprise ff74f1bd : 20 % / 20 %.
    const ecarts = FeatureService.verifierCoherenceSeuils(REGLAGES_REELS)
    expect(ecarts.some((e) => e.code === 'taux_majore_non_majore')).toBe(true)
  })

  it('ne signale rien sur une configuration saine', () => {
    const sain = { ...REGLAGES_REELS, daily_threshold_major: 10, rate_major: 50 }
    expect(FeatureService.verifierCoherenceSeuils(sain)).toEqual([])
  })

  it('signale l’absence totale de réglages (entreprise 69d9f838)', () => {
    const ecarts = FeatureService.verifierCoherenceSeuils(null)
    expect(ecarts.some((e) => e.code === 'aucun_reglage')).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// FAILLE 3 — le week-end exclu en silence
// ═══════════════════════════════════════════════════════════════════════════
describe('FAILLE 3 — le week-end exclu ne se tait plus', () => {
  const planning = {
    start_time: '08:00',
    end_time: '16:00',
    has_break: false,
    work_days: [1, 2, 3, 4, 5],
  }
  const samedi = new Date('2026-10-31T12:00:00')

  it('renvoie toujours 0 h quand le week-end est exclu', () => {
    const r = FeatureService.calculateOvertimeWithSchedule(
      H(10), planning, { ...REGLAGES_REELS, include_weekends: false }, samedi,
    )
    expect(r.totalOvertimeSeconds).toBe(0)
    expect(r.thresholdSource).toBe('weekend_excluded')
  })

  it('mais DIT que des heures ont été travaillées sans être comptées', () => {
    const r = FeatureService.calculateOvertimeWithSchedule(
      H(10), planning, { ...REGLAGES_REELS, include_weekends: false }, samedi,
    )
    expect(r.avertissement).toBeTruthy()
    expect(r.avertissement).toContain('week-end')
    expect(r.heures_non_comptees).toBe(H(10))
  })

  it('n’avertit pas quand le week-end est inclus', () => {
    const r = FeatureService.calculateOvertimeWithSchedule(
      H(10), planning, { ...REGLAGES_REELS, include_weekends: true }, samedi,
    )
    expect(r.avertissement).toBeFalsy()
    expect(r.totalOvertimeSeconds).toBe(H(10))
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// NON-RÉGRESSION — le calcul journalier existant ne change pas
// ═══════════════════════════════════════════════════════════════════════════
describe('non-régression du calcul journalier', () => {
  const planning = { start_time: '08:00', end_time: '16:00', has_break: false, work_days: [1, 2, 3, 4, 5] }
  const lundi = new Date('2026-10-26T12:00:00')

  it('10 h sur un planning de 8 h donnent 2 h supplémentaires', () => {
    const r = FeatureService.calculateOvertimeWithSchedule(H(10), planning, REGLAGES_REELS, lundi)
    expect(heures(r.totalOvertimeSeconds)).toBe(2)
    expect(r.thresholdSource).toBe('planning')
  })

  it('12 h sur un planning de 8 h donnent 2 h normales + 2 h majorées', () => {
    const r = FeatureService.calculateOvertimeWithSchedule(H(12), planning, REGLAGES_REELS, lundi)
    expect(heures(r.overtimeSeconds)).toBe(2)
    expect(heures(r.overtimeMajorSeconds)).toBe(2)
  })

  it('un planning de 12 h ne donne aucune heure sup à 10 h travaillées', () => {
    const planning12 = { start_time: '06:00', end_time: '18:00', has_break: false, work_days: [1, 2, 3, 4, 5] }
    const r = FeatureService.calculateOvertimeWithSchedule(H(10), planning12, REGLAGES_REELS, lundi)
    expect(r.totalOvertimeSeconds).toBe(0)
  })
})
