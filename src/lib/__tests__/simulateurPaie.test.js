/**
 * TESTS DU SIMULATEUR — écrits AVANT l'interface.
 *
 * Les valeurs attendues ici sont calculées à la main et vérifiées
 * indépendamment du moteur. Si le moteur les contredit, c'est le moteur
 * qui a tort — ou moi, mais l'un des deux doit céder.
 */

import { describe, it, expect } from 'vitest'
import {
  VARIANTES_BENIN,
  BAREME_6_TRANCHES,
  choixParDefaut,
  reglesEffectives,
  cotisationsEffectives,
  calculerBulletin,
  amoCalculeeDepuis,
  ventilerPatronal,
  mesurerEcart,
  expliquerEcart,
  tauxRisquesValide,
  varianteRecommandee,
  libelleVariante,
  MESSAGE_RISQUES_MANQUANT,
} from '../simulateurPaie'
import TaxationService from '../../services/taxationService'

// ── La configuration béninoise réelle, telle qu'elle est en base ───────────
const BAREME_BENIN = [
  { bracket_name: '0 – 60 000', min_amount: 0, max_amount: 60000, tax_rate: 0, bracket_order: 1 },
  { bracket_name: '60 000 – 150 000', min_amount: 60000, max_amount: 150000, tax_rate: 10, bracket_order: 2 },
  { bracket_name: '150 000 – 250 000', min_amount: 150000, max_amount: 250000, tax_rate: 15, bracket_order: 3 },
  { bracket_name: '250 000 – 500 000', min_amount: 250000, max_amount: 500000, tax_rate: 19, bracket_order: 4 },
  { bracket_name: '500 000 et +', min_amount: 500000, max_amount: null, tax_rate: 30, bracket_order: 5 },
]

const COTISATIONS_BENIN = [
  {
    contribution_code: 'CNSS_SAL', contribution_name: 'CNSS — retraite salarié',
    paid_by: 'employee', calculation_method: 'percentage',
    rate_employee: 3.6, rate_employer: 0, fixed_amount: 0,
    calculation_base: 'gross_salary',
  },
  {
    contribution_code: 'CNSS_RETRAITE_PAT', contribution_name: 'CNSS — retraite employeur',
    paid_by: 'employer', calculation_method: 'percentage',
    rate_employee: 0, rate_employer: 6.4, fixed_amount: 0,
    calculation_base: 'gross_salary',
  },
  {
    contribution_code: 'CNSS_FAMILLE', contribution_name: 'CNSS — prestations familiales',
    paid_by: 'employer', calculation_method: 'percentage',
    rate_employee: 0, rate_employer: 9, fixed_amount: 0,
    calculation_base: 'gross_salary',
  },
  {
    contribution_code: 'VPS', contribution_name: 'Versement patronal sur salaires',
    paid_by: 'employer', calculation_method: 'percentage',
    rate_employee: 0, rate_employer: 4, fixed_amount: 0,
    calculation_base: 'gross_salary',
  },
]

const REGLES_BENIN = {
  abattement_type: 'none',
  charges_deductibles: [],
  arrondi_base_multiple: 1000,
  arrondi_impot_multiple: 10,
  redevance_mensuelle: { 3: 1000, 6: 3000, seuil_6: 60000 },
}

const CONFIG = {
  contributions: COTISATIONS_BENIN,
  taxBrackets: BAREME_BENIN,
  calculationRules: REGLES_BENIN,
}

const CHOIX = choixParDefaut()

const simuler = (brut, mois, extra = {}) =>
  calculerBulletin({ brut, mois, choix: CHOIX, config: CONFIG, tauxRisques: 1, ...extra })

// ═══════════════════════════════════════════════════════════════════════════

