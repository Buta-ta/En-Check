// src/services/__tests__/paieSignalePlafond.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 185 (suite) — LA PAIE SIGNALE-T-ELLE VRAIMENT LE DÉPASSEMENT ?
// ═══════════════════════════════════════════════════════════════════════════
//
// Le round 185 a branché le plafond dans le moteur, mais la paie ne lui
// transmettait pas le pays : le constat naissait nul et le bulletin restait
// muet. Ce test vérifie le branchement de bout en bout, sur la journée réelle
// qui a déclenché tout le chantier.
//
// ⚠️ Ce qu'on protège, en une phrase : une journée de 16 h 53 au Bénin n'est
//    pas « 8 h 53 d'heures supplémentaires » — c'est 4 h 53 au-delà du plafond
//    de 12 h de l'article 146, et le bulletin doit pouvoir le dire.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({ select: () => ({ eq: () => ({ gte: () => ({ lte: () => ({ order: () => ({ lte: () => ({}) }) }) }) }) }) }) }) }))

const lire = (chemin) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

//  La journée d'Hippo BIYOKILA, 10/12/2026, telle qu'elle est en base.
//  07:51:27 → 00:44:13 (heure du Bénin) = 60 766 s.
const MINUTES_HIPPO = 1013

const APPELER = async ({ countryCode, plafond }) => {
  const { default: PayrollService } = await import('../payrollService')
  return PayrollService.getEmployeeEnCheckData(
    { id: 'emp-hippo', enterprise_id: 'ent-en-nous' },
    [
      { employee_id: 'emp-hippo', check_type: 'in', check_time: '2026-12-10T06:51:27.972Z' },
      { employee_id: 'emp-hippo', check_type: 'out', check_time: '2026-12-10T23:44:13.611Z' },
    ],
    [], // absences
    {
      daily_threshold: 8,
      daily_threshold_major: 10,
      overtime_major_after_hours: 2,
      rate_normal: 12,
      rate_major: 35,
      rate_sunday: 60,
      rate_holiday: 60,
      plafond_journalier_heures: plafond ?? null,
    },
    [], // schedules
    new Set(), // holidaySet
    new Map(), // holidayMap
    '2026-12-01',
    '2026-12-31',
    { countryCode, seuils: { appariementHeures: 20 } },
  )
}

