// src/utils/__tests__/overtimeJourneeReelle.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🌙 LA JOURNÉE QUI DISPARAISSAIT — 10 décembre 2026, En-Nous (Bénin)
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CES CAS SONT LES VRAIS POINTAGES, relus en base le 24/10/2026, ramenés
//    en UTC (heure du Bénin = UTC+1) :
//
//    Hippo BIYOKILA (ENN-0002)
//      in  2026-12-10 07:51:27 local  ->  2026-12-10T06:51:27Z
//      out 2026-12-11 00:44:13 local  ->  2026-12-10T23:44:13Z
//      → 16 h 52 min 46 s de travail
//
//    Emma BAYLE (ENN-0001)
//      in  2026-12-10 12:17:00 local  ->  2026-12-10T11:17:00Z
//      out 2026-12-11 00:44:57 local  ->  2026-12-10T23:44:57Z
//      → 12 h 27 min 57 s de travail
//
// ⚠️ LE DÉFAUT. L'écran n'affichait QUE la journée d'Emma. Celle d'Hippo
//    n'apparaissait ni à zéro, ni en erreur : elle était ABSENTE. Deux causes
//    empilées, et il fallait les deux pour que ça se voie :
//
//    1. la sortie d'Hippo tombe le LENDEMAIN en heure locale (00:44), donc
//       l'appariement « même jour que l'entrée » la jetait ;
//    2. même appariée, 16 h 53 dépassait un plafond codé en dur de 16 h.
//
//    Le second défaut masquait le premier : corriger l'un seul laissait la
//    journée invisible. C'est pour ça que les deux sont testés ensemble.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import {
  overtimeWorkedSeconds,
  APPARIEMENT_MAX_H,
} from '../../utils/overtimePresentation'

const att = (check_type, check_time) => ({ check_type, check_time })

//  Les vrais horodatages d'Hippo, en UTC.
const HIPPO_10_12 = [
  att('in', '2026-12-10T06:51:27.972Z'),
  att('out', '2026-12-10T23:44:13.611Z'),
]
const EMMA_10_12 = [
  att('in', '2026-12-10T11:17:00.873Z'),
  att('out', '2026-12-10T23:44:57.533Z'),
]

describe('10/12/2026 — la journée à sortie après minuit', () => {
  it('compte la journée d’Hippo : 16 h 52 min 46 s, au lieu de la jeter', () => {
    //  23:44:13.611 − 06:51:27.972 = 16 h 52 min 45,639 → arrondi 60 766 s.
    const secondes = overtimeWorkedSeconds(HIPPO_10_12, '2026-12-10')
    expect(secondes).toBe(60766)
    //  ⚠️ Le défaut exact : c'était 0. La journée disparaissait de l'écran.
    expect(secondes).toBeGreaterThan(16 * 3600)
  })

  it('compte aussi celle d’Emma : 12 h 27 min 57 s', () => {
    expect(overtimeWorkedSeconds(EMMA_10_12, '2026-12-10')).toBe(44877)
  })

  it('ne compte pas la journée deux fois le lendemain', () => {
    //  ⚠️ La sortie porte la date du 11. Sans la règle « la sortie appartient
    //     à la journée de l'ENTRÉE », le 11/12 aurait pu hériter des heures.
    //     Il n'a aucune entrée : il doit valoir zéro.
    expect(overtimeWorkedSeconds(HIPPO_10_12, '2026-12-11')).toBe(0)
  })

  it('refuse toujours une entrée jamais refermée', () => {
    //  On ne fabrique pas de la durée à partir d'un pointage incomplet.
    expect(
      overtimeWorkedSeconds([att('in', '2026-12-10T06:51:27Z')], '2026-12-10'),
    ).toBe(0)
  })

  it('refuse une sortie au-delà de la fenêtre d’appariement', () => {
    //  Le garde-fou contre le vrai danger : une entrée oubliée qui courrait
    //  sur plusieurs jours. 42 h après l'entrée, on ne compte rien.
    const fantome = [
      att('in', '2026-12-10T06:00:00Z'),
      att('out', '2026-12-12T00:00:00Z'), // 42 h plus tard
    ]
    expect(overtimeWorkedSeconds(fantome, '2026-12-10')).toBe(0)
  })

  it('la fenêtre laisse passer une vraie journée longue mais pas une erreur', () => {
    expect(APPARIEMENT_MAX_H).toBe(18)
    //  17 h de travail : accepté.
    const longue = [
      att('in', '2026-12-10T05:00:00Z'),
      att('out', '2026-12-10T22:00:00Z'),
    ]
    expect(overtimeWorkedSeconds(longue, '2026-12-10')).toBe(17 * 3600)
    //  19 h : refusé — au-delà de la borne.
    const trop = [
      att('in', '2026-12-10T05:00:00Z'),
      att('out', '2026-12-11T00:00:00Z'),
    ]
    expect(overtimeWorkedSeconds(trop, '2026-12-10')).toBe(0)
  })

  it('additionne toujours plusieurs sessions dans la même journée', () => {
    //  Le report d'appariement ne doit pas casser le cas courant.
    const deuxSessions = [
      att('in', '2026-12-10T08:00:00Z'),
      att('out', '2026-12-10T12:00:00Z'),
      att('in', '2026-12-10T13:00:00Z'),
      att('out', '2026-12-10T17:00:00Z'),
    ]
    expect(overtimeWorkedSeconds(deuxSessions, '2026-12-10')).toBe(28800)
  })

  it('ignore une sortie qui précède l’entrée (horloge qui recule)', () => {
    const inverse = [
      att('in', '2026-12-10T10:00:00Z'),
      att('out', '2026-12-10T08:00:00Z'),
    ]
    expect(overtimeWorkedSeconds(inverse, '2026-12-10')).toBe(0)
  })
})
