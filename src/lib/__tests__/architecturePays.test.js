import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import {
  PREUVE, NATURE, AUTORITE, ETAT_PAYS, FORME_DECLARATION, TYPES_CHAMP,
  delaiEnHeures, sourceFondeRegle, validerFichePays,
  domainesManquants, comparerAuPlancher, SENS_FAVEUR,
  DOMAINES_OBLIGATION,
} from '../socleJuridique'

import {
  gabaritDeclaration, dimensionsDeclaration,
  calculerEcheance, couverturePays, comparerPays,
} from '../moteurObligations'

import { FICHE_BJ, OBLIGATIONS_BJ, SOURCES_BJ } from '../../data/pays/bj'
import { FICHE_CG, OBLIGATIONS_CG, AVERTISSEMENT_CG } from '../../data/pays/cg'
import {
  fichePays, codesPays, paysSansTexteLu, obligationPays,
  sourcesDeLObligation, PAYS_AVEC_TEXTE_LU,
} from '../../data/pays'

/**
 * ⚠️ CE QUE CES TESTS PROTÈGENT — et c'est le cœur de la demande du round 153 :
 *
 *   « il faut construire une architecture, et chaque pays aura un peu sa propre
 *     forme (ses spécificités) dans cette architecture là tout en suivant les
 *     règles de base établies pour tout le monde. »
 *
 *   Les trois propriétés à garantir, dans cet ordre :
 *
 *   1. LE SOCLE ET LE MOTEUR NE CONNAISSENT AUCUN PAYS. Si un « BJ », un
 *      « 98-019 » ou un « 48 » apparaît dans l'un d'eux, l'architecture est
 *      morte : on est revenu à un moule.
 *
 *   2. CHAQUE PAYS A SA FORME. Le Bénin déclare 5 + 13 colonnes ; le Congo ne
 *      déclare rien. Le moteur doit rendre les deux sans broncher.
 *
 *   3. RIEN N'EST OPPOSABLE SANS TEXTE LU. Le Congo a une fiche : il n'a
 *      aucune obligation utilisable. C'est le résultat attendu, pas un défaut.
 */

import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const ICI = dirname(fileURLToPath(import.meta.url))
const RACINE = resolve(ICI, '../../..')
const lire = (chemin) => readFileSync(resolve(RACINE, chemin), 'utf8')

/**
 * Le CODE seul, sans les commentaires.
 *
 * ⚠️ Les commentaires du moteur RACONTENT la migration (« l'ancienne fonction
 *    avait les 5 + 13 colonnes »). C'est de la documentation honnête ; un test
 *    qui la prendrait pour du code interdirait d'expliquer quoi que ce soit.
 */
const codeSeul = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')

/**
 * Les codes pays présents en dur dans un source.
 *
 * ⚠️ Ne pas prendre toutes les paires de majuscules : 'LU' (niveau de preuve)
 *    et 'CG' (forme de déclaration) sont du vocabulaire, pas des pays. On
 *    cherche donc une liste FERMÉE de codes pays.
 */
const CODES_PAYS = ['BJ', 'CG', 'CD', 'CM', 'SN', 'CI', 'TG', 'GA', 'FR', 'BE', 'CH', 'MA', 'NE', 'ML', 'BF']
const codesPaysEnDur = (source) =>
  CODES_PAYS.filter(code => new RegExp(`['"]${code}['"]`).test(source))

const resoudre = (pays, cle) => (fichePays(pays)?.sources || []).find(s => s.cle === cle) || null

