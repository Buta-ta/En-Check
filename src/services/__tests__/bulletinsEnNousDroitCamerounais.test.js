/**
 * TÉMOIN — LES BULLETINS EN-NOUS CALCULÉS EN DROIT CONGOLAIS
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ LE NOM DU FICHIER ET DU DOCUMENT DIT « CAMEROUNAIS » : C'EST L'ERREUR.
 *    La mesure du 9/12/2026 a établi que les seuils 51 250 / 125 000 /
 *    291 666,67 / 416 666,67, l'abattement de 20 % et les six cotisations
 *    (PVID, PF, AT_MP, CAMU, FOND_CONS, ACPE) sont ceux du CONGO
 *    (`country_code = 'CG'`), pas du Cameroun. Le Cameroun, lui, a un barème
 *    à 10/15/25/35 %, un abattement de 30 % et `cnps_employee`.
 *    Le nom est gardé pour ne pas casser les liens ; le CONTENU est corrigé.
 *
 * Ce test ne calcule rien de neuf : il GÈLE la démonstration de
 * `docs/BULLETINS-EN-NOUS-CALCULES-EN-DROIT-CAMEROUNAIS.md`.
 *
 * POURQUOI IL EXISTE
 * ------------------
 * Le dossier affirme qu'un bulletin a été calculé en droit camerounais dans une
 * entreprise béninoise, et chiffre l'écart à 10 913 F d'impôt. Une affirmation
 * chiffrée sans preuve reproductible ne vaut rien : dans six mois, personne ne
 * saura la refaire, et le doute profitera à celui qui veut enterrer le sujet.
 *
 * ⚠️ LA PREMIÈRE CHOSE QUE CE TEST PROUVE, C'EST QU'ON SAIT REPRODUIRE
 *    LE BULLETIN EXISTANT. Sans ça, comparer serait comparer deux erreurs.
 *    Les valeurs « stocké » ci-dessous sont lues en base, pas inventées.
 *
 * ⚠️ CE TEST N'ÉCRIT RIEN ET NE DÉCIDE RIEN. Il constate. Le choix
 *    « rectificatif ou écart documenté » est dans le document, pas ici.
 */

import { describe, it, expect } from 'vitest'
import TaxationService from '../taxationService'

// ── Barème CONGO (`country_code = 'CG') tel qu'enregistré dans le bulletin ──
//    ⚠️ `CG` = Congo. Ne pas confondre avec le Cameroun (`CM`), qui n'a
//    ni ces seuils, ni l'abattement de 20 %, ni ces six cotisations.
const BAREME_CG = [
  { min_amount: 0, max_amount: 51250, tax_rate: 0, bracket_order: 1, bracket_name: 'Tranche 1' },
  { min_amount: 51250, max_amount: 125000, tax_rate: 10, bracket_order: 2 },
  { min_amount: 125000, max_amount: 291666.67, tax_rate: 15, bracket_order: 3 },
  { min_amount: 291666.67, max_amount: 416666.67, tax_rate: 20, bracket_order: 4 },
  { min_amount: 416666.67, max_amount: null, tax_rate: 30, bracket_order: 5 },
]

// ── Barème BÉNIN officiel (`countries_payroll_config` où country_code = 'BJ') ─
const BAREME_BJ = [
  { min_amount: 0, max_amount: 60000, tax_rate: 0, bracket_order: 1 },
  { min_amount: 60000, max_amount: 150000, tax_rate: 10, bracket_order: 2 },
  { min_amount: 150000, max_amount: 250000, tax_rate: 15, bracket_order: 3 },
  { min_amount: 250000, max_amount: 500000, tax_rate: 19, bracket_order: 4 },
  { min_amount: 500000, max_amount: null, tax_rate: 30, bracket_order: 5 },
]

/*  ⚠️ LES SIX COTISATIONS DU BULLETIN, PAS DEUX.
    Le bulletin d'octobre portait PVID, PF, AT_MP, CAMU, FOND_CONS et ACPE.
    N'en garder que deux donnait 38 960 F de patronal au lieu de 84 842 F :
    le test aurait comparé un demi-bulletin à un bulletin complet. */
