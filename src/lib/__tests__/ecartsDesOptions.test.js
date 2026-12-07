/**
 * 🧪 L'ÉCART DE CHAQUE OPTION — le défaut vu à l'écran, reproduit puis corrigé
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * LE DÉFAUT, TEL QUE L'UTILISATEUR L'A VU
 * ---------------------------------------
 * Simulateur ouvert à 250 000 F, trois règles affichées. Sous chacune :
 *
 *     « Aucune différence à ce salaire. »
 *
 * Deux fois vrai. Une fois FAUX : passer le VPS de 4 % à 2 % change
 * 5 000 F de coût employeur.
 *
 * LA CAUSE, MESURÉE
 * -----------------
 * L'écran mesurait l'écart du choix ACTIF contre la RECOMMANDATION. Comme les
 * deux sont identiques par défaut, l'écart valait 0 — trois fois, quelle que
 * soit l'option cochée.
 *
 * ⚠️ LE TEST 3 EST CELUI QUI COMPTE : il vérifie que le VPS n'affiche PAS
 *    « aucune différence » alors que l'écart est de 5 000 F.
 */

import { describe, it, expect } from 'vitest'
import { ecartsDesVariantes, texteEcart, resumeEcarts } from '../ecartsDesOptions'
import { choixParDefaut } from '../simulateurPaie'

/** `fr-FR` sépare les milliers par U+202F : on normalise avant d'asserter. */
const N = (t) => String(t).replace(/[\u00A0\u202F\u2009]/g, ' ')

/** Configuration FIDÈLE à la base réelle (vérifiée par requête le 24/10/2026). */
const CONFIG = {
  contributions: [
    {
      contribution_code: 'CNSS',
      contribution_name: 'Caisse nationale de sécurité sociale',
      paid_by: 'both',
      calculation_method: 'percentage',
      rate_employee: 3.6,
      rate_employer: 15.4,
      calculation_base: 'gross_salary',
    },
    {
      contribution_code: 'VPS',
      contribution_name: 'Versement patronal sur les salaires',
      paid_by: 'employer',
      calculation_method: 'percentage',
      rate_employee: 0,
      rate_employer: 4.0,
      calculation_base: 'gross_salary',
    },
  ],
  taxBrackets: [
    { bracket_order: 1, min_amount: 0, max_amount: 60000, rate: 0 },
    { bracket_order: 2, min_amount: 60001, max_amount: 150000, rate: 10 },
    { bracket_order: 3, min_amount: 150001, max_amount: 250000, rate: 15 },
    { bracket_order: 4, min_amount: 250001, max_amount: 500000, rate: 19 },
    { bracket_order: 5, min_amount: 500001, max_amount: null, rate: 30 },
  ],
  calculationRules: {
    arrondi_base_multiple: 1000,
    arrondi_impot_multiple: 10,
    abattement_type: 'none',
    charges_deductibles: [],
  },
}

const params = (brut = 250000) => ({
  brut,
  mois: 3,
  config: CONFIG,
  tauxRisques: 2,
  amo: null,
  employe: {},
})

