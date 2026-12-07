import { describe, it, expect } from 'vitest'
import TaxationService from '../taxationService'

/**
 * Les trois règles béninoises que le moteur ne savait pas exprimer.
 *
 * Chacune a été ajoutée le 24/10/2026, après que le fiscaliste eut tranché.
 * Le jour où le praticien local confirmera, ces tests serviront de preuve :
 * voilà exactement ce que le logiciel calcule.
 *
 * ⚠️ Rien n'est codé en dur dans le moteur. Les trois règles se lisent dans
 *    `calculation_rules` du pays. Ces tests le vérifient en passant une
 *    config à la main : une entreprise d'un autre pays n'hérite de rien.
 */

const BENIN = {
  abattement_type: 'none',
  charges_deductibles: [],
  situation_famille: { type: 'aucun' },
  tax_calculation_method: 'progressive',
  // règle 1 : base arrondie au millier inférieur (CGI art. 514 §4)
  arrondi_base_multiple: 1000,
  // règle 2 : impôt arrondi à la dizaine la plus proche (CGI art. 514 §5)
  arrondi_impot_multiple: 10,
  // règle 3 : redevance ORTB — mars 1 000, juin 3 000, exonérée ≤ 60 000 en juin
  redevance_mensuelle: { 3: 1000, 6: 3000, seuil_6: 60000 },
}

const BAREME = [
  { bracket_order: 1, min_amount: 0, max_amount: 60000, tax_rate: 0 },
  { bracket_order: 2, min_amount: 60000, max_amount: 150000, tax_rate: 10 },
  { bracket_order: 3, min_amount: 150000, max_amount: 250000, tax_rate: 15 },
  { bracket_order: 4, min_amount: 250000, max_amount: 500000, tax_rate: 19 },
  { bracket_order: 5, min_amount: 500000, max_amount: null, tax_rate: 30 },
]

const impotDe = (brut, mois = 0, rules = BENIN) => {
  const contribs = TaxationService.calculateSocialContributions(brut, [])
  const base = TaxationService.calculateTaxableIncome(brut, contribs, rules)
  const r = TaxationService.calculateIncomeTax(base, BAREME, rules, 1, mois)
  return { base, ...r }
}

describe('Règle 1 — base imposable arrondie au millier inférieur', () => {
  it('239 673,74 F s’impose sur 239 000 F, pas sur 239 674 F', () => {
    const { base } = impotDe(239673.74)
    expect(base).toBe(239000)
  })

  it('l’arrondi n’est pas systématiquement à la baisse du résultat final', () => {
    // Une base plus BASSE donne un impôt plus bas — c'est le sens de la règle.
    const avec = impotDe(239673.74).totalTax
    const sans = TaxationService.calculateIncomeTax(
      239674, BAREME, { ...BENIN, arrondi_base_multiple: 0 }, 1, 0,
    ).totalTax
    expect(avec).toBeLessThan(sans)
  })

  it('un pays SANS cette règle n’arrondit pas — rien n’est codé en dur', () => {
    const { base } = impotDe(239673.74, 0, { ...BENIN, arrondi_base_multiple: 0 })
    expect(base).toBe(239674)
  })
})

describe('Règle 2 — impôt arrondi à la dizaine', () => {
  it('mars 2026, 239 673,74 F : 22 350 F', () => {
    expect(impotDe(239673.74, 3).totalTax).toBe(23350)
  })

  it('avril 2026, 264 791 F : 26 660 F', () => {
    expect(impotDe(264791, 4).totalTax).toBe(26660)
  })

  it('le montant exigible est toujours un multiple de 10', () => {
    for (const brut of [61234, 98765, 145678, 333333, 777777, 1234567]) {
      expect(impotDe(brut, 0).totalTax % 10).toBe(0)
    }
  })

  it('un pays SANS cette règle n’arrondit pas', () => {
    // ⚠️ PIÈGE ARITHMÉTIQUE, mesuré : dès que la BASE est arrondie au
    //   millier, l'impôt tombe TOUJOURS sur un multiple de 10 (0,15 × 1 000
    //   et 0,19 × 1 000 sont des multiples de 10). L'arrondi à la dizaine
    //   ne change alors presque jamais rien.
    //   👉 Pour prouver que la règle existe, il faut donc retirer LES DEUX.
    const sansRegle = { ...BENIN, arrondi_base_multiple: 0, arrondi_impot_multiple: 0 }
    const r = impotDe(239673.74, 0, sansRegle)
    expect(r.totalTax % 10).not.toBe(0)
  })
})

describe('Règle 3 — redevance ORTB selon le mois de PAIE', () => {
  it('ajoute 1 000 F en mars', () => {
    const r = impotDe(239673.74, 3)
    expect(r.redevance_fixe).toBe(1000)
    expect(r.totalTax).toBe(23350) // 22 350 de barème + 1 000
  })

  it('ajoute 3 000 F en juin au-dessus du seuil', () => {
    const r = impotDe(239673.74, 6)
    expect(r.redevance_fixe).toBe(3000)
  })

  it('n’ajoute RIEN en juin sous le seuil de 60 000 F', () => {
    // ⚠️ Le seuil vaut pour JUIN seulement. Le confondre avec mars ferait
    //   perdre 1 000 F de recette sur chaque bulletin de mars.
    expect(impotDe(55000, 6).redevance_fixe).toBeUndefined()
  })

  it('l’applique quand même en MARS sous 60 000 F — le seuil ne vaut qu’en juin', () => {
    const r = impotDe(55000, 3)
    expect(r.redevance_fixe).toBe(1000)
  })

  it('n’ajoute rien les autres mois', () => {
    for (const mois of [1, 2, 4, 5, 7, 8, 9, 10, 11, 12]) {
      expect(impotDe(239673.74, mois).redevance_fixe).toBeUndefined()
    }
  })

  it('n’ajoute rien sur un bulletin à 0 F de brut', () => {
    // ⭐ Sans salaire, il n'y a rien sur quoi prélever.
    expect(impotDe(0, 3).redevance_fixe).toBeUndefined()
  })

  it('sans mois transmis, aucune redevance — le défaut est sûr', () => {
    expect(impotDe(239673.74, 0).redevance_fixe).toBeUndefined()
  })
})

describe('Portée — aucune règle béninoise ne fuit vers un autre pays', () => {
  it('un pays sans config de redevance n’en produit aucune', () => {
    const congo = {
      abattement_type: 'percentage',
      abattement_percent: 20,
      charges_deductibles: ['PVID'],
      situation_famille: { type: 'parts' },
    }
    const r = impotDe(239673.74, 3, congo)
    expect(r.redevance_fixe).toBeUndefined()
    expect(r.base).toBeLessThan(239673.74) // l'abattement congolais s'applique
  })
})
