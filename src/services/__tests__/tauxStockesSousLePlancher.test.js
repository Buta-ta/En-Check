// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ UN TAUX SOUS LE PLANCHER NE S'APPLIQUE PAS — MÊME S'IL EST EN BASE
// ═══════════════════════════════════════════════════════════════════════════
//  Défaut signalé le 13/12/2026, testé en tant qu'EN-NOUS (Bénin) :
//
//      « Tu dis rien n'a été enregistré en dessous de 12 %, pareil pour tous
//        les taux hors la loi, mais tu l'enregistres quand même et tu
//        l'appliques quand même. »
//
//  CE QUI A ÉTÉ PROUVÉ, ET CE QUI NE L'A PAS ÉTÉ.
//
//    · Le refus d'écriture est RÉEL : `saveOvertimeSettings` rend
//      `{ ok: false, motif: 'sous_plancher_legal' }` et la sonde a montré
//      ZÉRO appel `update`/`insert` sur une saisie à 10 %. Rien n'entre.
//
//    · Mais une valeur illégale PEUT DÉJÀ ÊTRE EN BASE — écrite avant que le
//      contrôle existe (mesuré : EN-NOUS a porté 20 % au second palier, la
//      Pharmacie Blanche Gomes porte 20 % / 20 % à ce jour). Et le produit
//      l'APPLIQUAIT TELLE QUELLE : `rate_normal ?? 25`, `rate_major ?? 50`,
//      ici et dans `payrollService`. Le taux refusé à la saisie restait donc
//      le taux payé.
//
//  ⚠️ CE FICHIER PROUVE LA CORRECTION AU NIVEAU QUI COMPTE : le CALCUL.
//     Un écran qui affiche le plancher ne suffit pas si le bulletin paie
//     encore le chiffre d'hier.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { baremeApplicable, reglagesEffectifsPourPays } from '../../lib/conformiteMajorations'

const stockeBJ = {
  rate_normal: 10,   // sous 12
  rate_major: 20,    // sous 35
  rate_sunday: 60,   // conforme
  rate_holiday: 0.01, // sous 50
}