describe('La paie rend le constat de dépassement', () => {
  beforeEach(() => vi.resetModules())

  it('signale la journée du 10/12 comme hors cadre légal', async () => {
    const data = await APPELER({ countryCode: 'BJ' })
    expect(data.depassementsPlafond).toHaveLength(1)
    const d = data.depassementsPlafond[0]
    expect(d.dateStr).toBe('2026-12-10')
    expect(d.plafondHeures).toBe(12)
    expect(d.article).toBe('art. 146')
    //  1013 min = 16,88 h ; 16,88 − 12 = 4,88 h ≈ 4 h 53
    expect(d.depassementHeures).toBeCloseTo(4.88, 1)
  })

  it('rend un tableau VIDE quand tout est dans le cadre', async () => {
    //  ⚠️ `[]`, pas `null` : un consommateur ne doit pas gérer deux absences.
    const data = await APPELER({ countryCode: null })
    expect(data.depassementsPlafond).toEqual([])
  })

  it('suit le plafond plus bas fixé par l’entreprise', async () => {
    const data = await APPELER({ countryCode: 'BJ', plafond: 10 })
    expect(data.depassementsPlafond[0].plafondHeures).toBe(10)
  })

  it('ne refuse pas de relever le plafond : il garde celui du pays', async () => {
    //  ⚠️ 14 h demandé en base ne doit pas produire un plafond de 14.
    const data = await APPELER({ countryCode: 'BJ', plafond: 14 })
    expect(data.depassementsPlafond[0].plafondHeures).toBe(12)
  })

  it('le constat n’enlève AUCUNE minute au bulletin', async () => {
    /*  ⚠️ PIÈGE RENCONTRÉ EN ÉCRIVANT CE TEST, ET IL VAUT D'ÊTRE ÉCRIT.
     *
     *  Ma première version comparait « avec pays » et « sans pays ». Elle a
     *  échoué — et elle avait tort : passer le pays ne change pas seulement le
     *  plafond, cela BASCULE le décompte à la semaine (round 178). Avec `BJ`,
     *  la semaine du 7/12 fait 42 h 27 : 2 h 27 d'heures sup à 12 %. Sans
     *  pays, le produit retombe au jour : 16 h 53 − 8 h = 8 h 53, dont 2 h au
     *  taux normal. Deux règles différentes, pas deux affichages du même.
     *
     *  Pour isoler l'effet du PLAFOND, il faut donc comparer deux plafonds à
     *  pays égal : 12 h (le légal) et 10 h (une baisse d'entreprise). Le
     *  constat change, les minutes payées non. */
    const plafondLegal = await APPELER({ countryCode: 'BJ' })
    vi.resetModules()
    const plafondBaisse = await APPELER({ countryCode: 'BJ', plafond: 10 })

    //  Le constat, lui, diffère bien : 4 h 53 contre 6 h 53.
    expect(plafondLegal.depassementsPlafond[0].depassementHeures).toBeCloseTo(4.88, 1)
    expect(plafondBaisse.depassementsPlafond[0].depassementHeures).toBeCloseTo(6.88, 1)

    //  Les minutes, elles, sont identiques : signaler n'est pas amputer.
    expect(plafondBaisse.totalWorkedMinutes).toBe(plafondLegal.totalWorkedMinutes)
    expect(plafondBaisse.totalOvertimeNormalMinutes).toBe(plafondLegal.totalOvertimeNormalMinutes)
    expect(plafondBaisse.totalOvertimeMajorMinutes).toBe(plafondLegal.totalOvertimeMajorMinutes)
  })

  it('une journée de 16 h 53 ne produit AUCUNE heure sup à la semaine', async () => {
    /*  ⚠️ LE CHIFFRE QUI RÉSUME TOUT LE CHANTIER.
     *
     *  À la semaine, la semaine du 7/12 ne contient ici qu'une journée :
     *  16 h 53. C'est SOUS les 40 h légales (art. 142). Il n'y a donc aucune
     *  heure supplémentaire à payer — et pourtant le produit affichait
     *  « 8 h 52 d'heures sup, dont 6 h 52 à +35 % ».
     *
     *  ⚠️ Ce test fige le comportement du round 178 (décompte à la semaine)
     *     pour qu'il ne redevienne pas un accident. */
    const legal = await APPELER({ countryCode: 'BJ' })
    expect(legal.remunerationLegale).not.toBeNull()
    expect(legal.remunerationLegale.payable).toBe(true)
    expect(legal.remunerationLegale.parSemaine).toEqual([])
    expect(legal.totalOvertimeAllMinutes).toBe(0)
  })

  it('la même semaine avec ses 4 journées réelles donne 2 h 27, pas 8 h 53', async () => {
    /*  Les badges réels de la semaine (07/12 11:44→22:46, 08/12 20:28→00:04,
        09/12 découpé, 10/12 07:51→00:44) font 42 h 27. */
    const { default: PayrollService } = await import('../payrollService')
    const data = PayrollService.getEmployeeEnCheckData(
      { id: 'emp-hippo', enterprise_id: 'ent-en-nous' },
      [
        //  ⚠️ Horodatages UTC, convertis depuis l'heure du Bénin (UTC+1).
        //     La première version oubliait deux sessions du 09/12 et décalait
        //     d'une heure : la semaine faisait 8 h de trop, et le test le disait.
        { employee_id: 'emp-hippo', check_type: 'in', check_time: '2026-12-07T10:44:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'out', check_time: '2026-12-07T21:46:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'in', check_time: '2026-12-08T19:28:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'out', check_time: '2026-12-08T23:04:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'in', check_time: '2026-12-08T23:47:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'out', check_time: '2026-12-09T00:07:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'in', check_time: '2026-12-09T00:26:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'out', check_time: '2026-12-09T09:47:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'in', check_time: '2026-12-09T10:48:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'out', check_time: '2026-12-09T11:36:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'in', check_time: '2026-12-09T12:47:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'out', check_time: '2026-12-09T13:14:00.000Z' },
        { employee_id: 'emp-hippo', check_type: 'in', check_time: '2026-12-10T06:51:27.972Z' },
        { employee_id: 'emp-hippo', check_type: 'out', check_time: '2026-12-10T23:44:13.611Z' },
      ],
      [],
      { daily_threshold: 8, overtime_major_after_hours: 2, rate_normal: 12, rate_major: 35 },
      [], new Set(), new Map(), '2026-12-01', '2026-12-31',
      { countryCode: 'BJ', seuils: { appariementHeures: 20 } },
    )
    //  La semaine dépasse 40 h → 2 h 27 au premier palier, RIEN au second.
    const semaines = data.remunerationLegale.parSemaine
    expect(semaines.length).toBeGreaterThanOrEqual(1)
    const totalP1 = semaines.reduce((a, s) => a + s.palier1, 0)
    const totalP2 = semaines.reduce((a, s) => a + s.palier2, 0)
    expect(totalP1).toBeGreaterThan(2)
    expect(totalP1).toBeLessThan(3)
    expect(totalP2).toBe(0)
    //  ⚠️ Et le dépassement de plafond, lui, est bien signalé le 10/12.
    expect(data.depassementsPlafond.map((d) => d.dateStr)).toContain('2026-12-10')
  })

  it('compte bien les 1013 minutes travaillées', async () => {
    const data = await APPELER({ countryCode: 'BJ' })
    expect(data.totalWorkedMinutes).toBe(MINUTES_HIPPO)
  })
})

describe('Le branchement est écrit dans le code', () => {
  it('la paie transmet countryCode ET le plafond d’entreprise', () => {
    const src = lire('src/services/payrollService.js')
    expect(src).toContain('countryCode,')
    expect(src).toContain('plafondJourEntreprise: overtimeSettings?.plafond_journalier_heures')
  })

  it('la paie rend depassementsPlafond', () => {
    expect(lire('src/services/payrollService.js')).toContain('depassementsPlafond')
  })
})