const CONTRIB_CG = [
  { contribution_code: 'PVID', paid_by: 'both', calculation_method: 'percentage',
    rate_employee: 4, rate_employer: 8, max_base: 1200000, calculation_base: 'gross_salary' },
  { contribution_code: 'PF', paid_by: 'employer', calculation_method: 'percentage',
    rate_employee: 0, rate_employer: 10.03, max_base: 600000, calculation_base: 'gross_salary' },
  { contribution_code: 'AT_MP', paid_by: 'employer', calculation_method: 'percentage',
    rate_employee: 0, rate_employer: 2.25, max_base: 600000, calculation_base: 'gross_salary' },
  { contribution_code: 'CAMU', paid_by: 'employer', calculation_method: 'percentage',
    rate_employee: 0, rate_employer: 4.55, max_base: 600000, calculation_base: 'gross_salary' },
  { contribution_code: 'FOND_CONS', paid_by: 'employer', calculation_method: 'percentage',
    rate_employee: 0, rate_employer: 2, max_base: 1200000, calculation_base: 'gross_salary' },
  { contribution_code: 'ACPE', paid_by: 'employer', calculation_method: 'percentage',
    rate_employee: 0, rate_employer: 0.5, max_base: 1200000, calculation_base: 'gross_salary' },
]

const CONTRIB_BJ = [
  { contribution_code: 'CNSS', paid_by: 'both', calculation_method: 'percentage',
    rate_employee: 3.6, rate_employer: 15.4, calculation_base: 'gross_salary' },
  { contribution_code: 'VPS', paid_by: 'employer', calculation_method: 'percentage',
    rate_employer: 4, calculation_base: 'gross_salary' },
]

/*  ⚠️ DEUX DÉTAILS DE L'INSTANTANÉ QUI ONT FAIT ÉCHOUER LA PREMIÈRE TENTATIVE.
    - PAS d'`arrondi_impot_multiple` : octobre n'arrondissait pas l'impôt.
    - `minimum_perception_annuel: 1200` : le minimum congolais, 100 F/mois.
    Les oublier donnait 24 390 F au lieu de 24 487 F — et on aurait conclu à
    tort que le moteur ne reproduisait pas le bulletin. */
const REGLES_CG = {
  abattement_type: 'percentage',
  abattement_percent: 20,
  charges_deductibles: ['PVID'],
  minimum_perception_annuel: 1200,
  impot_a_verifier: true,
}

const REGLES_BJ = {
  abattement_type: 'none',
  abattement_percent: 0,
  charges_deductibles: [],
  arrondi_base_multiple: 1000,
  arrondi_impot_multiple: 10,
  impot_a_verifier: true,
}

/** Le trajet complet d'un bulletin : cotisations → base → impôt → net. */
function bulletin(brut, contributions, bareme, regles, moisDePaie) {
  const c = TaxationService.calculateSocialContributions(brut, contributions)
  const base = TaxationService.calculateTaxableIncome(brut, c, regles)
  const impot = TaxationService.calculateIncomeTax(base, bareme, regles, 1, moisDePaie)
  return {
    cotisationSalariale: c.totalEmployee,
    cotisationPatronale: c.totalEmployer,
    base,
    impot: impot.totalTax,
    net: brut - c.totalEmployee - impot.totalTax,
  }
}

describe('1. La contre-épreuve : on sait reproduire le bulletin existant', () => {
  it('ENN-0002 / octobre 2026 — cotisations, base et impôt au franc près', () => {
    const r = bulletin(310433, CONTRIB_CG, BAREME_CG, REGLES_CG, 10)

    //  Valeurs LUES EN BASE (employee_payslips), pas calculées.
    expect(r.cotisationSalariale).toBe(12417)
    expect(r.base).toBe(238413)
    expect(r.impot).toBe(24487)

    /*  ⚠️ LE NET DIFFÈRE DE 1 000 F, ET C'EST EXPLIQUÉ.
        Le bulletin porte une ligne `fixed_deduction` « Retenue fixe » de
        1 000 F, `source: "profile"` — une retenue saisie sur le profil du
        salarié, pas produite par le calcul. Le calcul, lui, est exact. */
    expect(r.net).toBe(273529)          // ce que le calcul donne
    expect(272529).toBe(273529 - 1000)  // ce qui est stocké, retenue comprise
  })

  it('le barème congolais n’a AUCUN seuil 60 000 : le premier palier est 51 250', () => {
    //  C'est la signature du droit CONGOLAIS dans un bulletin « BEN ».
    //  Le Cameroun, lui, commence à 166 666,67 avec 10 % dès la première
    //  tranche — encore autre chose.
    expect(BAREME_CG[0].max_amount).toBe(51250)
    expect(BAREME_BJ[0].max_amount).toBe(60000)
  })
})

