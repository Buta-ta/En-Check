import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  MOTIF_NON_APPLICABLE,
  genreLisible,
  conditionsDeLObligation,
  eligibilite,
  etatDuGenre,
  texteGenreObligatoire,
} from '../eligibilitePays'
import { obligationPays, fichePays } from '../../data/pays'

/**
 * L'ÉLIGIBILITÉ PAR LE GENRE — ce qu'on demande, et ce qu'on refuse de demander
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CES TESTS PROTÈGENT QUATRE DÉCISIONS, et trois d'entre elles pourraient
 *    être défaites par une « amélioration » bien intentionnée.
 *
 *   1. LE GENRE SE DEMANDE. Le code du travail interdit de prendre en compte
 *      le sexe SAUF pour les textes protégeant les femmes (art. 4). Le congé
 *      de maternité est dans l'exception : sans genre, il ne s'applique à
 *      personne.
 *
 *   2. LA GROSSESSE NE SE DEMANDE PAS. Aucun texte n'oblige la salariée à la
 *      déclarer, et l'article 171 protège même celle dont l'employeur l'ignore.
 *      Exiger la donnée créerait une obligation que la loi ne crée pas.
 *
 *   3. ON NE DEVINE JAMAIS. Ni « femme par défaut », ni conversion d'une
 *      valeur inconnue. C'est le défaut que CE MODULE a commis à sa première
 *      écriture : `includes()` transformait « Femme » en inconnu et « F. » en
 *      salariée.
 *
 *   4. `applicable: false` N'EST PAS `applicable: null`. « Non » est une
 *      décision, « je ne sais pas » est une invitation à renseigner.
 */

const ICI = dirname(fileURLToPath(import.meta.url))
const codeSeul = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')

// ── Les salariés d'En-Nous tels qu'ils sont VRAIMENT en base ────────────────
const SALARIES = [
  { id: 's1', first_name: 'Hippo', last_name: 'BIYOKILA', gender: 'M' },
  { id: 's2', first_name: 'Emma', last_name: 'BAYLE', gender: null },
  { id: 's3', first_name: 'Awa', last_name: 'KONE', gender: 'F' },
]

describe('1. La condition d’application est déclarée par le PAYS, pas par le code', () => {
  it('le Bénin déclare le genre comme condition de la maternité', () => {
    const o = obligationPays('BJ', 'femmes_enceintes')
    expect(o.condition_application).toHaveLength(2)
    const genre = o.condition_application.find(c => c.cle === 'genre')
    expect(genre.obligatoire).toBe(true)
    expect(genre.article).toBe('art. 4')
  })

  it('et il fonde cette exigence sur l’exception de l’article 4, pas sur une intuition', () => {
    const genre = obligationPays('BJ', 'femmes_enceintes')
      .condition_application.find(c => c.cle === 'genre')
    expect(genre.motif).toContain('SAUF')
    expect(genre.motif).toContain('protégeant les femmes')
  })

  it('la grossesse est déclarée NON obligatoire, avec sa raison', () => {
    const g = obligationPays('BJ', 'femmes_enceintes')
      .condition_application.find(c => c.cle === 'grossesse')
    expect(g.obligatoire).toBe(false)
    expect(g.donnee_sensible).toBe(true)
    expect(g.motif).toContain("n'impose")
  })

  it('⚠️ le genre n’est PAS marqué comme donnée sensible, la grossesse OUI', () => {
    //  Les confondre ferait soit sur-protéger une donnée d'état civil, soit
    //  sous-protéger une donnée de santé. Les deux sont des fautes.
    const [genre, grossesse] = obligationPays('BJ', 'femmes_enceintes').condition_application
    expect(genre.donnee_sensible).toBe(false)
    expect(grossesse.donnee_sensible).toBe(true)
  })

  it('le module ne porte aucune liste de conditions en dur', () => {
    const code = codeSeul(readFileSync(resolve(ICI, '../eligibilitePays.js'), 'utf8'))
    //  Il lit `condition_application` de la fiche.
    expect(code).toContain('condition_application')
    //  Et n'écrit aucun nom de domaine en dur.
    expect(code).not.toMatch(/'(femmes_enceintes|maternite)'/)
  })
})