describe('1. Le socle ne connaît aucun pays', () => {
  const source = lire('src/lib/socleJuridique.js')

  it('aucun code pays à deux lettres en dur', () => {
    // ⚠️ Les DEUX lettres entre quotes ne sont pas toutes des pays : 'LU'
    //    et 'CG' sont des VALEURS du vocabulaire (niveau de preuve, forme).
    //    On ne teste donc que les codes pays réels.
    // ⚠️ 'LU' est une VALEUR du vocabulaire (niveau de preuve), pas un pays.
    //    On cherche des CODES PAYS, dans une liste explicite, en excluant les
    //    valeurs du socle qui ont aussi deux lettres.
    expect(codesPaysEnDur(source)).toEqual([])
  })

  it('aucun numéro de loi, aucun article', () => {
    expect(source).not.toMatch(/\d{2}-\d{3}/)      // 98-004, 98-019, 45-75
    expect(source).not.toMatch(/art\.\s*\d+/i)
    expect(source).not.toMatch(/MFPTRA/)
  })

  it('aucun montant métier en dur', () => {
    // Les chiffres béninois qui avaient fui dans le code du round 152.
    expect(source).not.toMatch(/\b3[.,]6\b/)
    expect(source).not.toMatch(/\b16[.,]4\b/)
    expect(source).not.toMatch(/\b173[.,]33\b/)
    expect(source).not.toMatch(/\b(9|10)\s*%/)
  })

  it('mais il porte bien le vocabulaire commun', () => {
    expect(Object.keys(PREUVE)).toHaveLength(4)
    //  ⚠️ 6 DEPUIS LE ROUND 164 : `SUPRANATIONAL` est entré dans la table pour
    //     les actes OHADA. Ce test avait raison tant qu'aucun acte régional ne
    //     touchait le produit ; il a cessé d'avoir raison le jour où l'AUPSRVE
    //     s'est révélé régir la saisie des rémunérations.
    expect(Object.keys(NATURE)).toHaveLength(6)
    expect(Object.keys(ETAT_PAYS)).toHaveLength(5)
    expect(Object.keys(FORME_DECLARATION)).toHaveLength(3)
    //  ⚠️ 14 DEPUIS LE ROUND 188. L'histoire de cette liste EST l'histoire des
    //     trous du produit, et c'est pour ça qu'elle est écrite ici :
    //
    //       · 10 domaines d'origine ;
    //       · `retenue_sur_salaire` (art. 218, art. 174 AUPSRVE) ;
    //       · `rupture_contrat` et `representation_syndicale` (loi 2017-05,
    //         décret 2020-454) — le produit gérait des licenciements sans
    //         savoir quand ils sont réguliers, ni combien ils coûtent ;
    //       · `paiement_salaire` (art. 221-222) — ajouté au round 187 dans la
    //         fiche BJ, et OUBLIÉ ICI. Le round 188 le rattrape : pendant un
    //         round, le produit a porté un domaine que l'architecture ne
    //         surveillait pas (ni `domainesManquants`, ni `comparerPays`).
    //
    //       · `contrat_travail` (loi 2017-05 ; CCT 2005 art. 9) — le produit
    //         stockait `contract_type`, `hire_date` et `contract_end_date`
    //         sans qu'aucune règle ne les confronte. Et c'est ce domaine qui
    //         décide si le seuil de 40 h s'applique : un temps partiel à 20 h
    //         ne produit pas d'heures supplémentaires.
    //
    //     ⚠️ Ce nombre est FIGÉ volontairement : il oblige à écrire ici
    //        pourquoi un domaine entre. Le test `domainesHorsSocle.test.js`
    //        interdit, lui, qu'une fiche déclare un domaine absent de la liste.
    expect(DOMAINES_OBLIGATION.length).toBe(15)
  })
})

describe('2. Le moteur ne connaît aucun pays non plus', () => {
  const source = lire('src/lib/moteurObligations.js')

  it('aucun code pays, aucun texte national', () => {
    expect(codesPaysEnDur(source)).toEqual([])
    expect(source).not.toMatch(/98-019|98-004|MFPTRA|CNSS|PVID/)
  })

  it('aucun nombre de colonnes en dur — un pays peut en avoir 5, 8 ou 20', () => {
    // ⚠️ Sur le CODE, pas sur les commentaires : « l'ancienne fonction avait
    //    les 5 + 13 colonnes » est de la documentation honnête, pas un oubli.
    expect(codeSeul(source)).not.toMatch(/\b\d+\s*colonnes?\b/i)
  })
})

describe('3. Chaque pays a sa propre forme, dans la même architecture', () => {
  it('le Bénin déclare une forme, et elle a 5 + 13 colonnes', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'declaration_sociale')
    // ⚠️ Le gabarit exige une source LUE : l'obligation déclare la LOI 98-019,
    //    qui est LU_PARTIELLEMENT. On lui passe donc sa source pour de vrai —
    //    un test qui passait `[]` ne testait pas le chemin nominal.
    const sources = sourcesDeLObligation('BJ', o).resolues
    const d = dimensionsDeclaration(o, sources)
    expect(d.ok).toBe(true)
    expect(d.entete).toBe(5)
    expect(d.lignes).toBe(13)
  })

  it('ces 5 et 13 viennent de la DONNÉE, pas du moteur', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'declaration_sociale')
    expect(o.forme.entete).toHaveLength(5)
    expect(o.forme.lignes).toHaveLength(13)
  })

  it('le Bénin a DEUX variantes déclarées : au mois et à l\'heure', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'declaration_sociale')
    expect(o.forme.variantes).toHaveLength(2)
    expect(o.forme.variantes.map(v => v.unite)).toEqual(['jours', 'heures'])
  })

  it('le registre béninois a trois fascicules — spécificité, pas socle', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'registre_employeur')
    expect(o.forme.fascicules).toHaveLength(3)
    expect(o.forme.fascicules.map(f => f.cle)).toEqual(['contrat', 'salaire', 'visas'])
  })

  it('le Congo déclare les mêmes domaines SANS forme', () => {
    const o = OBLIGATIONS_CG.find(x => x.domaine === 'declaration_sociale')
    expect(o.forme).toBeNull()
    const d = dimensionsDeclaration(o, [])
    expect(d.ok).toBe(false)
  })
})

