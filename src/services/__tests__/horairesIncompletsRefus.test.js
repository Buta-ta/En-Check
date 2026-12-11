// src/services/__tests__/horairesIncompletsRefus.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ UN PLANNING INCOMPLET N'EST PLUS UN BLOCAGE : IL EST RÉSOLU ET MARQUÉ
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ L'HISTOIRE, EN DEUX ROUNDS — elle explique pourquoi ce fichier s'appelle
//    encore « Refus » alors qu'il teste une résolution.
//
//    ROUND 183 — LE SEUIL VALAIT ZÉRO.
//      Les deux salariés Bénin avaient `use_custom_hours = true` avec des
//      heures de début et de fin VIDES :
//
//        Emma BAYLE (ENN-0001)     jours perso [1]        début null  fin null
//        Hippo BIYOKILA (ENN-0002) jours perso [1,2,3]    début null  fin null
//
//      Le calcul faisait `fin − début = 0 − 0 = 0` minute, et rendait un seuil
//      de 0 SECONDE. Or `heures sup = travaillé − seuil` : avec un seuil nul,
//      TOUTE heure travaillée devenait supplémentaire. D'où « 25 h 34
//      travaillées / 25 h 34 d'heures sup » — deux colonnes identiques.
//
//    ROUND 183 (correctif) — ON A REFUSÉ DE CALCULER.
//      Juste pour écarter le faux chiffre, mais trop brutal : le 10/12, Hippo
//      avait 16 h 53 réellement pointées et l'écran lui répondait « calcul
//      refusé ».
//
//    ROUND 184 — DÉCISION DU FONDATEUR : ON RÉSOUT, ON NE BLOQUE PLUS.
//      Le seuil de l'entreprise (8 h) est appliqué, et sa provenance est
//      affichée. Ce qui reste interdit, c'est le seuil ZÉRO silencieux.
// ═══════════════════════════════════════════════════════════════════════════

import { beforeEach, describe, expect, it, vi } from 'vitest'

//  ⚠️ `featureService` importe `lib/supabase` et `lib/db` : sans les variables
//     d'environnement, l'import jette `supabaseUrl is required`. On mocke AVANT
//     l'import dynamique — même recette que `diagnosticEcart.test.js`.
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../lib/db', () => ({ db: {} }))

let FeatureService

beforeEach(async () => {
  FeatureService = (await import('../featureService')).default
})

const REGLAGES = {
  daily_threshold: 8,
  rate_normal: 12,
  rate_major: 35,
  overtime_major_after_hours: 2,
  include_weekends: true,
}

//  Les VRAIES lignes `employee_schedules` des deux salariés d'En-Nous.
const HIPPO_INCOMPLET = {
  use_custom_hours: true,
  custom_work_days: [1, 2, 3], // lundi, mardi, mercredi
  custom_start_time: null,
  custom_end_time: null,
  custom_has_break: true,
  custom_break_start: null,
  custom_break_end: null,
}

const HIPPO_COMPLET = {
  ...HIPPO_INCOMPLET,
  custom_start_time: '08:00:00',
  custom_end_time: '17:00:00',
  custom_break_start: '12:00:00',
  custom_break_end: '13:00:00',
}

//  10/12/2026 est un JEUDI (planningDay = 4) ; le 8/12 un MARDI (= 2).
const JEUDI = '2026-12-10'
const MARDI = '2026-12-08'