describe('1. Choix par défaut et variantes', () => {
  it('la recommandation est le CGI : 5 tranches, brut, VPS 4 %', () => {
    expect(varianteRecommandee('its_tranches')).toBe('5')
    expect(varianteRecommandee('its_base')).toBe('brut')
    expect(varianteRecommandee('vps_taux')).toBe('4')
  })

  it('les choix par défaut ne sont PAS marqués comme choisis', () => {
    const c = choixParDefaut()
    expect(c.its_tranches.choisi).toBe(false)
    expect(c.its_tranches.etat).toBe('sourcee')
  })

  it('toute variante recommandée porte une source', () => {
    for (const cle of Object.keys(VARIANTES_BENIN)) {
      for (const v of VARIANTES_BENIN[cle]) {
        if (v.recommandee) {
          expect(v.source, `source manquante sur ${cle}/${v.valeur}`).toBeTruthy()
          expect(v.etat).toBe('sourcee')
        }
      }
    }
  })

  it('le barème à 6 tranches a bien 40 % au-delà de 1 000 000 F', () => {
    const derniere = BAREME_6_TRANCHES[BAREME_6_TRANCHES.length - 1]
    expect(derniere.min_amount).toBe(1000000)
    expect(derniere.max_amount).toBeNull()
    expect(derniere.tax_rate).toBe(40)
  })

  it('libelleVariante rend le libellé court', () => {
    expect(libelleVariante('its_tranches', '6')).toBe('6 tranches (40 %)')
  })
})

describe('2. Les 5 bulletins réels — au franc près', () => {
  // ⚠️ Ces valeurs viennent de la recette d'EN-NOUS, recalculées par un
  //    script indépendant du moteur. Si l'une casse, c'est une régression.

  it('mars — BIYOKILA 239 673,74 → net 207 695,74', () => {
    const b = simuler(239673.74, 3)
    expect(b.bloque).toBe(false)
    expect(b.impot).toBe(22350)
    expect(b.redevance).toBe(1000)
    expect(b.retentuesSalarie ?? b.retenuesSalarie).toBe(8628)
    expect(b.net).toBe(207695.74)
  })

  it('mars — lula 35 031,73 → ITS 0 mais ORTB 1 000', () => {
    const b = simuler(35031.73, 3)
    expect(b.impot).toBe(0)
    expect(b.redevance).toBe(1000)
    expect(b.net).toBe(32770.73)
  })

  it('avril — BIYOKILA 264 791 → net 228 599,00, pas d’ORTB', () => {
    const b = simuler(264791, 4)
    expect(b.impot).toBe(26660)
    expect(b.redevance).toBe(0)
    expect(b.net).toBe(228599)
  })

  it('avril — BAYLE 53 533 → ITS 0, ORTB 0', () => {
    const b = simuler(53533, 4)
    expect(b.impot).toBe(0)
    expect(b.redevance).toBe(0)
    expect(b.net).toBe(51606)
  })

  it('octobre — BIYOKILA 310 433 → net 263 857,00', () => {
    const b = simuler(310433, 10)
    expect(b.impot).toBe(35400)
    expect(b.net).toBe(263857)
  })
})

describe('3. La redevance ORTB — le manque le plus grave de l’aperçu existant', () => {
  it('mars produit 1 000 F même sans impôt', () => {
    expect(simuler(35031.73, 3).redevance).toBe(1000)
  })

  it('avril ne produit rien', () => {
    expect(simuler(35031.73, 4).redevance).toBe(0)
  })

  it('juin produit 3 000 F au-dessus de 60 000 F imposables', () => {
    expect(simuler(150000, 6).redevance).toBe(3000)
  })

  it('juin est exonéré à 60 000 F imposables', () => {
    expect(simuler(60000, 6).redevance).toBe(0)
  })

  it('PIÈGE : 60 001 F en juin → assiette 60 000 → redevance NON due', () => {
    // Le seuil porte sur l'assiette ARRONDIE, pas sur le brut.
    const b = simuler(60001, 6)
    expect(b.assiette).toBe(60000)
    expect(b.redevance).toBe(0)
  })

  it('le mois de travail n’est pas le mois de paie : sans mois, pas de redevance', () => {
    expect(simuler(239673.74, 0).redevance).toBe(0)
    expect(simuler(239673.74, null).redevance).toBe(0)
  })

  it('totalImpot inclut la redevance, impot ne l’inclut pas', () => {
    const b = simuler(239673.74, 3)
    expect(b.totalImpot).toBe(b.impot + b.redevance)
    expect(b.impot).toBe(22350)
    expect(b.totalImpot).toBe(23350)
  })
})