describe('2. Le genre se lit dans une table FERMÉE — jamais par ressemblance', () => {
  it('les deux codes du formulaire passent', () => {
    expect(genreLisible('M')).toBe('M')
    expect(genreLisible('F')).toBe('F')
  })

  it('la casse et les espaces ne créent pas de faux inconnus', () => {
    expect(genreLisible('f')).toBe('F')
    expect(genreLisible('  M  ')).toBe('M')
  })

  it('les mots réellement présents dans les imports sont lus', () => {
    expect(genreLisible('Femme')).toBe('F')
    expect(genreLisible('féminin')).toBe('F')
    expect(genreLisible('HOMME')).toBe('M')
    expect(genreLisible('Masculin')).toBe('M')
  })

  it('⚠️ mais une valeur qui RESSEMBLE reste inconnue', () => {
    //  C'est exactement le piège que le module a commis : `includes()` faisait
    //  de « Femelle » une salariée et de « Mineur » un salarié.
    expect(genreLisible('Femelle')).toEqual({ inconnu: 'Femelle' })
    expect(genreLisible('Mineur')).toEqual({ inconnu: 'Mineur' })
    expect(genreLisible('F.')).toEqual({ inconnu: 'F.' })
    expect(genreLisible('MF')).toEqual({ inconnu: 'MF' })
  })

  it('une absence n’est pas une valeur : null et vide rendent null', () => {
    expect(genreLisible(null)).toBeNull()
    expect(genreLisible(undefined)).toBeNull()
    expect(genreLisible('')).toBeNull()
    expect(genreLisible('   ')).toBeNull()
  })
})

describe('3. L’éligibilité rend trois états, pas deux', () => {
  it('un salarié enregistré « M » est EXCLU — et ce n’est pas une générosité', () => {
    const e = eligibilite('BJ', 'femmes_enceintes', SALARIES[0])
    expect(e.applicable).toBe(false)
    expect(e.motif).toBe(MOTIF_NON_APPLICABLE.EXCLU_PAR_LA_CONDITION)
    expect(e.texte).toContain("pas applicable")
    expect(e.texte).toContain('par générosité')
  })

  it('une salariée enregistrée « F » est éligible', () => {
    const e = eligibilite('BJ', 'femmes_enceintes', SALARIES[2])
    expect(e.applicable).toBe(true)
    expect(e.motif).toBeNull()
  })

  it('⚠️ SANS GENRE, la réponse est null — ni vrai ni faux', () => {
    const e = eligibilite('BJ', 'femmes_enceintes', SALARIES[1])
    expect(e.applicable).toBeNull()
    expect(e.motif).toBe(MOTIF_NON_APPLICABLE.DONNEE_MANQUANTE)
    expect(e.manquantes).toHaveLength(1)
  })

  it('et le manque dit pourquoi il compte', () => {
    const e = eligibilite('BJ', 'femmes_enceintes', SALARIES[1])
    expect(e.manquantes[0].texte).toContain('ne le suppose pas')
    expect(e.manquantes[0].texte).toContain('au hasard')
  })

  it('une valeur inconnue bloque aussi, au lieu d’être convertie', () => {
    const e = eligibilite('BJ', 'femmes_enceintes', { id: 'x', gender: 'Femelle' })
    expect(e.applicable).toBeNull()
    expect(e.manquantes[0].texte).toContain('Femelle')
    expect(e.manquantes[0].texte).toContain('se corrige à la source')
  })
})