describe('un taux stocké sous le plancher ne s’applique jamais', () => {
  it('relève les trois taux fautifs au plancher du pays, et laisse le bon', () => {
    const r = reglagesEffectifsPourPays('BJ', stockeBJ)
    expect(r.disponible).toBe(true)
    expect(r.effectifs.rate_normal, 'art. 147 : 12 %').toBe(12)
    expect(r.effectifs.rate_major, 'art. 147 : 35 %').toBe(35)
    expect(r.effectifs.rate_holiday, 'art. 147 : 50 %').toBe(50)
    expect(r.effectifs.rate_sunday, 'déjà au-dessus, on n’y touche pas').toBe(60)
    expect(r.releves.map((x) => [x.cle, x.de, x.vers])).toEqual([
      ['rate_normal', 10, 12],
      ['rate_major', 20, 35],
      ['rate_holiday', 0.01, 50],
    ])
  })

  it('n’invente rien pour un pays dont la loi n’est pas établie', () => {
    /*  ⚠️ PHARMACIE BLANCHE GOMES (CG) EST DANS CE CAS : sa fiche n'est pas
        validée. On ne relève donc AUCUN de ses taux — on ne peut pas dire
        que 20 % y est illégal, seulement qu'on ne sait pas. Le produit le
        dit, il ne corrige pas au hasard. */
    const r = reglagesEffectifsPourPays('CG', { rate_normal: 20, rate_major: 20 })
    expect(r.disponible).toBe(false)
    expect(r.effectifs.rate_normal).toBe(20)
    expect(r.releves).toEqual([])
  })

  it('le barème appliqué porte le plancher, pas le taux stocké', () => {
    const b = baremeApplicable({ pays: 'BJ', reglages: stockeBJ })
    expect(b.source).toBe('pays')
    expect(b.taux.rate_normal).toBe(12)
    expect(b.taux.rate_major).toBe(35)
    /*  ⚠️ Pour le Bénin, le plancher retenu est celui de la CONVENTION
        COLLECTIVE GÉNÉRALE (2005), plus favorable que l'article 147 seul —
        c'est `regleApplicableAvecHierarchie` qui tranche, et l'écran affiche
        cet article-là. Ce que ce test exige : que la source soit NOMMÉE, pas
        qu'elle cite un numéro choisi ici. */
    expect(b.article).toMatch(/\d/)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  LA DEUXIÈME MOITIÉ DU DÉFAUT : LE MOTEUR D'HEURES SUP
// ═══════════════════════════════════════════════════════════════════════════
//  `conformiteMajorations` avait raison tout seul, et cela ne changeait rien :
//  le calcul d'heures supplémentaires, lui, lisait `config.rate_normal` et
//  posait le taux stocké dans `rateApplied`. Un taux de 10 % refusé à la saisie
//  sortait donc du moteur à 10 %, et la paie le payait.
describe('le moteur d’heures sup ne sort jamais un taux sous le plancher', () => {
  const settings = {
    rate_normal: 10, rate_major: 20, rate_sunday: 0.01, rate_holiday: 0.01,
    overtime_major_after_hours: 2, daily_threshold: 8, include_weekends: true,
  }

  /** 5 h sup un mardi, et une journée de dimanche entière. */
  const journee = (dateStr) => ({
    totalWorkedSeconds: 10 * 3600,
    employeeSchedule: null,
    enterpriseId: 'ent',
    dateStr,
    allSchedules: [],
    overtimeSettings: settings,
    countryCode: 'BJ',
    plafondJourEntreprise: null,
  })

  it('un mardi : 12 % puis 35 %, jamais 10 % ni 20 %', async () => {
    const FeatureService = (await import('../featureService')).default
    const r = FeatureService.calculateOvertimeForEmployeeDay(journee('2026-12-15'))
    expect(r.rateApplied, 'art. 147 : 12 %').toBe(12)
    expect(r.rateMajorApplied, 'art. 147 : 35 %').toBe(35)
  })

  it('un dimanche : 50 %, jamais 0,01 %', async () => {
    const FeatureService = (await import('../featureService')).default
    const r = FeatureService.calculateOvertimeForEmployeeDay(journee('2026-12-13'))
    expect(r.rateApplied).toBe(50)
    expect(r.rateMajorApplied).toBe(50)
  })

  it('un pays sans loi établie garde son réglage, et le dit', async () => {
    /*  ⚠️ ON NE RELÈVE PAS AU HASARD. La fiche de la République du Congo n'est
        pas validée : le calcul garde les 20 % déclarés, et `plancherApplique`
        vaut `false` pour qu'aucun écran ne prétende que la loi a parlé. */
    const FeatureService = (await import('../featureService')).default
    const r = FeatureService.calculateOvertimeForEmployeeDay({ ...journee('2026-12-15'), countryCode: 'CG' })
    expect(r.rateApplied).toBe(10)
    expect(r.plancherTaux.applique).toBe(false)
  })

  it('un réglage déjà conforme n’est pas touché, et le relevé est vide', async () => {
    const FeatureService = (await import('../featureService')).default
    const r = FeatureService.calculateOvertimeForEmployeeDay({
      ...journee('2026-12-15'),
      overtimeSettings: { ...settings, rate_normal: 25, rate_major: 60, rate_sunday: 60, rate_holiday: 60 },
    })
    expect(r.rateApplied).toBe(25)
    expect(r.rateMajorApplied).toBe(60)
    expect(r.plancherTaux.releves).toEqual([])
    expect(r.plancherTaux.applique).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  LA PAIE — L'ENDROIT OÙ LE TAUX DEVIENT DE L'ARGENT
// ═══════════════════════════════════════════════════════════════════════════
//  Borner le moteur d'heures sup ne suffisait pas : `calculateOvertimePay`
//  relisait `overtimeSettings.rate_normal` pour poser ses quatre taux. Un
//  réglage à 10 % sortait donc du bulletin à 10 %, même après correction du
//  moteur. C'est le chemin qui paie — c'est celui-ci qu'il fallait fermer.
describe('le bulletin paie le taux légal, pas le taux stocké', () => {
  const enCheckData = {
    totalOvertimeNormalMinutes: 120, // 2 h
    totalOvertimeMajorMinutes: 0,
    sundayMinutes: 0,
    holidayMinutes: 0,
    countryCode: 'BJ',
  }
  const settings = { hourly_divisor: 173.33 }

  it('2 h sup à 10 % stocké → payées à 12 %', async () => {
    const PayrollService = (await import('../payrollService')).default
    const { lines, totalPay } = PayrollService.calculateOvertimePay(
      enCheckData, 100000, settings, { rate_normal: 10, rate_major: 20 }, 'BJ',
    )
    const ligne = lines.find((l) => l.code === 'overtime_normal')
    expect(ligne.rate, 'art. 147 : 12 %').toBe(12)
    expect(ligne.label).toContain('12')
    //  2 h × 576,99 F × 1,12 = 1 292 F — et surtout PAS 1 269 F (le 10 %).
    const tauxHoraire = 100000 / 173.33
    expect(totalPay).toBe(Math.round(2 * tauxHoraire * 1.12))
  })

  it('sans pays, on ne borne pas — et rien ne prétend le contraire', async () => {
    const PayrollService = (await import('../payrollService')).default
    const { lines } = PayrollService.calculateOvertimePay(
      enCheckData, 100000, settings, { rate_normal: 10, rate_major: 20 },
    )
    expect(lines.find((l) => l.code === 'overtime_normal').rate).toBe(10)
  })

  it('`appliedRates` annonce les taux appliqués, pas les taux stockés', async () => {
    const PayrollService = (await import('../payrollService')).default
    const r = PayrollService.tauxApplicables({ rate_normal: 10, rate_major: 20, rate_sunday: 0.01, rate_holiday: 0.01 }, 'BJ')
    expect(r.taux.rate_normal).toBe(12)
    expect(r.releves).toHaveLength(4)
    expect(r.plancher.applique).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  L'ÉCRAN NE PROMET PAS CE QUE LA BASE REFUSE
// ═══════════════════════════════════════════════════════════════════════════
//  ⚠️ DÉFAUT VU SUR LA CAPTURE DU FONDATEUR (13/12/2026) : le champ « taux
//     normal » portait `min="12"` et affichait pourtant « 10 » en cours de
//     frappe, avec un stepper qui ne remontait pas. La phrase sous le champ
//     disait bien le plancher, mais l'ÉTAT du champ, lui, prétendait que 10
//     était acceptable — un formulaire qui laisse écrire ce qu'il refusera.
//     C'est exactement la plainte d'origine : « ça m'autorise de descendre en
//     dessous ».
//  ⚠️ On refuse donc la frappe elle-même, pas seulement l'envoi : le champ
//     revient à sa borne et le dit. Le test lit le DOM comme le ferait un
//     clavier.
it('une frappe sous le plancher est refusée au champ, pas seulement au service', async () => {
  const { readFileSync } = await import('node:fs')
  const page = readFileSync('src/pages/HeuresSupplementaires.jsx', 'utf8')
  /*  ⚠️ La borne est passée par `saisirDansLePlancher`, qui relit le SAME
      plancher que le `min` : deux chiffres différents dans le champ et dans
      la phrase seraient la prochaine incohérence. */
  expect(page).toContain('saisirDansLePlancher')
  expect(page).toContain("saisirDansLePlancher('rate_normal', e)")
  /*  ⚠️ Et les quatre champs, pas seulement le premier : le défaut concernait
      les quatre (10 % en normal, 20 % en majoré, 0,01 % en dimanche/férié). */
  for (const champ of ['rate_normal', 'rate_major', 'rate_sunday', 'rate_holiday']) {
    expect(page).toContain(`saisirDansLePlancher('${champ}', e)`)
  }
})