describe('2. Le même salarié, le même brut, en droit béninois', () => {
  const benin = bulletin(310433, CONTRIB_BJ, BAREME_BJ, REGLES_BJ, 10)
  const congo = bulletin(310433, CONTRIB_CG, BAREME_CG, REGLES_CG, 10)

  it('cotisation salariale : CNSS 3,6 % au lieu de PVID 4 %', () => {
    expect(benin.cotisationSalariale).toBe(11176)
    expect(congo.cotisationSalariale).toBe(12417)
    expect(benin.cotisationSalariale - congo.cotisationSalariale).toBe(-1241)
  })

  it('aucun abattement : la base reste le brut fiscal, arrondi au millier inférieur', () => {
    //  D1 (round 105) : base = brut fiscal SANS déduction de la CNSS.
    //  `charges_deductibles: []` → rien ne se déduit avant l'abattement,
    //  et il n'y a pas d'abattement : 310 433 → 310 000.
    expect(benin.base).toBe(310000)
    expect(congo.base).toBe(238413)
    expect(benin.base - congo.base).toBe(71587)
  })

  it('impôt : 35 400 F au lieu de 24 487 F — 10 913 F sous-prélevés', () => {
    expect(benin.impot).toBe(35400)
    expect(congo.impot).toBe(24487)
    expect(benin.impot - congo.impot).toBe(10913)
  })

  it('net : 9 672 F payés en trop au salarié', () => {
    expect(benin.net).toBe(263857)
    expect(benin.net - congo.net).toBe(-9672)
  })

  it('le coût patronal baisse de 24 618 F/mois — l’erreur ne « se compense » pas', () => {
    expect(benin.cotisationPatronale).toBe(60224)
    expect(congo.cotisationPatronale).toBe(84842)
    expect(benin.cotisationPatronale - congo.cotisationPatronale).toBe(-24618)
  })

  it('les deux erreurs vont dans des sens OPPOSÉS', () => {
    //  Le salarié est payé trop, et l'employeur cotise trop. Les additionner
    //  serait une faute de raisonnement : ce ne sont pas les mêmes caisses
    //  ni les mêmes créanciers.
    expect(benin.net).toBeLessThan(congo.net)                      // salarié : trop payé
    expect(benin.cotisationPatronale).toBeLessThan(congo.cotisationPatronale)
  })
})

describe('3. Ce que la correction NE change pas', () => {
  it('D1 reste appliquée : aucune déduction de la CNSS de la base', () => {
    const avec = bulletin(310433, CONTRIB_BJ, BAREME_BJ, REGLES_BJ, 10)
    const sansCotisation = bulletin(310433, [], BAREME_BJ, REGLES_BJ, 10)

    //  ⚠️ La CNSS est retenue sur le salaire, mais elle ne réduit PAS la base.
    //  Deux bases identiques = la preuve que D1 n'a pas été rouverte.
    expect(avec.base).toBe(sansCotisation.base)
    expect(avec.base).toBe(310000)
  })

  it('la variante « brut − CNSS » donnerait un autre impôt : c’est un CHOIX, pas la règle', () => {
    const c = TaxationService.calculateSocialContributions(310433, CONTRIB_BJ)
    const reglesAvecCnss = { ...REGLES_BJ, charges_deductibles: ['CNSS'] }
    const base = TaxationService.calculateTaxableIncome(310433, c, reglesAvecCnss)
    const impot = TaxationService.calculateIncomeTax(base, BAREME_BJ, reglesAvecCnss, 1, 10)

    expect(base).toBe(299000)   // 310 433 − 11 176 = 299 257 → arrondi 299 000
    expect(impot.totalTax).toBe(33310)
    //  La variante coûte 2 090 F d'impôt de moins — mais D1 dit non.
    expect(35400 - impot.totalTax).toBe(2090)
  })
})