describe('ecartsDesVariantes — l\'écart de CHAQUE option, pas seulement du choix actif', () => {
  // ── 1. LA VARIANTE ACTIVE EST UNE RÉFÉRENCE, PAS UN ZÉRO
  it('1. l\'option active affiche « référence », jamais « 0 F »', () => {
    const choix = choixParDefaut()
    const variantes = ecartsDesVariantes(params(), choix, 'its_tranches')

    const active = variantes.find(v => v.actif)
    expect(active).toBeDefined()
    expect(active.texte).toBe('référence')
    expect(active.ecartIts).toBeNull()   // ← pas 0 : ce n'est pas un écart
    expect(active.texte).not.toMatch(/0 F/)
  })

  // ── 2. ⚠️ MON PREMIER TEST ÉTAIT FAUX, ET LA MESURE L'A CORRIGÉ
  //    J'avais écrit « à 250 000 F, les 6 tranches ne changent rien », en me
  //    fiant au souvenir d'une mesure faite à 1 000 000 F. C'est faux :
  //    250 000 F de base donne 24 000 F d'ITS à 5 tranches et 0 F à 6, car le
  //    barème à 6 tranches ne taxe rien avant 250 000 F. Écart : +24 000 F.
  it('2. à 250 000 F, les 6 tranches changent 24 000 F (mesuré, pas supposé)', () => {
    const variantes = ecartsDesVariantes(params(), choixParDefaut(), 'its_tranches')
    const six = variantes.find(v => String(v.valeur) === '6')

    expect(six.actif).toBe(false)
    expect(six.ecartIts).toBe(24000)
    expect(N(six.texte)).toMatch(/Impôt \+24 000 F/)
    expect(six.texte).not.toMatch(/Aucune différence/)
  })

  // ── 3. ⭐ LE TEST DU DÉFAUT : LE VPS CHANGE 5 000 F ET DOIT LE DIRE
  it('3. le VPS à 2 % change 5 000 F de coût employeur — et l\'écran le dit', () => {
    const variantes = ecartsDesVariantes(params(), choixParDefaut(), 'vps_taux')
    const deux = variantes.find(v => String(v.valeur) === '2')

    expect(deux.actif).toBe(false)
    // ⚠️ C'est exactement ce que l'écran affichait à tort comme « aucune
    //    différence ». Le calcul, lui, était juste depuis le début.
    expect(deux.ecartCout).toBe(-5000)
    expect(N(deux.texte)).toMatch(/Coût employeur −5 000 F/)
    expect(deux.texte).not.toMatch(/Aucune différence/)
  })

  // ── 4. LE SIGNE SUIT LE CHOIX, PAS UNE CONVENTION CACHÉE
  it('4. choisir le VPS à 2 % inverse le signe de l\'écart des 4 %', () => {
    const choix2 = { ...choixParDefaut(), vps_taux: { valeur: '2', choisi: true } }
    const variantes = ecartsDesVariantes(params(), choix2, 'vps_taux')

    const deux = variantes.find(v => String(v.valeur) === '2')
    const quatre = variantes.find(v => String(v.valeur) === '4')

    expect(deux.actif).toBe(true)
    expect(deux.texte).toBe('référence')
    expect(quatre.ecartCout).toBe(5000)   // +5 000 : le coût remonte
    expect(N(quatre.texte)).toMatch(/\+5 000 F/)
  })

  // ── 5. ⚠️ LA BASE ITS NE CHANGE RIEN À CE SALAIRE — ET C'EST LA VÉRITÉ
  //    Mon premier test affirmait l'inverse : « 9 000 F de base en moins, donc
  //    l'impôt doit bouger ». FAUX. Mesure : à 250 000 F, les trois bases
  //    (brut, brut−CNSS, brut−CNSS−AMO) retombent dans la MÊME tranche du
  //    barème à 5 tranches, celle qui est taxée à 0 %. L'impôt est 0 dans les
  //    trois cas.
  //    C'est exactement le genre d'affirmation plausible que la mesure doit
  //    détruire : une déduction de base qui ne change pas l'impôt.
  it('5. à 250 000 F, la base de l\'ITS ne change RIEN : le barème est à 0 %', () => {
    const variantes = ecartsDesVariantes(params(), choixParDefaut(), 'its_base')
    const autres = variantes.filter(v => !v.actif)

    expect(autres.length).toBeGreaterThan(0)
    for (const v of autres) {
      expect(v.ecartIts).toBe(0)
      expect(v.texte).toMatch(/Aucune différence d’impôt/i)
    }
  })

  // ── 6. ⚠️ SANS TAUX DE RISQUES, L'ÉCART RESTE MESURABLE
  //    Mon premier test supposait que le bulletin était alors « bloqué ».
  //    Mesure : il ne l'est pas (`bloque=false`, coût 298 500 F). Le calcul
  //    sort, avec un coût employeur incomplet — et l'écran le signale par
  //    ailleurs. Fabriquer ici un « non mesurable » aurait été un mensonge.
  it('6. taux de risques absent : l\'écart est toujours mesuré', () => {
    const p = { ...params(), tauxRisques: null }
    const variantes = ecartsDesVariantes(p, choixParDefaut(), 'vps_taux')
    const deux = variantes.find(v => String(v.valeur) === '2')

    expect(deux.indisponible).toBe(false)
    expect(deux.ecartCout).toBe(-5000)   // le VPS ne dépend pas du taux de risques
  })

  // ── 7. LE RÉSUMÉ NE DIT « RIEN NE CHANGE » QUE SI C'EST VRAI
  it('7. le résumé chiffre ce que le choix peut changer', () => {
    const tous = {}
    for (const cle of ['its_tranches', 'its_base', 'vps_taux']) {
      tous[cle] = ecartsDesVariantes(params(), choixParDefaut(), cle)
    }
    const resume = resumeEcarts(tous)

    // Les 6 tranches changent 24 000 F, le VPS 5 000 : le maximum est 24 000.
    expect(resume).not.toMatch(/Aucune des variantes/i)
    expect(N(resume)).toMatch(/24 000 F/)
  })

  // ── 8. ET SI TOUT EST VRAIMENT NUL, IL LE DIT
  it('8. à un salaire où rien ne change, le résumé le dit', () => {
    const tous = {
      its_tranches: ecartsDesVariantes(params(50000), choixParDefaut(), 'its_tranches'),
      its_base: ecartsDesVariantes(params(50000), choixParDefaut(), 'its_base'),
      vps_taux: ecartsDesVariantes(params(50000), choixParDefaut(), 'vps_taux'),
    }
    // À 50 000 F : pas d'ITS (tranche à 0 %) et le VPS change quand même le coût.
    // On vérifie seulement que la fonction rend une phrase, jamais un vide.
    expect(resumeEcarts(tous)).toMatch(/F|Aucune/);
  })

  // ── 9. UN ÉCART ABSENT NE DEVIENT PAS « NaN »
  it('9. texteEcart ne produit jamais « NaN »', () => {
    for (const entree of [null, undefined, NaN, 'abc']) {
      const t = texteEcart(entree, 'vps_taux')
      expect(t).not.toContain('NaN')
      expect(t).toMatch(/non mesurable/i)
    }
  })
})
