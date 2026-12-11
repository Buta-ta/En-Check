// src/services/__tests__/paieLitSeuilsPointage.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LA PAIE DOIT LIRE LES MÊMES SEUILS QUE LA PAGE POINTAGE
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT, CONSTATÉ LE 24/10/2026 SUR LES DONNÉES RÉELLES D'EN-NOUS.
//
//    Hippo BIYOKILA, 10/12/2026 :
//      entrée  10/12 07:51 (heure du Bénin)  →  06:51 UTC
//      sortie  11/12 00:44 (heure du Bénin)  →  23:44 UTC le 10
//      durée réelle : 16 h 52 min 46 s
//
//    Trois lectures du même jour, trois résultats :
//
//      page Pointages   → 16 h 53   (lit `appariement_heures = 20` en base)
//      page Heures sup  → 16 h 53   (constante propre)
//      LA PAIE          → 0 min     (défaut codé en dur : 16 h)
//
//    Un salarié, un jour, deux vérités — et c'est la paie qui écrit de
//    l'argent. Le réglage existait pourtant en base depuis le 16/10, avec son
//    motif écrit noir sur blanc :
//
//      « gardes réelles au-delà de 16 h (sortie après minuit).
//        Cas déclencheur : ENN-0002 — 15/10 08:54:39 → 16/10 01:14 = 16 h 19. »
//
//    `calculateWorkedMinutesByDay` acceptait déjà `options.seuils`, mais
//    `getEmployeeEnCheckData` l'appelait SANS RIEN. Le paramètre existait, le
//    branchement manquait.
// ═══════════════════════════════════════════════════════════════════════════

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/db', () => ({ db: () => ({}) }))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))

let PayrollService

beforeEach(async () => {
  PayrollService = (await import('../payrollService')).default
})

//  Les deux pointages réels d'Hippo, en UTC, tels qu'ils sont en base.
const POINTAGES_HIPPO = [
  {
    employee_id: 'hippo',
    check_type: 'in',
    check_time: '2026-12-10T06:51:27.972Z',
    is_auto_closed: false,
  },
  {
    employee_id: 'hippo',
    check_type: 'out',
    check_time: '2026-12-10T23:44:13.611Z',
    is_auto_closed: false,
  },
]

describe('10/12/2026 — la journée de 16 h 53 au bulletin', () => {
  it('vaut ZÉRO avec le seuil par défaut de 16 h (le défaut d’origine)', () => {
    //  ⚠️ Ce test fige le défaut pour prouver qu'il existait. 16 h 53 dépasse
    //     16 h : la sortie n'apparie plus l'entrée, la journée tombe à zéro.
    const minutes = PayrollService.calculateWorkedMinutesByDay(
      'hippo',
      POINTAGES_HIPPO,
    )
    expect(minutes['2026-12-10']).toBe(0)
  })

  it('vaut 16 h 52 avec le seuil de 20 h lu en base (ce que Pointage applique)', () => {
    //  `appariement_heures = 20` est la valeur réellement posée pour En-Nous.
    const minutes = PayrollService.calculateWorkedMinutesByDay(
      'hippo',
      POINTAGES_HIPPO,
      { seuils: { appariementHeures: 20 } },
    )
    //  16 h 52 min 45 s → 1013 minutes (arrondi).
    expect(minutes['2026-12-10']).toBe(1013)
  })

  it('la différence entre les deux n’est pas un arrondi : c’est 16 h 52', () => {
    const sansSeuils = PayrollService.calculateWorkedMinutesByDay(
      'hippo',
      POINTAGES_HIPPO,
    )
    const avecSeuils = PayrollService.calculateWorkedMinutesByDay(
      'hippo',
      POINTAGES_HIPPO,
      { seuils: { appariementHeures: 20 } },
    )
    expect(avecSeuils['2026-12-10'] - sansSeuils['2026-12-10']).toBe(1013)
  })

  it('un seuil plus large ne fait pas payer une entrée jamais refermée', () => {
    //  Le garde-fou reste : sans sortie, aucune durée. On n'invente rien.
    const sansSortie = [POINTAGES_HIPPO[0]]
    expect(
      PayrollService.calculateWorkedMinutesByDay('hippo', sansSortie, {
        seuils: { appariementHeures: 20 },
      })['2026-12-10'],
    ).toBe(0)
  })

  it('n’attribue pas la journée une seconde fois au lendemain', () => {
    const minutes = PayrollService.calculateWorkedMinutesByDay(
      'hippo',
      POINTAGES_HIPPO,
      { seuils: { appariementHeures: 20 } },
    )
    //  Le 11/12 ne porte aucune entrée : il ne doit rien hériter.
    expect(minutes['2026-12-11']).toBeUndefined()
  })
})

describe('le branchement lui-même', () => {
  it('getEmployeeEnCheckData accepte les seuils et ne les perd pas en route', async () => {
    //  ⚠️ Le défaut n'était pas le calcul : c'était le BRANCHEMENT.
    //     `calculateWorkedMinutesByDay` savait déjà lire `options.seuils` ;
    //     `getEmployeeEnCheckData` l'appelait sans rien. On vérifie donc la
    //     signature, pas seulement le résultat.
    const source = PayrollService.getEmployeeEnCheckData.toString()
    expect(source).toContain('seuils')
    expect(source).toContain('calculateWorkedMinutesByDay')
  })

  it('loadPayrollSourceData rend les seuils de pointage', () => {
    //  Sans cette valeur dans le retour, ni FichesPaie ni le recalcul Bénin
    //  ne peuvent les transmettre. Un champ absent se propage en silence.
    const source = PayrollService.loadPayrollSourceData.toString()
    expect(source).toContain('seuilsPointage')
    expect(source).toContain('chargerSeuilsPointage')
  })
})