describe('4. L’équivalence des deux barèmes — mesurée', () => {
  const itsAvec = (brut, choix) => {
    const a = Math.floor(Math.round(brut) / 1000) * 1000
    const bareme = choix === '6' ? BAREME_6_TRANCHES : BAREME_BENIN
    return TaxationService.calculateIncomeTax(a, bareme, {}, 1, 0).totalTax
  }

  it('identique à 310 433 F', () => {
    expect(itsAvec(310433, '6')).toBe(itsAvec(310433, '5'))
  })

  it('identique à 500 000 F', () => {
    expect(itsAvec(500000, '6')).toBe(itsAvec(500000, '5'))
  })

  it('identique à 1 000 000 F — la borne exacte', () => {
    expect(itsAvec(1000000, '6')).toBe(itsAvec(1000000, '5'))
    expect(itsAvec(1000000, '5')).toBe(221500)
  })

  it('+50 000 F à 1 500 000 F', () => {
    expect(itsAvec(1500000, '5')).toBe(371500)
    expect(itsAvec(1500000, '6')).toBe(421500)
  })

  it('+150 000 F à 2 500 000 F', () => {
    expect(itsAvec(2500000, '6') - itsAvec(2500000, '5')).toBe(150000)
  })
})

describe('5. L’écart affiché — l’exigence centrale', () => {
  it('6 tranches : écart nul à 310 433, avec l’explication', () => {
    const choix6 = { ...CHOIX, its_tranches: { valeur: '6', etat: 'usage', choisi: true } }
    const r = mesurerEcart(
      { brut: 310433, mois: 3, config: CONFIG, tauxRisques: 1 },
      choix6,
    )
    expect(r.ecartIts).toBe(0)
    expect(r.message).toContain('1 000 000')
  })

  it('6 tranches : +50 000 F d’impôt à 1 500 000', () => {
    const choix6 = { ...CHOIX, its_tranches: { valeur: '6', etat: 'usage', choisi: true } }
    const r = mesurerEcart(
      { brut: 1500000, mois: 4, config: CONFIG, tauxRisques: 1 },
      choix6,
    )
    expect(r.ecartIts).toBe(50000)
  })

  it('base brut − CNSS : −1 200 F d’impôt à 239 673,74', () => {
    const choixCnss = { ...CHOIX, its_base: { valeur: 'brut_cnss', etat: 'usage', choisi: true } }
    const r = mesurerEcart(
      { brut: 239673.74, mois: 4, config: CONFIG, tauxRisques: 1 },
      choixCnss,
    )
    expect(r.ecartIts).toBe(-1200)
  })

  it('VPS 2 % : −4 794 F de coût employeur à 239 673,74 (arrondi au franc)', () => {
    // ⚠️ Le moteur arrondit CHAQUE cotisation au franc AVANT de sommer :
    //    4 % de 239 673,74 = 9 586,95 -> 9 587 ; 2 % -> 4 793. Écart = 4 794.
    const choix2 = { ...CHOIX, vps_taux: { valeur: '2', etat: 'sourcee', choisi: true } }
    const r = mesurerEcart(
      { brut: 239673.74, mois: 4, config: CONFIG, tauxRisques: 1 },
      choix2,
    )
    expect(r.ecartCout).toBe(-4794)
    expect(r.ecartIts).toBe(0) // le VPS ne touche pas l'impôt du salarié
  })

  it('expliquerEcart prévient quand l’écart est faible mais instable', () => {
    const msg = expliquerEcart(40, 239000, ['its_base'])
    expect(msg).toContain('arrondi')
  })

  it('expliquerEcart ne dit rien quand aucun choix ne diffère', () => {
    expect(expliquerEcart(0, 200000, [])).toBeNull()
  })
})

describe('6. Le taux de risques — il bloque, il ne se devine pas', () => {
  it('un taux valide est accepté entre 1 et 4', () => {
    expect(tauxRisquesValide(1)).toBe(true)
    expect(tauxRisquesValide(2.5)).toBe(true)
    expect(tauxRisquesValide(4)).toBe(true)
  })

  it('null, 0 et 5 sont refusés', () => {
    expect(tauxRisquesValide(null)).toBe(false)
    expect(tauxRisquesValide(0)).toBe(false)   // 0 n'est pas un taux : on paie toujours ≥ 1 %
    expect(tauxRisquesValide(5)).toBe(false)
    expect(tauxRisquesValide(undefined)).toBe(false)
  })

  it('sans taux, la ventilation SIGNALE le manque', () => {
    const b = simuler(239673.74, 4, { tauxRisques: null })
    expect(b.ventilation.risquesNonRenseigne).toBe(true)
    expect(b.ventilation.risques).toBe(0)
  })

  it('avec 1 %, la ventilation chiffre les risques', () => {
    const b = simuler(239673.74, 4, { tauxRisques: 1 })
    expect(b.ventilation.risquesNonRenseigne).toBe(false)
    expect(b.ventilation.risques).toBe(2397)
  })

  it('le message de blocage cite la CNSS et la fourchette', () => {
    expect(MESSAGE_RISQUES_MANQUANT).toContain('CNSS')
    expect(MESSAGE_RISQUES_MANQUANT).toContain('1 %')
    expect(MESSAGE_RISQUES_MANQUANT).toContain('4 %')
  })
})

