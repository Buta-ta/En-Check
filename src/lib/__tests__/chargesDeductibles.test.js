/**
 * LE SIMULATEUR ÉCRIT DANS LE VOCABULAIRE DE LA PAIE
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * LE DÉFAUT, MESURÉ LE 09/12/2026
 * -------------------------------
 * Le simulateur promet, à l'écran : « Ces choix s'appliquent aux bulletins
 * SUIVANTS. » Or il écrivait la base ITS avec des codes qui N'EXISTENT DANS
 * AUCUNE BASE : `CNSS_SAL`, `AMO_SAL`.
 *
 *   `select distinct contribution_code from enterprise_payroll_contributions`
 *   → ACPE, AT_MP, CAMU, cfce, cnps_employee, cnps_employer, CNSS, crtv,
 *     css_employee, css_employer, fne, FOND_CONS, ipm, PF, PVID, VPS
 *
 * Pas de `CNSS_SAL`. Pas de `AMO_SAL`. Le moteur de paie réelle déduit les
 * charges en comparant `c.code === charge` (taxationService, l. 325-330) :
 * avec `CNSS_SAL`, il ne trouvait RIEN, ne déduisait RIEN, et ne le disait
 * pas. Le salarié payait l'impôt sur une base trop haute.
 *
 * CE QUE CES TESTS TIENNENT
 * -------------------------
 *   1. chaque variante de base ITS se traduit en MOTIFS de codes, jamais en
 *      codes inventés ;
 *   2. le motif trouve les codes réellement utilisés (CNSS, cnps_employee,
 *      css_employee…) sans attraper leurs voisins ;
 *   3. la paie réelle (le moteur qui verse) est le juge : on lui donne les
 *      cotisations d'EN-NOUS et on regarde la base imposable.
 *
 * ⚠️ Ce module ne décide RIEN. La décision D1 (base ITS sur le brut fiscal)
 *    est déjà prise et documentée. Ici, on traduit — c'est tout.
 */

import { describe, it, expect } from 'vitest'
import {
  MOTIFS_CHARGE,
  codesDeductiblesPour,
  estDeductible,
  baseItsVersCharges,
} from '../chargesDeductibles'

/* Les codes réellement présents en base (relevé du 09/12/2026). */
const CODES_CNSS = ['CNSS', 'cnps_employee', 'css_employee']
const CODES_AUTRES = ['VPS', 'PF', 'AT_MP', 'CAMU', 'FOND_CONS', 'ACPE', 'PVID', 'cfce', 'ipm', 'crtv', 'fne']

describe('1. Chaque variante de base ITS se traduit en motifs, jamais en codes inventés', () => {
  it('« brut » ne déduit rien', () => {
    expect(baseItsVersCharges('brut')).toEqual([])
  })

  it('« brut_cnss » vise la CNSS salariale par son motif', () => {
    const charges = baseItsVersCharges('brut_cnss')
    expect(charges).toHaveLength(1)
    expect(charges[0]).toBe(MOTIFS_CHARGE.cnss)
  })

  it('« brut_cnss_amo » vise la CNSS ET l’AMO', () => {
    const charges = baseItsVersCharges('brut_cnss_amo')
    expect(charges).toHaveLength(2)
    expect(charges).toContain(MOTIFS_CHARGE.cnss)
    expect(charges).toContain(MOTIFS_CHARGE.amo)
  })

  it('⚠️ aucun code inventé ne sort : `CNSS_SAL` et `AMO_SAL` ont disparu', () => {
    for (const base of ['brut', 'brut_cnss', 'brut_cnss_amo']) {
      const charges = baseItsVersCharges(base)
      expect(charges).not.toContain('CNSS_SAL')
      expect(charges).not.toContain('AMO_SAL')
    }
  })

  it('une base inconnue ne déduit rien plutôt que d’inventer', () => {
    expect(baseItsVersCharges('n_importe_quoi')).toEqual([])
    expect(baseItsVersCharges(null)).toEqual([])
    expect(baseItsVersCharges(undefined)).toEqual([])
  })
})