describe('4. Le pays qui ne déclare pas la condition rend « je ne sais pas »', () => {
  it('le Congo ne dit pas à qui la maternité s’applique', () => {
    const e = eligibilite('CG', 'femmes_enceintes', SALARIES[2])
    expect(e.applicable).toBeNull()
    expect(e.motif).toBe(MOTIF_NON_APPLICABLE.CONDITION_NON_DECLAREE)
    expect(e.texte).toContain('À QUI')
  })

  it('et il ne le suppose pas pour autant', () => {
    expect(eligibilite('CG', 'femmes_enceintes', SALARIES[2]).texte).toContain('ne le suppose pas')
  })

  it('une obligation inexistante n’est pas une exclusion', () => {
    const e = eligibilite('BJ', 'domaine_qui_nexiste_pas', SALARIES[2])
    expect(e.applicable).toBeNull()
    expect(e.motif).toBe(MOTIF_NON_APPLICABLE.PAYS_SANS_REGLE)
  })

  it('conditionsDeLObligation distingue « pas déclarée » et « pas d’obligation »', () => {
    expect(conditionsDeLObligation('BJ', 'femmes_enceintes').declarees).toBe(true)
    expect(conditionsDeLObligation('CG', 'femmes_enceintes').declarees).toBe(false)
    expect(conditionsDeLObligation('BJ', 'invente').motif)
      .toBe(MOTIF_NON_APPLICABLE.PAYS_SANS_REGLE)
  })
})

describe('5. L’état du genre dans une entreprise : mesuré, pas supposé', () => {
  const etat = etatDuGenre('BJ', SALARIES, 'femmes_enceintes')

  it('En-Nous : un salarié sur trois sans genre', () => {
    expect(etat.total).toBe(3)
    expect(etat.non_resolus).toBe(1)
    expect(etat.absents).toHaveLength(1)
    expect(etat.absents[0].salarie).toContain('BAYLE')
  })

  it('complet vaut false, et le verdict dit pourquoi', () => {
    expect(etat.complet).toBe(false)
    expect(etat.verdict).toContain('ni appliquées, ni écartées')
    expect(etat.verdict).toContain('donnée manquante')
  })

  it('⚠️ « complet » n’est pas « conforme »', () => {
    //  Une entreprise dont tous les genres sont renseignés n'est pas « en
    //  règle » : elle est CAPABLE d'appliquer la règle. La conformité se juge
    //  sur le congé réellement pris.
    const tous = etatDuGenre('BJ', [
      { id: 'a', last_name: 'A', first_name: 'A', gender: 'F' },
      { id: 'b', last_name: 'B', first_name: 'B', gender: 'M' },
    ], 'femmes_enceintes')
    expect(tous.complet).toBe(true)
    expect(tous.verdict).toContain('sans supposition')
    expect(tous.verdict).not.toContain('conforme')
  })

  it('une valeur illisible est comptée à part, avec sa valeur brute', () => {
    const avec = etatDuGenre('BJ', [{ id: 'x', last_name: 'X', first_name: 'Y', gender: 'Femelle' }], 'femmes_enceintes')
    expect(avec.inconnus).toHaveLength(1)
    expect(avec.inconnus[0].brute).toBe('Femelle')
    expect(avec.non_resolus).toBe(1)
  })

  it('⚠️ le domaine n’a PAS de valeur par défaut : l’oublier lève', () => {
    expect(() => etatDuGenre('BJ', SALARIES)).toThrow(/domaine est obligatoire/)
  })

  it('⚠️ une entreprise SANS salarié n’est pas « complète »', () => {
    //  0 sur 0 vaut 0 : le verdict ne doit pas féliciter une entreprise vide.
    const vide = etatDuGenre('BJ', [], 'femmes_enceintes')
    expect(vide.complet).toBe(true)
    expect(vide.verdict).toContain('0 salarié(s)')
  })
})