describe('7. La ventilation patronale — ce qu’une ligne agrégée cache', () => {
  it('sépare retraite, prestations familiales, VPS et risques', () => {
    const b = simuler(300000, 4, { tauxRisques: 1 })
    expect(b.ventilation.retraite).toBe(19200)          // 6,4 %
    expect(b.ventilation.prestationsFamiliales).toBe(27000) // 9 %
    expect(b.ventilation.risques).toBe(3000)            // 1 %
    expect(b.ventilation.vps).toBe(12000)               // 4 %
  })

  it('la somme des postes égale le total patronal, estimation incluse', () => {
    const b = simuler(300000, 4, { tauxRisques: 2.5 })
    const v = b.ventilation
    const somme = v.retraite + v.prestationsFamiliales + v.risques + v.vps + v.amo + v.autres
    // ⚠️ Le moteur ne connaît pas la cotisation « risques » : son total
    //    patronal (6,4 + 9 + 4 = 19,4 %) ne la contient pas. La ventilation
    //    l'AJOUTE, donc elle est plus élevée — et c'est elle qui a raison.
    expect(somme).toBe(b.totalPatronal)
    expect(b.totalPatronal - b.social.totalEmployer).toBe(v.risquesSansCotisation)
  })

  it('un taux plus élevé change le coût employeur, pas l’impôt du salarié', () => {
    const a = simuler(300000, 4, { tauxRisques: 1 })
    const b = simuler(300000, 4, { tauxRisques: 4 })
    expect(b.coutEmployeur - a.coutEmployeur).toBe(9000) // 3 % de 300 000
    expect(a.impot).toBe(b.impot)
    expect(a.net).toBe(b.net)
  })

  it('le coût employeur inclut bien l’estimation des risques', () => {
    const b = simuler(300000, 4, { tauxRisques: 2 })
    // 19,4 % du brut par les cotisations + 2 % de risques estimés
    expect(b.social.totalEmployer).toBe(58200)
    expect(b.coutEmployeur).toBe(300000 + 58200 + 6000)
  })
})

describe('8. Le VPS n’est jamais retenu sur le salaire', () => {
  it('le net ne baisse pas quand le VPS monte', () => {
    const a = calculerBulletin({
      brut: 300000, mois: 4, config: CONFIG, tauxRisques: 1,
      choix: { ...CHOIX, vps_taux: { valeur: '2', choisi: true } },
    })
    const b = calculerBulletin({
      brut: 300000, mois: 4, config: CONFIG, tauxRisques: 1,
      choix: { ...CHOIX, vps_taux: { valeur: '4', choisi: true } },
    })
    expect(b.net).toBe(a.net)
    expect(b.coutEmployeur - a.coutEmployeur).toBe(6000)
  })

  it('même une cotisation VPS saisie avec un taux salarié est neutralisée', () => {
    const piege = {
      ...CONFIG,
      contributions: COTISATIONS_BENIN.map(c =>
        c.contribution_code === 'VPS' ? { ...c, rate_employee: 4, paid_by: 'both' } : c),
    }
    const b = calculerBulletin({ brut: 300000, mois: 4, config: piege, choix: CHOIX, tauxRisques: 1 })
    const vpsSalarie = (b.social.employee || []).find(x => String(x.code).includes('VPS'))
    expect(vpsSalarie).toBeUndefined()
  })
})

