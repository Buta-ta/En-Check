// src/data/aide/__tests__/ecrans.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  🗺️ LE PARTAGE DES RESPONSABILITÉS ENTRE ÉCRANS
//
//  ⚠️ Ce qui est vérifié ici n'est pas la rédaction : c'est que la table ne
//     mente pas sur le code, et que chaque écran dise ce qu'il NE fait PAS.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  ECRANS,
  ROLES,
  LIBELLE_ROLE,
  ecranDeLaRoute,
  ecransDuRole,
  aideDeLEcran,
} from '../ecrans'
import { AIDE } from '../index'

const APP = readFileSync(new URL('../../../App.jsx', import.meta.url), 'utf8')

/*  ⚠️ On lit les routes dans `App.jsx`, pas dans une liste écrite à la main.
    Une table de routes recopiée dérive au premier renommage — et personne ne
    s'en aperçoit avant qu'un utilisateur clique sur un lien mort. */
const ROUTES_DU_CODE = new Set(
  [...APP.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]),
)

describe('1. ⚠️ Chaque écran documenté existe vraiment dans `App.jsx`', () => {
  it('aucune route inventée', () => {
    for (const e of ECRANS) {
      if (ROUTES_DU_CODE.has(e.route)) continue
      /*  ⚠️ QUAND LA ROUTE MANQUE, ON DIT OÙ ON A CHERCHÉ (13/12/2026).
          La CI a rendu « Contrat → /contrat/:id » en échec sur trois exécutions
          de suite, alors que le fichier livré contient bien cette route et que
          le même test passe en local sous Node 20 comme sous Node 22. Un
          message qui n'accuse que la table ne permet pas de trancher entre
          « la route a disparu » et « le test a lu un autre fichier ».
          ⚠️ On mesure donc la LECTURE : combien d'octets, combien de routes
          trouvées, et si la chaîne est là. Trois chiffres valent mieux qu'une
          hypothèse — et ils partent dans l'annotation de la CI. */
      const contient = APP.includes(e.route)
      throw new Error(
        `${e.nom} → ${e.route} introuvable dans App.jsx.`
        + ` Mesures : ${APP.length} octets lus, ${ROUTES_DU_CODE.size} routes`
        + ` trouvées, la chaîne « ${e.route} » est`
        + ` ${contient ? 'PRÉSENTE' : 'ABSENTE'} dans le fichier lu.`
        + ` URL=${import.meta.url} CWD=${process.cwd()}`
        + ` TOTAL_Occurrences=${(APP.match(/<Route/g) || []).length}`,
      )
    }
  })

  it('aucune route déclarée deux fois', () => {
    const routes = ECRANS.map((e) => e.route)
    expect(new Set(routes).size).toBe(routes.length)
  })
})

describe('2. ⚠️ « Ce que l’écran ne fait pas » n’est jamais vide', () => {
  it('chaque écran nomme au moins une chose qu’il laisse à un autre', () => {
    //  Presque tous les défauts de ce dépôt venaient d'un écran qui faisait,
    //  un peu, le travail d'un autre. C'est cette ligne-là qui le prévient.
    for (const e of ECRANS) {
      expect(Array.isArray(e.laisse), e.nom).toBe(true)
      expect(e.laisse.length, e.nom).toBeGreaterThan(0)
      for (const l of e.laisse) expect(l.trim().length, e.nom).toBeGreaterThan(10)
    }
  })

  it('⚠️ un écran ne dit jamais qu’il fait tout : il nomme le SUJET, pas juste « non »', () => {
    for (const e of ECRANS) {
      for (const l of e.laisse) {
        //  Une limite doit dire qui fait, ou pourquoi on ne le fait pas.
        expect(l, `${e.nom} : « ${l} »`).toMatch(/c’est|elle|il|ne .* pas|aucun|renvoie|vit|décide|remplace/i)
      }
    }
  })

  it('le rôle est un rôle connu, et il a un libellé', () => {
    for (const e of ECRANS) {
      expect(Object.values(ROLES), e.nom).toContain(e.role)
      expect(LIBELLE_ROLE[e.role], e.nom).toBeTruthy()
    }
  })

  it('`traite` tient en une phrase actionnable', () => {
    for (const e of ECRANS) {
      expect(e.traite.length, e.nom).toBeGreaterThan(20)
      expect(e.traite.length, e.nom).toBeLessThan(200)
    }
  })
})

describe('3. ⚠️ Une aide citée existe dans le référentiel', () => {
  it('aucune adresse d’aide orpheline', () => {
    //  Un lien vers une note qui n'existe pas ouvre la documentation sur rien :
    //  pire qu'aucun lien, parce qu'il promet une réponse.
    const ids = new Set(Object.values(AIDE).map((a) => a.id))
    for (const e of ECRANS) {
      for (const id of e.aide || []) {
        expect(ids.has(id), `${e.nom} cite ${id}`).toBe(true)
      }
    }
  })

  it('`aideDeLEcran` rend les adresses, et une route inconnue ne lève pas', () => {
    expect(aideDeLEcran('/heures-supplementaires')).toContain('heures-complementaires.taux')
    expect(aideDeLEcran('/route-qui-nexiste-pas')).toEqual([])
  })
})

describe('4. ⚠️ Le partage des rôles est cohérent', () => {
  it('un seul écran CALCULE la paie — sinon deux vérités', () => {
    //  C'est la règle qui a coûté le plus cher : deux chemins qui recalculent
    //  la même période finissent par diverger, et c'est le salarié qui porte
    //  l'écart.
    expect(ecransDuRole(ROLES.CALCUL)).toHaveLength(1)
    expect(ecransDuRole(ROLES.CALCUL)[0].route).toBe('/paie')
  })

  it('la documentation est un écran de RÉFÉRENCE, pas de réglage', () => {
    expect(ecranDeLaRoute('/documentation')?.role).toBe(ROLES.REFERENCE)
  })

  it('l’écran d’heures supplémentaires FIXE, il ne calcule pas', () => {
    //  Il porte le mot « heures » et le mot « paie » dans son voisinage : c'est
    //  exactement le genre de page qu'on serait tenté de laisser calculer.
    expect(ecranDeLaRoute('/heures-supplementaires')?.role).toBe(ROLES.REGLE)
  })

  it('chaque rôle connu est utilisé au moins une fois — pas de vocabulaire mort', () => {
    for (const role of Object.values(ROLES)) {
      expect(ecransDuRole(role).length, role).toBeGreaterThan(0)
    }
  })
})

describe('5. Un écran absent de la table reste lisible', () => {
  it('`ecranDeLaRoute` rend `null` au lieu de lever', () => {
    expect(ecranDeLaRoute('/une-route-non-documentee')).toBeNull()
    expect(ecranDeLaRoute(undefined)).toBeNull()
  })
})
