// src/pages/__tests__/routesDocumentation.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚨 LA PAGE DOCUMENTATION ÉTAIT VIDE, ET AUCUN TEST NE L'A VU.
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUI S'EST PASSÉ — c'est la vraie leçon, pas un détail de syntaxe.
//
//   La route `/documentation` avait été insérée AU MILIEU du JSX de la route
//   `/signaux`, entre `<Signaux />` et son `</AdminRoute>`. React accepte
//   `<Route>` comme enfant de n'importe quel composant : aucune erreur de
//   compilation, aucun avertissement. Elle était simplement DANS l'élément de
//   `/signaux` au lieu d'être sa sœur. `<Routes>` ne la voyait pas. L'adresse
//   tombait sur une page vide, et c'est l'utilisateur qui l'a découvert.
//
//   ⚠️ `ecrans.test.js` lisait `App.jsx` par expression régulière : il trouvait
//      `path="/documentation"` et se déclarait satisfait. **Une route peut être
//      écrite et ne pas exister.** Chercher du texte dans le source ne prouve
//      rien sur l'arbre que React reçoit.
//
// ⚠️ DONC ICI ON MESURE LA POSITION RÉELLE DE CHAQUE ROUTE DANS LE SOURCE.
//
//   JSX ne dit pas « ceci est un enfant de <Routes> ». Mais après compilation,
//   chaque `<Route>` est un appel `React.createElement(Route, {...})` et la
//   profondeur de parenthèses dit sa position. Toutes les routes déclarées
//   directement sous `<Routes>` ont la MÊME profondeur. Une route avalée par
//   une autre page est plus profonde — et c'est exactement le défaut.
//
//   C'est une mesure, pas une convention : sur la version cassée,
//   `/documentation` était à 9 quand `/paie` était à 7.
// ═══════════════════════════════════════════════════════════════════════════

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const RACINE = path.resolve(__dirname, '../../..')
const APP = fs.readFileSync(path.join(RACINE, 'src/App.jsx'), 'utf8')

/**
 * La profondeur d'ACCOLADES au moment où chaque `path="…"` apparaît.
 *
 * ⚠️ POURQUOI LES ACCOLADES, ET PAS LES PARENTHÈSES APRÈS COMPILATION.
 * Ma première version compilait `App.jsx` avec `esbuild` et mesurait les
 * parenthèses de `React.createElement`. Elle était juste — et elle a cassé la
 * CI : `esbuild` n'est PAS une dépendance déclarée du dépôt, c'est une
 * dépendance transitive de Vite. Elle existe dans mon `node_modules`, pas
 * dans une installation propre. **Un test ne doit pas dépendre d'un paquet
 * que `package.json` ne promet pas.**
 *
 * Les accolades disent la même chose directement dans le source : `element={`
 * ouvre un niveau, et son `}` le referme. Une route posée à côté de ses
 * sœurs vit au même niveau qu'elles ; une route avalée par l'élément d'une
 * autre vit un niveau plus bas.
 *
 * Sur la version cassée : `/documentation` à 5, toutes les autres à 4.
 * Sur la version réparée : 4 partout.
 */
function profondeurs(src) {
  const pos = {}
  let i = 0
  let d = 0
  while (i < src.length) {
    // un commentaire JSX peut contenir des accolades : on le saute entier
    if (src.startsWith('{/*', i)) {
      const fin = src.indexOf('*/}', i)
      i = fin < 0 ? src.length : fin + 3
      continue
    }
    const c = src[i]
    if (c === '"' || c === "'") {
      // une chaîne ne compte pas : `">"` ou `"{"` dans un libellé décalerait tout
      const q = c
      i += 1
      while (i < src.length && src[i] !== q) i += src[i] === '\\' ? 2 : 1
      i += 1
      continue
    }
    if (c === '{') d += 1
    else if (c === '}') d -= 1
    else if (src.startsWith('path="', i) && /<Route\b/.test(src.slice(Math.max(0, i - 60), i))) {
      const m = /^path="([^"]+)"/.exec(src.slice(i))
      if (m && !(m[1] in pos)) pos[m[1]] = d
    }
    i += 1
  }
  return pos
}

const POS = profondeurs(APP)

/*  Les routes de référence : déclarées à la racine de `<Routes>` depuis
    toujours, et dont on sait qu'elles fonctionnent. */
const TEMOINS = ['/dashboard', '/employes', '/pointages', '/paie', '/contrats']

describe('1. 🚨 AUCUNE ROUTE N’EST AVALÉE PAR UNE AUTRE', () => {
  it('les routes témoins sont toutes à la même profondeur', () => {
    const d = new Set(TEMOINS.map((r) => POS[r]))
    expect(d.size, `profondeurs : ${TEMOINS.map((r) => `${r}=${POS[r]}`).join(', ')}`).toBe(1)
  })

  it('/documentation est à la profondeur d’une route de premier niveau', () => {
    expect(POS['/documentation'], 'la route n’est peut-être pas déclarée').toBeDefined()
    //  ⚠️ C'est l'assertion qui aurait attrapé le défaut : 9 au lieu de 7.
    expect(POS['/documentation']).toBe(POS['/paie'])
  })

  it('/signaux est restée intacte après la réparation', () => {
    expect(POS['/signaux']).toBe(POS['/paie'])
  })
})

describe('2. ⚠️ TOUTES les routes déclarées sont au premier niveau', () => {
  it('aucune route n’est plus profonde que les témoins', () => {
    const ref = POS['/paie']
    const fautives = Object.entries(POS).filter(([, d]) => d !== ref)
    expect(
      fautives,
      `routes hors du premier niveau : ${fautives.map(([r, d]) => `${r} (profondeur ${d}, attendu ${ref})`).join(', ')}`,
    ).toEqual([])
  })
})

describe('3. La page de documentation est bien montée par sa route', () => {
  it('la route rend le composant Documentation, et lui seul', () => {
    const bloc = APP.slice(APP.indexOf('path="/documentation"'))
    const rendu = bloc.slice(0, bloc.indexOf('path="/paie"'))
    expect(rendu).toMatch(/Documentation/)
    //  ⚠️ Le défaut exact : la route se retrouvait DANS `/signaux`, donc
    //     c'est `Signaux` qui se montait à son adresse. On vérifie qu'aucun
    //     autre écran ne s'invite dans son élément.
    expect(rendu).not.toMatch(/Signaux/)
  })
})