describe('4. Rien n\'est opposable sans texte lu', () => {
  it('le Congo n\'a AUCUNE obligation utilisable', () => {
    const c = couverturePays(FICHE_CG, resoudre)
    expect(c.totaux.utilisables).toBe(0)
    expect(c.verdict).toContain('INUTILISABLE')
  })

  it('le Bénin en a plusieurs', () => {
    const c = couverturePays(FICHE_BJ, resoudre)
    expect(c.totaux.utilisables).toBeGreaterThan(0)
  })

  it('une obligation congolaise ne peut fonder aucun gabarit', () => {
    const o = OBLIGATIONS_CG.find(x => x.domaine === 'declaration_sociale')
    const g = gabaritDeclaration(o, [])
    expect(g.ok).toBe(false)
    // Le refus dit ce qu'il faut faire, il ne dit pas seulement « non ».
    expect(g.a_faire?.length ?? 0).toBeGreaterThan(0)
  })

  it('sourceFondeRegle refuse un texte NON_LU, même s\'il existe', () => {
    const r = sourceFondeRegle({ reference: 'Loi 45-75', preuve: PREUVE.NON_LU })
    expect(r.ok).toBe(false)
    expect(r.motif).toContain('SIGNALÉ')
  })
})

describe('5. Un délai recopié d\'un autre pays est impossible', () => {
  it('le Bénin déclare 48 heures pour un accident', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'accident_travail')
    expect(o.delai.valeur).toBe(48)
    expect(o.delai.unite).toBe('heures')
  })

  it('et DEUX destinataires, pas un', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'accident_travail')
    expect(o.destinataires).toHaveLength(2)
    expect(o.destinataires.every(d => d.simultane === true)).toBe(true)
  })

  it('le Congo ne déclare AUCUN délai, et le calcul refuse au lieu d\'imiter', () => {
    const o = OBLIGATIONS_CG.find(x => x.domaine === 'accident_travail')
    expect(o.delai).toBeNull()
    const e = calculerEcheance(o, '2026-10-24T10:00')
    expect(e.calculable).toBe(false)
    expect(e.motif).toContain('recopié d\'un autre pays')
  })

  it('un délai sans déclencheur ne produit aucune échéance', () => {
    const e = calculerEcheance(
      { delai: { valeur: 48, unite: 'heures', depuis: null } },
      '2026-10-24T10:00',
    )
    expect(e.calculable).toBe(false)
    expect(e.motif).toContain('à partir de quoi')
  })
})

describe('6. Un mois n\'est pas 30 jours', () => {
  it('48 heures se convertit en heures', () => {
    expect(delaiEnHeures({ valeur: 48, unite: 'heures' })).toBe(48)
  })

  it('2 jours font 48 heures', () => {
    expect(delaiEnHeures({ valeur: 2, unite: 'jours' })).toBe(48)
  })

  it('3 mois ne se convertit PAS en heures', () => {
    expect(delaiEnHeures({ valeur: 3, unite: 'mois' })).toBeNull()
  })

  it('et l\'échéance à 3 mois avance le calendrier au lieu de multiplier', () => {
    // Du 31 janvier + 1 mois : le calendrier donne fin février, pas 31 février.
    const e = calculerEcheance(
      { delai: { valeur: 3, unite: 'mois', depuis: 'PERIODE_ECOULEE' } },
      '2026-01-31T10:00',
    )
    expect(e.calculable).toBe(true)
    expect(e.unite).toBe('mois')
    expect(new Date(e.echeance).getMonth()).toBe(4) // mai (janvier = 0)
  })
})

describe('7. L\'échéance d\'un accident part de l\'INFORMATION', () => {
  const o = OBLIGATIONS_BJ.find(x => x.domaine === 'accident_travail')

  it('le déclencheur déclaré est l\'information de l\'employeur', () => {
    expect(o.delai.evenement).toBe('information_employeur')
  })

  it('un accident le 20 informé le 24 échoit le 26, pas le 22', () => {
    const e = calculerEcheance(o, '2026-10-24T13:00')
    expect(e.calculable).toBe(true)
    expect(new Date(e.echeance).getDate()).toBe(26)
  })
})