describe('horaires incomplets — le seuil est RÉSOLU, jamais remis à zéro', () => {
  it('applique le seuil de l’entreprise (8 h) au lieu d’un seuil de 0 seconde', () => {
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      HIPPO_INCOMPLET,
      MARDI,
    )
    //  ⚠️ Le défaut d'origine valait 0 : toute heure devenait supplémentaire.
    expect(r.contractualSeconds).toBe(8 * 3600)
    expect(r.resolution.code).toBe('seuil_entreprise_planning_incomplet')
    expect(r.resolution.champs).toEqual([
      'custom_start_time',
      'custom_end_time',
    ])
    expect(r.resolution.seuilAppliqueHeures).toBe(8)
  })

  it('une journée de 17 h donne 9 h d’heures sup — ni zéro, ni 17 h', () => {
    const r = FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: 17 * 3600,
      employeeSchedule: HIPPO_INCOMPLET,
      enterpriseId: 'e1',
      dateStr: MARDI,
      allSchedules: [],
      overtimeSettings: REGLAGES,
    })
    //  Seuil 8 h, palier majoré à 10 h → 2 h à 12 %, puis 7 h à 35 %.
    expect(r.overtimeSeconds).toBe(2 * 3600)
    expect(r.overtimeMajorSeconds).toBe(7 * 3600)
    expect(r.totalOvertimeSeconds).toBe(9 * 3600)
    //  ⚠️ 17 h n'est pas une demi-journée : le motif le DIT, parce que la
    //     cause n'est pas la même que pour une présence de deux heures. Le
    //     seuil appliqué, lui, est identique.
    expect(r.resolution.code).toBe('seuil_entreprise_journee_entiere')
    expect(r.resolution.seuilAppliqueHeures).toBe(8)
  })

  it('la résolution survit à un jour qui n’est PAS dans les jours personnalisés', () => {
    //  ⚠️ Le 10/12 est un jeudi ; ses jours perso sont lundi-mardi-mercredi.
    //     Le contrôle des heures passe AVANT le contrôle du jour, sinon un
    //     planning incomplet resterait silencieux six jours sur sept —
    //     exactement le cas d'Hippo, qui a pointé un jeudi.
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      HIPPO_INCOMPLET,
      JEUDI,
    )
    expect(r.resolution?.code).toBe('seuil_entreprise_planning_incomplet')
  })

  it('une plage incohérente (fin avant début) est résolue et MARQUÉE', () => {
    const inverse = {
      ...HIPPO_COMPLET,
      custom_start_time: '17:00:00',
      custom_end_time: '08:00:00',
    }
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      inverse,
      MARDI,
    )
    expect(r.resolution?.code).toBe('plage_invalide')
    expect(r.contractualSeconds).toBe(8 * 3600)
    expect(r.resolution.motif).toContain('incohérents')
  })

  it('un début seul ne suffit pas : la fin manquante est nommée', () => {
    const moitie = { ...HIPPO_INCOMPLET, custom_start_time: '08:00:00' }
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      moitie,
      MARDI,
    )
    expect(r.resolution).toBeTruthy()
    expect(r.resolution.champs).toEqual(['custom_end_time'])
  })

  it('le motif demande la correction, sans bloquer le calcul', () => {
    const r = FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: 10 * 3600,
      employeeSchedule: HIPPO_INCOMPLET,
      enterpriseId: 'e1',
      dateStr: MARDI,
      allSchedules: [],
      overtimeSettings: REGLAGES,
    })
    //  L'utilisateur doit pouvoir AGIR : le message dit quoi renseigner.
    expect(r.resolution.motif).toContain('Renseignez')
    //  Et le calcul reste utilisable en attendant.
    expect(r.totalOvertimeSeconds).toBeGreaterThan(0)
  })
})

describe('horaires personnalisés complets — aucun marquage, aucun bruit', () => {
  it('rend un seuil de 8 h pour 08:00-17:00 avec une pause d’une heure', () => {
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      HIPPO_COMPLET,
      MARDI,
    )
    //  ⚠️ Pas de `resolution` quand le planning est complet : il n'y a rien à
    //     signaler. Un marquage systématique rendrait le signal inutile.
    expect(r.resolution).toBeUndefined()
    expect(r.contractualSeconds).toBe(8 * 3600)
  })

  it('une journée de 10 h donne 2 h d’heures sup, dont 0 au palier majoré', () => {
    const r = FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: 10 * 3600,
      employeeSchedule: HIPPO_COMPLET,
      enterpriseId: 'e1',
      dateStr: MARDI,
      allSchedules: [],
      overtimeSettings: REGLAGES,
    })
    expect(r.resolution).toBeNull()
    expect(r.totalOvertimeSeconds).toBe(2 * 3600)
    expect(r.overtimeMajorSeconds).toBe(0)
  })

  it('une journée de 11 h donne 2 h puis 1 h au palier majoré', () => {
    const r = FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: 11 * 3600,
      employeeSchedule: HIPPO_COMPLET,
      enterpriseId: 'e1',
      dateStr: MARDI,
      allSchedules: [],
      overtimeSettings: REGLAGES,
    })
    expect(r.overtimeSeconds).toBe(2 * 3600)
    expect(r.overtimeMajorSeconds).toBe(1 * 3600)
    expect(r.totalOvertimeSeconds).toBe(3 * 3600)
  })

  it('une journée de 3 h 56 ne donne AUCUNE heure sup (elle est sous le seuil)', () => {
    //  ⚠️ LE CAS DU 8/12 D'HIPPO, qui était compté 100 % en heures sup.
    const r = FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: 3 * 3600 + 56 * 60,
      employeeSchedule: HIPPO_COMPLET,
      enterpriseId: 'e1',
      dateStr: MARDI,
      allSchedules: [],
      overtimeSettings: REGLAGES,
    })
    expect(r.totalOvertimeSeconds).toBe(0)
    expect(r.contractualSeconds).toBe(8 * 3600)
  })
})
