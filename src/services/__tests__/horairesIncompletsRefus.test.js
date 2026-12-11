// src/services/__tests__/horairesIncompletsRefus.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ UN PLANNING INCOMPLET DOIT REFUSER DE CALCULER, PAS INVENTER UN SEUIL
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT, CONSTATÉ EN BASE (En-Nous, décembre 2026) :
//
//    Les deux salariés Bénin avaient `use_custom_hours = true` avec des
//    heures de début et de fin VIDES :
//
//      Emma BAYLE (ENN-0001)   jours perso [1]        début null  fin null
//      Hippo BIYOKILA (ENN-0002) jours perso [1,2,3]  début null  fin null
//
//    Le calcul faisait `fin − début = 0 − 0 = 0` minute, et rendait un seuil
//    de 0 SECONDE. Or `heures sup = travaillé − seuil` : avec un seuil nul,
//    TOUTE heure travaillée devenait supplémentaire.
//
//    Résultat à l'écran : « 25 h 34 travaillées / 25 h 34 d'heures sup » —
//    les deux colonnes identiques, ce qui est exactement ce que le fondateur
//    a signalé. Et une journée de 3 h 56 (le mardi d'Hippo) était comptée
//    100 % en heures supplémentaires.
//
// ⚠️ POURQUOI LE REFUS PLUTÔT QU'UN REPLI SUR 8 H :
//    `daily_threshold = 8` existe dans les réglages de l'entreprise, et un
//    repli silencieux aurait « marché ». Mais il aurait majoré des heures sur
//    un seuil que personne n'a choisi pour CE salarié. Un chiffre plausible et
//    faux est plus dangereux qu'un refus : il ne se voit pas.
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

//  10/12/2026 est un JEUDI (planningDay = 4).
const JEUDI = '2026-12-10'
const MARDI = '2026-12-08'

describe('horaires personnalisés incomplets — le calcul est refusé', () => {
  it('refuse et le DIT, au lieu de rendre un seuil de 0 seconde', () => {
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      HIPPO_INCOMPLET,
      MARDI,
    )
    //  Le seuil existait et valait 0 : c'est la cause du doublon à l'écran.
    expect(r.contractualSeconds).toBe(0)
    //  Et il porte désormais un refus explicite, avec sa cause.
    expect(r.refus).toBeTruthy()
    expect(r.refus.code).toBe('horaires_incomplets')
    expect(r.refus.champs).toEqual(['custom_start_time', 'custom_end_time'])
    expect(r.refus.motif).toContain('incomplets')
  })

  it('ne rend AUCUNE heure supplémentaire, même sur une journée de 17 h', () => {
    const r = FeatureService.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: 17 * 3600,
      employeeSchedule: HIPPO_INCOMPLET,
      enterpriseId: 'e1',
      dateStr: MARDI,
      allSchedules: [],
      overtimeSettings: REGLAGES,
    })
    expect(r.totalOvertimeSeconds).toBe(0)
    //  Le motif voyage jusqu'à l'appelant, sinon l'écran ne peut pas l'afficher.
    expect(r.refus.code).toBe('horaires_incomplets')
  })

  it('le refus survit à un jour qui n’est PAS dans les jours personnalisés', () => {
    //  ⚠️ Le 10/12 est un jeudi ; ses jours perso sont lundi-mardi-mercredi.
    //     Le contrôle des heures doit passer AVANT le contrôle du jour, sinon
    //     un planning incomplet resterait silencieux six jours sur sept —
    //     exactement le cas d'Hippo, qui a pointé un jeudi.
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      HIPPO_INCOMPLET,
      JEUDI,
    )
    expect(r.refus?.code).toBe('horaires_incomplets')
  })

  it('refuse aussi une plage incohérente (fin avant début)', () => {
    const inverse = {
      ...HIPPO_COMPLET,
      custom_start_time: '17:00:00',
      custom_end_time: '08:00:00',
    }
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      inverse,
      MARDI,
    )
    expect(r.refus?.code).toBe('horaires_invalides')
    expect(r.contractualSeconds).toBe(0)
  })

  it('un début seul ne suffit pas : il faut les DEUX bornes', () => {
    const moitie = { ...HIPPO_INCOMPLET, custom_start_time: '08:00:00' }
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      moitie,
      MARDI,
    )
    expect(r.refus).toBeTruthy()
    expect(r.refus.champs).toEqual(['custom_end_time'])
  })
})

describe('horaires personnalisés complets — le calcul redevient normal', () => {
  it('rend un seuil de 8 h pour 08:00-17:00 avec une pause d’une heure', () => {
    const r = FeatureService.calculateEmployeeScheduleContractualSeconds(
      HIPPO_COMPLET,
      MARDI,
    )
    expect(r.refus).toBeUndefined()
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
    expect(r.refus).toBeUndefined()
    //  10 h − 8 h = 2 h, toutes au premier palier (seuil majoré = 8 + 2).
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
    //  Le seuil est bien 8 h, pas 0 : c'est lui qui l'absorbe.
    expect(r.contractualSeconds).toBe(8 * 3600)
  })
})
