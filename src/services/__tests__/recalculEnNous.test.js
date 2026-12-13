// ═══════════════════════════════════════════════════════════════════════════
// 🧮 LE RECALCUL D'EN-NOUS, AVEC LE VRAI MOTEUR
//
// Ces chiffres ne sont pas des estimations : ils sortent de
// `TaxationService.calculateIncomeTax`, le même code que la paie réelle,
// alimenté par la configuration BÉNIN lue en base le 10/12/2026.
//
// ⚠️ CE QUE CE FICHIER N'EST PAS : un recalcul de bulletins. Il ne touche à
//    aucune donnée. Il fige les montants pour que la décision de rectifier
//    repose sur un chiffre qu'on peut rejouer, et non sur un calcul de tête.
//
// MESURE DU 10/12/2026, BULLETINS VIVANTS D'EN-NOUS
// ───────────────────────────────────────────────────────────────────────────
//   avril   BAYLE      53 533 brut, 3 000 de cotisation   → impôt 0
//   avril   BIYOKILA  264 791 brut, 3 000 de cotisation   → 16 806 retenus
//   octobre BIYOKILA  310 433 brut, 12 417 de cotisation  → 24 487 retenus
// ═══════════════════════════════════════════════════════════════════════════

import { it, expect, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
  supabaseEmployee: { from: vi.fn() },
  default: { from: vi.fn() },
}))

const { default: TaxationService } = await import('../taxationService')

//  Configuration BÉNIN telle qu'elle est en base (countries_payroll_config BJ).
//  ⚠️ `abattement_type: 'none'` et `charges_deductibles: []` : le Bénin
//     n'accorde AUCUN abattement forfaitaire. C'est précisément ce que les
//     bulletins d'avril (10 %) et d'octobre (20 %) ont ignoré.
const REGLES_BJ = {
  custom_rules: [], max_abattement: null, abattement_type: 'none', taux_a_verifier: false,
  abattement_fixed: 0, impot_a_verifier: false, abattement_percent: 0, min_taxable_income: 0,
  charges_deductibles: [], redevance_mensuelle: { 3: 1000, 6: 3000, seuil_6: 60000 },
  arrondi_base_multiple: 1000, arrondi_impot_multiple: 10, tax_calculation_method: 'progressive',
}

const TRANCHES_BJ = [
  { tax_rate: 0, max_amount: 60000, min_amount: 0, bracket_name: "Jusqu'à 60 000", bracket_order: 1, fixed_deduction: 0 },
  { tax_rate: 10, max_amount: 150000, min_amount: 60000, bracket_name: '60 001 à 150 000', bracket_order: 2, fixed_deduction: 0 },
  { tax_rate: 15, max_amount: 250000, min_amount: 150000, bracket_name: '150 001 à 250 000', bracket_order: 3, fixed_deduction: 0 },
  { tax_rate: 19, max_amount: 500000, min_amount: 250000, bracket_name: '250 001 à 500 000', bracket_order: 4, fixed_deduction: 0 },
  { tax_rate: 30, max_amount: null, min_amount: 500000, bracket_name: '500 001 à 1 000 000', bracket_order: 5, fixed_deduction: 0 },
]

/**
 * Le calcul tel que le moteur le fait : arrondi de base, puis barème.
 *
 * ⚠️ DEUX ARRONDIS QUE J'AVAIS OUBLIÉS, ET QUI CHANGENT LE CHIFFRE.
 *    `arrondi_base_multiple: 1000` fait passer 264 791 à 264 000, et
 *    `arrondi_impot_multiple: 10` arrondit l'impôt. Un calcul « à la main »
 *    qui les ignore se trompe de plusieurs centaines de francs — et c'est
 *    exactement ce que j'ai fait deux fois avant de lire le moteur.
 *
 * ⚠️ ET LA COTISATION N'EST PAS DÉDUITE : `charges_deductibles` est VIDE
 *    dans la configuration béninoise. Déduire 3 000 ou 9 532 de CNSS donne
 *    la MÊME assiette arrondie (264 000). Ce n'est pas une erreur du moteur,
 *    c'est la règle du pays — et ça simplifie la décision : l'assiette ne
 *    dépend que du brut.
 */
const calculer = (brut, mois) => {
  const imposable = TaxationService.calculateTaxableIncome(
    brut,
    { employee: [] },
    REGLES_BJ,
  )
  const impot = TaxationService.calculateIncomeTax(imposable, TRANCHES_BJ, REGLES_BJ, 1, mois)
  return { imposable, impot: impot.totalTax, details: impot.details }
}

it('AVRIL — BIYOKILA : 16 806 retenus, le Bénin demande 26 660', () => {
  //  Le bulletin d'avril appliquait un abattement de 10 % SUR une assiette
  //  de 235 612, puis un barème maison à une tranche de 50 %.
  const { imposable, impot, details } = calculer(264791, 4)
  expect(imposable).toBe(264000)
  expect(impot).toBe(26660)
  //  Quatre tranches béninoises, contre UNE au bulletin.
  expect(details.map(d => d.rate)).toEqual([0, 10, 15, 19])
})

it('AVRIL — l’écart est de 9 854 F sur un seul bulletin', () => {
  const { impot } = calculer(264791, 4)
  expect(impot - 16806).toBe(9854)
})

it('OCTOBRE — BIYOKILA : 24 487 retenus, le Bénin demande 35 400', () => {
  const { imposable, impot } = calculer(310433, 10)
  expect(imposable).toBe(310000)
  expect(impot).toBe(35400)
  expect(impot - 24487).toBe(10913)
})

it('AVRIL — BAYLE : 53 533 de brut, impôt nul au barème béninois', () => {
  //  Assiette arrondie 53 000, sous les 60 000 de la première tranche à 0 %.
  //  Le bulletin avait raison, par accident : il appliquait un autre barème.
  const { imposable, impot } = calculer(53533, 4)
  expect(imposable).toBe(53000)
  expect(impot).toBe(0)
})

it('les cotisations d’avril portaient sur une base de 15 000, pas sur le brut', () => {
  //  ⚠️ 3 000 / 264 791 = 1,13 %, quand le Bénin demande 3,6 % sur le brut.
  //     Le taux de 20 % ne s'appliquait qu'aux 15 000 premiers francs.
  expect(3000 / 264791).toBeLessThan(0.036)
  expect(Math.round(264791 * 0.036)).toBe(9532)
})

it('la cotisation ne change pas l’assiette béninoise — et c’est la règle du pays', () => {
  //  ⚠️ Documenter ceci évite de « corriger » plus tard un comportement qui
  //     est voulu : `charges_deductibles` est vide pour le Bénin.
  const sans = TaxationService.calculateTaxableIncome(264791, { employee: [] }, REGLES_BJ)
  const avec = TaxationService.calculateTaxableIncome(
    264791, { employee: [{ code: 'CNSS', amount: 9532 }] }, REGLES_BJ,
  )
  expect(avec).toBe(sans)
})

it('les cotisations d’avril étaient calculées sur une base de 15 000, pas sur le brut', () => {
  //  ⚠️ 3 000 / 264 791 = 1,13 %, quand le Bénin demande 3,6 % sur le brut.
  //     Le taux de 20 % ne s'appliquait qu'aux 15 000 premiers francs.
  const tauxEffectif = 3000 / 264791
  expect(tauxEffectif).toBeLessThan(0.036)
  //  Ce que la CNSS béninoise aurait dû recevoir du salarié :
  expect(Math.round(264791 * 0.036)).toBe(9532)
})
