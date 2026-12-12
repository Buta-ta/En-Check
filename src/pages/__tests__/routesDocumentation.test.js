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
// ⚠️ DONC ICI ON COMPILE ET ON MESURE LA POSITION RÉELLE DANS L'ARBRE.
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
import { transformSync } from 'esbuild'

const RACINE = path.resolve(__dirname, '../../..')
const APP = fs.readFileSync(path.join(RACINE, 'src/App.jsx'), 'utf8')

/** La profondeur de parenthèses à laquelle chaque `path: "…"` apparaît. */
function profondeurs(code) {
  const pos = {}
  let i = 0
  let d = 0
  let chaine = null
  while (i < code.length) {
    const c = code[i]
    if (chaine) {
      if (c === '\\') i += 2
      else { if (c === chaine) chaine = null; i++ }
      continue
    }
    if (c === '"' || c === "'" || c === '`') { chaine = c; i++; continue }
    if (c === '(') d++
    else if (c === ')') d--
    else if (c === 'p' && code.startsWith('path: "', i)) {
      const m = /^path: "([^"]+)"/.exec(code.slice(i, i + 200))
      if (m && !(m[1] in pos)) pos[m[1]] = d
    }
    i++
  }
  return pos
}

const COMPILE = transformSync(APP, { loader: 'jsx', jsx: 'transform' }).code
const POS = profondeurs(COMPILE)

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
    const bloc = COMPILE.slice(COMPILE.indexOf('path: "/documentation"'))
    const rendu = bloc.slice(0, bloc.indexOf('path: "/paie"'))
    expect(rendu).toMatch(/Documentation/)
    //  ⚠️ Le défaut exact : la route se retrouvait DANS `/signaux`, donc
    //     c'est `Signaux` qui se montait à son adresse. On vérifie qu'aucun
    //     autre écran ne s'invite dans son élément.
    expect(rendu).not.toMatch(/Signaux/)
  })
})