describe('8. Deux pays opposés ne sont pas « pareils »', () => {
  const cmp = comparerPays(FICHE_BJ, FICHE_CG)

  it('la comparaison se fait domaine par domaine', () => {
    expect(cmp.par_domaine.accident_travail.BJ.etat).toBe('PLANCHER_LEGAL')
    expect(cmp.par_domaine.accident_travail.CG.etat).toBe('INCONNU')
  })

  it('aucune forme n\'est déclarée « semblable » entre les deux', () => {
    expect(cmp.formes_semblables).toBe(0)
  })

  it('les domaines communs sont bien ceux que les deux listent', () => {
    expect(cmp.domaines_communs).toBeGreaterThan(0)
  })
})

describe('9. Aucune fiche ne peut mentir sur sa complétude', () => {
  it('le Congo liste 13 domaines et n\'en a aucun renseigné', () => {
    const c = couverturePays(FICHE_CG, resoudre)
    expect(c.domaines_manquants).toHaveLength(0) // il les DÉCLARE tous
    expect(c.detail.every(d => d.etat === ETAT_PAYS.INCONNU)).toBe(true)
    expect(c.detail.every(d => d.sources_lues === 0)).toBe(true)
  })

  it('l\'avertissement congolais nomme les formes manquantes', () => {
    expect(AVERTISSEMENT_CG.champs_forme_manquants.length).toBe(4)
    expect(AVERTISSEMENT_CG.texte).toContain('aucun calcul')
  })

  it('une fiche vide signale ses domaines manquants au lieu de les taire', () => {
    //  ⚠️ On compte CONTRE LE SOCLE, pas contre un nombre recopié : un domaine
    //     ajouté au socle doit apparaître ici sans qu'on retouche ce test.
    expect(domainesManquants({ obligations: [] })).toHaveLength(DOMAINES_OBLIGATION.length)
    expect(domainesManquants({ obligations: [] })).toContain('paiement_salaire')
  })

  it('les deux fiches sont structurellement valides', () => {
    expect(validerFichePays(FICHE_BJ).ok).toBe(true)
    expect(validerFichePays(FICHE_CG).ok).toBe(true)
  })
})

describe('10. Le registre des pays ne confond pas « fiche » et « établi »', () => {
  it('le Congo a une fiche mais n\'a aucun texte lu', () => {
    expect(codesPays()).toContain('CG')
    expect(paysSansTexteLu()).toContain('CG')
    expect(PAYS_AVEC_TEXTE_LU).not.toContain('CG')
  })

  it('un pays sans fiche rend null, il ne lève pas', () => {
    expect(fichePays('XX')).toBeNull()
    expect(fichePays('')).toBeNull()
    expect(obligationPays('XX', 'conges')).toBeNull()
  })

  it('une source non résolue est signalée, pas ignorée', () => {
    const { resolues, introuvables } = sourcesDeLObligation('BJ', {
      sources: ['code_travail', 'source_qui_nexiste_pas'],
    })
    expect(resolues).toHaveLength(1)
    expect(introuvables).toEqual(['source_qui_nexiste_pas'])
  })
})

describe('11. Le principe de faveur se compare dans le bon sens', () => {
  it('un taux plus élevé est plus favorable', () => {
    expect(comparerAuPlancher(35, 12, SENS_FAVEUR.PLUS_GRAND)).toBe('FAVORABLE')
    expect(comparerAuPlancher(10, 12, SENS_FAVEUR.PLUS_GRAND)).toBe('INFERIEUR_AU_PLANCHER')
  })

  it('un délai plus court peut être plus favorable', () => {
    expect(comparerAuPlancher(2, 48, SENS_FAVEUR.PLUS_PETIT)).toBe('FAVORABLE')
  })

  it('deux valeurs non numériques ne sont pas comparables', () => {
    expect(comparerAuPlancher(null, 12)).toBe('NON_COMPARABLE')
  })
})

describe('12. Le socle ET le moteur ensemble ne portent aucun pays', () => {
  it('concaténation des deux : zéro code pays', () => {
    const tout = codeSeul(lire('src/lib/socleJuridique.js') + lire('src/lib/moteurObligations.js'))
    expect(codesPaysEnDur(tout)).toEqual([])
  })

  it('et les données, elles, en portent bien', () => {
    const bj = lire('src/data/pays/bj.js')
    const cg = lire('src/data/pays/cg.js')
    expect(bj).toContain("pays: 'BJ'")
    expect(cg).toContain("pays: 'CG'")
    // La donnee beninoise cite bien ses lois...
    expect(bj).toContain('98-019')
    expect(bj).toContain('98-004')
    // ...et le commentaire CONGOLAIS ne cite le texte beninois que pour dire
    // de NE PAS le reprendre.
    expect(cg).toContain('Ne PAS reprendre')
    expect(cg).toContain('béninois')
  })
})