describe('9. L’AMO', () => {
  it('16 000 F/an → 1 333 F/mois, 80 % employeur', () => {
    const a = amoCalculeeDepuis({ prime_annuelle: 16000, part_employeur_pct: 80 })
    expect(a.mensuelle).toBeCloseTo(1333.33, 2)
    expect(a.part_employeur_mensuelle).toBe(1067)
    expect(a.part_salariale_mensuelle).toBe(267)
  })

  it('20 % de la prime est retenu sur le salaire', () => {
    // ⚠️ En AVRIL : pas d'ORTB. Le 207 428,74 F de la maquette était un
    //    bulletin de MARS (avec 1 000 F d'ORTB) — ne pas confondre les mois.
    const avril = calculerBulletin({
      brut: 239673.74, mois: 4, config: CONFIG, choix: CHOIX, tauxRisques: 1,
      amo: { prime_annuelle: 16000, part_employeur_pct: 80 },
    })
    expect(avril.amo.part_salariale_mensuelle).toBe(267)
    const amoSal = (avril.social.employee || []).find(x => String(x.code) === 'AMO_SAL')
    expect(amoSal.amount).toBe(267)
    expect(avril.net).toBe(208428.74) // 239 673,74 − 8 628 − 22 350 − 267

    const mars = calculerBulletin({
      brut: 239673.74, mois: 3, config: CONFIG, choix: CHOIX, tauxRisques: 1,
      amo: { prime_annuelle: 16000, part_employeur_pct: 80 },
    })
    expect(mars.net).toBe(207428.74) // ... − 1 000 d'ORTB
  })

  it('sans prime connue, aucune ligne AMO n’est inventée', () => {
    const b = simuler(239673.74, 4)
    expect(b.amo).toBeNull()
    expect((b.social.employee || []).find(x => String(x.code) === 'AMO_SAL')).toBeUndefined()
  })

  it('la prime réelle du contrat prime sur le tarif de référence', () => {
    const a = amoCalculeeDepuis({ prime_annuelle: 60000, part_employeur_pct: 80 })
    expect(a.mensuelle).toBe(5000)
    expect(a.part_employeur_mensuelle).toBe(4000)
  })
})

describe('10. Robustesse — aucun calcul silencieux', () => {
  it('un brut nul ou négatif est refusé, pas mis à zéro', () => {
    expect(calculerBulletin({ brut: 0, mois: 4, config: CONFIG, choix: CHOIX }).bloque).toBe(true)
    expect(calculerBulletin({ brut: -5, mois: 4, config: CONFIG, choix: CHOIX }).bloque).toBe(true)
    expect(calculerBulletin({ brut: 'abc', mois: 4, config: CONFIG, choix: CHOIX }).bloque).toBe(true)
  })

  it('un mois invalide (13, -1, texte) ne produit pas de redevance', () => {
    for (const m of [13, -1, 'mars', 2.5]) {
      expect(simuler(239673.74, m).redevance).toBe(0)
    }
  })

  it('les cotisations d’origine ne sont jamais modifiées', () => {
    const avant = JSON.stringify(CONFIG.contributions)
    calculerBulletin({
      brut: 300000, mois: 4, config: CONFIG, tauxRisques: 1,
      choix: { ...CHOIX, vps_taux: { valeur: '2', choisi: true } },
    })
    expect(JSON.stringify(CONFIG.contributions)).toBe(avant)
  })

  it('les règles d’origine ne sont jamais modifiées', () => {
    const avant = JSON.stringify(REGLES_BENIN)
    reglesEffectives(REGLES_BENIN, {
      ...CHOIX,
      its_base: { valeur: 'brut_cnss', choisi: true },
    }, 2)
    expect(JSON.stringify(REGLES_BENIN)).toBe(avant)
  })

  it('sans barème du tout, le drapeau impot_a_verifier est levé', () => {
    const b = calculerBulletin({
      brut: 150000, mois: 4, choix: CHOIX, tauxRisques: 1,
      config: { ...CONFIG, taxBrackets: [] },
    })
    expect(b.impot_a_verifier).toBe(true)
  })
})

describe('11. Contre-épreuve — ce que le simulateur empêche', () => {
  it('un taux de risques à 4 % coûte 648 000 F/an de plus qu’à 1 % sur 21,6 M', () => {
    // ⚠️ 3 % de 21 600 000 = 648 000. Le 864 000 du plan était faux :
    //    il venait de 4 % × 21,6 M, sans retirer le 1 % de départ.
    const masse = 6 * 300000 * 12
    expect(Math.round(((4 - 1) / 100) * masse)).toBe(648000)
    expect(Math.round((4 / 100) * masse)).toBe(864000) // l'écart BRUT avec 0 %, lui
  })

  it('l’amende AMO (1,2 M) est cinq fois la part employeur annuelle (240 000)', () => {
    const amo = amoCalculeeDepuis({ prime_annuelle: 300000, part_employeur_pct: 80 })
    expect(Math.round(amo.part_employeur_mensuelle * 12)).toBe(240000)
    expect(1200000 / 240000).toBe(5)
  })
})