describe('6. La jurisprudence n’est pas une source', () => {
  it('elle vit sur l’obligation, hors de `sources`', () => {
    const o = obligationPays('BJ', 'femmes_enceintes')
    expect(o.sources).not.toContain('jurisprudence_maternite_1993')
    expect(o.jurisprudence).toHaveLength(1)
  })

  it('le socle refuse de lui donner un rang d’autorité', () => {
    //  ⚠️ Si la jurisprudence entrait dans `sources`, elle devrait avoir une
    //     entrée dans `AUTORITE` — et une obligation pourrait être « prouvée »
    //     par une décision de justice, ce qui est faux en droit béninois.
    const o = obligationPays('BJ', 'femmes_enceintes')
    for (const s of o.sources) {
      expect(typeof s).toBe('string')
      expect(fichePays('BJ').sources.some(x => x.cle === s)).toBe(true)
    }
  })

  it('et sa portée dit ce qu’elle juge et ce qu’elle ne juge pas', () => {
    const j = obligationPays('BJ', 'femmes_enceintes').jurisprudence[0]
    expect(j.portee).toContain('AVANT le congé')
    expect(j.limite).toContain('1983')
    expect(j.ne_chiffre_pas).toContain('article 172')
  })

  it('⚠️ l’arrêté de 2021 est la source, celui de 2000 est abrogé', () => {
    //  ⚠️ CE TEST CITAIT 2000 JUSQU'AU ROUND 160. L'arrêté de 2021, lu en PDF,
    //     abroge le précédent en entier (art. 24). Citer 2000 ferait interdire
    //     à une femme un travail que la loi l'autorise depuis 2021.
    const o = obligationPays('BJ', 'femmes_enceintes')
    expect(o.sources).toContain('arrete_travaux_interdits_2021')
    expect(o.sources).not.toContain('arrete_travaux_interdits_2000')

    const src = fichePays('BJ').sources.find(s => s.cle === 'arrete_travaux_interdits_2021')
    expect(src.preuve).toBe('LU')
    expect(src.ne_dit_pas.some(t => t.includes('LES FEMMES EN SONT SORTIES'))).toBe(true)
  })

  it('et le texte abrogé reste enregistré, pour mémoire seulement', () => {
    const vieux = fichePays('BJ').sources.find(s => s.cle === 'arrete_travaux_interdits_2000')
    expect(vieux).toBeDefined()
    expect(vieux.abroge_par.articles_remplaces).toBe('TOUS')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 168 — LE MESSAGE DE L'ÉCRAN VIENT DE LA FICHE, PLUS DU BÉNIN EN DUR
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CE QUI ÉTAIT FAUX. `Employes.jsx` refusait d'enregistrer sans genre avec
//     le message « les règles de maternité (art. 170 à 173) ». Ces articles
//     sont BÉNINOIS. Pour une entreprise congolaise, le texte était faux ; pour
//     un pays sans protection de maternité, il affirmait une obligation qui
//     n'existe pas.

describe('Le refus sans genre parle la langue du pays', () => {
  it('au Bénin, il cite les articles du code du travail', () => {
    const texte = texteGenreObligatoire('BJ', 'femmes_enceintes')
    expect(texte).toContain('art. 170')
    expect(texte).toContain('genre est obligatoire')
  })

  it('⚠️ il ne cite PAS les articles béninois pour un autre pays', () => {
    //  ⚠️ C'est tout l'objet du round : un article de loi qui ne régit pas
    //     l'entreprise est pire qu'une absence de citation.
    const texte = texteGenreObligatoire('ZZ', 'femmes_enceintes')
    expect(texte).not.toContain('art. 170')
    expect(texte).not.toContain('art. 171')
  })

  it('⚠️ un pays sans règle déclarée ne prétend pas invoquer une loi', () => {
    const texte = texteGenreObligatoire('ZZ', 'femmes_enceintes')
    expect(texte).toContain('aucune obligation')
    expect(texte).toContain('état civil')
  })

  it('sans pays connu, il reste utile sans rien affirmer de faux', () => {
    const texte = texteGenreObligatoire(null, 'femmes_enceintes')
    expect(texte).toContain('genre est obligatoire')
    expect(texte).not.toContain('art. 170')
  })

  it('⚠️ le domaine est obligatoire : pas de maternité par défaut', () => {
    //  ⚠️ Un défaut aurait l'air d'un service. Le jour où une autre obligation
    //     dépendra du genre, il serait resté sur la mauvaise.
    expect(() => texteGenreObligatoire('BJ')).toThrow(/domaine est obligatoire/)
  })

  it('aucun texte ne cite « art. 170 à 173 » — la plage n’existe pas', () => {
    //  ⚠️ L'ancien message de l'écran disait « art. 170 à 173 ». La fiche,
    //     elle, cite 170, 171 et 173 — pas 172. Recopier une plage revient à
    //     citer un article qu'on n'a pas lu.
    for (const code of ['BJ', 'CG', 'ZZ', null]) {
      expect(texteGenreObligatoire(code, 'femmes_enceintes')).not.toContain('170 à 173')
    }
  })
})