describe('2. Le motif trouve les vrais codes, et seulement eux', () => {
  it('le motif CNSS attrape les trois écritures réelles', () => {
    const trouves = CODES_CNSS.filter(c => estDeductible(c, MOTIFS_CHARGE.cnss))
    expect(trouves).toEqual(['CNSS', 'cnps_employee', 'css_employee'])
  })

  it('le motif CNSS n’attrape AUCUN autre code', () => {
    const attrapes = CODES_AUTRES.filter(c => estDeductible(c, MOTIFS_CHARGE.cnss))
    expect(attrapes).toEqual([])
  })

  it('l’AMO ne se confond pas avec la CNSS', () => {
    //  En base béninoise, l'AMO peut arriver sous `AMO_SAL` (calculée par le
    //  moteur), `amo`, ou par la CAMU camerounaise. Elle ne doit jamais être
    //  comptée comme de la CNSS.
    expect(estDeductible('AMO_SAL', MOTIFS_CHARGE.cnss)).toBe(false)
    expect(estDeductible('AMO_SAL', MOTIFS_CHARGE.amo)).toBe(true)
    expect(estDeductible('CAMU', MOTIFS_CHARGE.amo)).toBe(true)
  })

  it('la casse et les tirets ne changent rien', () => {
    expect(estDeductible('cnps-employee', MOTIFS_CHARGE.cnss)).toBe(true)
    expect(estDeductible('Cnss', MOTIFS_CHARGE.cnss)).toBe(true)
  })

  it('codesDeductiblesPour rend la liste réelle, pas le motif', () => {
    expect(codesDeductiblesPour(CODES_CNSS, baseItsVersCharges('brut_cnss')))
      .toEqual(['CNSS', 'cnps_employee', 'css_employee'])
  })
})

describe('3. La paie réelle est le juge : elle déduit enfin', () => {
  /* On rejoue la boucle EXACTE de `TaxationService.calculateTaxableIncome`,
     avec les cotisations telles qu'elles sortent de la base. */
  const baseImposable = (brut, cotisations, charges) => {
    let base = brut
    for (const charge of charges) {
      const c = cotisations.find(x => x.code === charge)
      if (c) base -= c.amount
    }
    return base
  }

  const brut = 310433
  const cotisationsEnNous = [
    { code: 'CNSS', amount: 11176 },   // 3,6 % du brut
    { code: 'VPS', amount: 0 },
  ]

  it('AVANT (codes inventés) : la CNSS restait dans la base — le défaut mesuré', () => {
    const base = baseImposable(brut, cotisationsEnNous, ['CNSS_SAL'])
    expect(base).toBe(brut) // rien déduit, et personne ne le disait
  })

  it('APRÈS (codes réels) : la CNSS sort de la base', () => {
    const charges = codesDeductiblesPour(cotisationsEnNous.map(c => c.code), baseItsVersCharges('brut_cnss'))
    const base = baseImposable(brut, cotisationsEnNous, charges)
    expect(base).toBe(brut - 11176)
  })

  it('« brut » (la décision D1) ne déduit toujours RIEN', () => {
    const charges = codesDeductiblesPour(cotisationsEnNous.map(c => c.code), baseItsVersCharges('brut'))
    expect(baseImposable(brut, cotisationsEnNous, charges)).toBe(brut)
  })

  it('la CAMU camerounaise n’est pas happée par une base « brut_cnss »', () => {
    const cotisationsCg = [{ code: 'PVID', amount: 12417 }, { code: 'CAMU', amount: 14125 }]
    const charges = codesDeductiblesPour(cotisationsCg.map(c => c.code), baseItsVersCharges('brut_cnss'))
    expect(charges).toEqual([])
  })
})

describe('4. Contre-épreuve', () => {
  it('aucune liste vide ne produit un motif', () => {
    expect(codesDeductiblesPour([], baseItsVersCharges('brut_cnss'))).toEqual([])
    expect(codesDeductiblesPour(null, baseItsVersCharges('brut_cnss'))).toEqual([])
  })

  it('un motif ne rend jamais un code qui n’existe pas', () => {
    const charges = codesDeductiblesPour(['VPS', 'PF'], baseItsVersCharges('brut_cnss'))
    expect(charges).toEqual([]) // VPS et PF ne sont pas de la CNSS salariale
  })
})
