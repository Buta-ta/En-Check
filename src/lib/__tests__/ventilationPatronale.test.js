/**
 * 🧪 `ventilationPatronale.js` — la ventilation partagée par la paie réelle
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * Le 24 octobre 2026, une mesure a établi que la paie réelle n'affichait
 * qu'une ligne agrégée de cotisations patronales et ne lisait nulle part
 * `taux_risques_professionnels`. Le trou était donc invisible sur le
 * bulletin remis.
 *
 * Pour le rendre visible, la ventilation a été sortie du simulateur et
 * placée dans un module que les DEUX appellent. Ce déplacement ne doit
 * changer AUCUN chiffre — c'est ce que ce fichier prouve.
 *
 * LA CONTRE-ÉPREUVE
 * -----------------
 * Les valeurs attendues ci-dessous ne sont pas inventées : elles sont
 * reprises des tests du simulateur, qui passaient avant le déplacement.
 * Si le module partagé renvoyait autre chose, il ne serait pas le même code.
 */

import { describe, it, expect } from 'vitest'
import { ventilerPatronal } from '../ventilationPatronale'
import { ventilerPatronal as viaSimulateur } from '../simulateurPaie'

/** Cotisations patronales réelles d'EN-NOUS (15,4 % = 6,4 + 9 + 0 de risques). */
const CNSS_PATRONAL = [
  { code: 'CNSS_RETRAITE_PAT', name: 'CNSS — retraite patronale', amount: 15339 },
  { code: 'CNSS_PF', name: 'CNSS — prestations familiales', amount: 21571 },
]

describe('ventilationPatronale — la paie réelle voit le même trou que le simulateur', () => {
  // ── 1. LE RÉ-EXPORT EST LE MÊME CODE, PAS UNE COPIE
  it('1. le ré-export du simulateur pointe sur le module partagé', () => {
    expect(viaSimulateur).toBe(ventilerPatronal)
  })

  // ── 2. LE CAS QUI COMPTE : TAUX DE RISQUES NON RENSEIGNÉ
  it('2. sans taux de risques, le trou est SIGNALÉ et non comblé par un zéro muet', () => {
    const v = ventilerPatronal(CNSS_PATRONAL, null, 239673.74)

    expect(v.risquesNonRenseigne).toBe(true)
    expect(v.risques).toBe(0)              // rien n'est inventé
    expect(v.risquesSansCotisation).toBe(0)
    expect(v.retraite).toBe(15339)
    // ⚠️ CONSTAT RÉEL, MESURÉ EN BASE LE 24/10/2026 :
    //    « CNSS — prestations familiales » ne contient pas la chaîne
    //    « FAMILLE » (un seul L dans « familiales »). Le montant tombe donc
    //    dans « autres ». C'est un défaut de la ventilation d'origine,
    //    conservé tel quel puisqu'on déplace le code sans le changer.
    expect(v.autres).toBe(21571)
    expect(v.prestationsFamiliales).toBe(0)
  })

  // ── 3. LE TAUX EST RENSEIGNÉ : L'ESTIMATION APPARAÎT
  it('3. à 2 %, la ventilation chiffre la part absente que le moteur ignore', () => {
    const v = ventilerPatronal(CNSS_PATRONAL, 2, 239673.74)

    expect(v.risquesNonRenseigne).toBe(false)
    expect(v.risques).toBe(4793)             // 2 % de 239 673,74
    expect(v.risquesSansCotisation).toBe(4793)
    expect(v.risquesDansCotisations).toBe(0) // le moteur ne l'a pas comptée
  })

  // ── 4. PAS DE DOUBLE COMPTAGE QUAND LA COTISATION EXISTE VRAIMENT
  it('4. si une cotisation « risques » existe en base, elle n\'est pas comptée deux fois', () => {
    const avecRisques = [
      ...CNSS_PATRONAL,
      { code: 'CNSS_RISQUES', name: 'CNSS — risques professionnels', amount: 7188 },
    ]
    const v = ventilerPatronal(avecRisques, 2, 239673.74)

    expect(v.risques).toBe(7188)             // le montant réel, pas l'estimation
    expect(v.risquesDansCotisations).toBe(7188)
    expect(v.risquesSansCotisation).toBe(0)  // ← rien à ajouter au coût
  })

  // ── 5. LE VPS RESTE PATRONAL, JAMAIS SALARIAL
  it('5. le VPS est classé en patronal et ne touche pas au salarié', () => {
    const v = ventilerPatronal(
      [...CNSS_PATRONAL, { code: 'VPS', name: 'Versement patronal sur salaires', amount: 9587 }],
      null,
      239673.74,
    )
    expect(v.vps).toBe(9587)
    // Le module ne renvoie AUCUNE part salariale : il n'en calcule pas.
    expect(v).not.toHaveProperty('totalEmployee')
  })

  // ── 6. L'AMO EST UN POSTE À PART, PAS UNE COTISATION « AUTRE »
  it('6. l\'AMO a son propre poste, distinct d\'« autres »', () => {
    const v = ventilerPatronal(
      [...CNSS_PATRONAL, { code: 'AMO_PAT', name: 'AMO — part employeur', amount: 1067 }],
      null,
      239673.74,
    )
    expect(v.amo).toBe(1067)
    // La ligne CNSS « prestations familiales » reste classée « autres »
    // (voir test 2). Ce qui compte ici : l'AMO n'y est PAS.
    expect(v.autres).toBe(21571)
  })

  // ── 7. CONTRÔLE ARITHMÉTIQUE : LA SOMME DES POSTES = LE TOTAL PATRONAL
  it('7. la somme des postes égale le total patronal, au franc près', () => {
    const v = ventilerPatronal(
      [
        ...CNSS_PATRONAL,
        { code: 'VPS', name: 'VPS', amount: 9587 },
        { code: 'AUTRE_COT', name: 'Cotisation diverse', amount: 500 },
      ],
      null,
      239673.74,
    )
    const somme = v.retraite + v.prestationsFamiliales + v.risques
      + v.vps + v.amo + v.autres
    // 15 339 + 21 571 + 0 + 9 587 + 0 + 500
    expect(somme).toBe(46997)
  })

  // ── 8. LE CAS DÉGRADÉ NE DOIT PAS CASSER LE BULLETIN
  it('8. une liste vide ou absente ne lève pas et n\'invente rien', () => {
    for (const entree of [[], undefined, null]) {
      const v = ventilerPatronal(entree, null, 0)
      expect(v.risquesNonRenseigne).toBe(true)
      expect(v.autres).toBe(0)
    }
  })

  // ── 9. TAUX À ZÉRO : ACCEPTÉ PAR LA VENTILATION, REFUSÉ PAR LA BASE
  it('9. un taux à 0 est traité comme renseigné (0 %), la base le refusera', () => {
    const v = ventilerPatronal(CNSS_PATRONAL, 0, 239673.74)
    // ⚠️ La ventilation ne juge pas la légalité : la contrainte
    //    `payroll_settings_risques_chk` (1 à 4, ou NULL) s'en charge.
    //    Ici, 0 est « renseigné », donc plus d'alerte — et 0 F estimé.
    expect(v.risquesNonRenseigne).toBe(false)
    expect(v.risques).toBe(0)
  })
})
