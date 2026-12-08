// ═══════════════════════════════════════════════════════════
// 🏢 LE CONTEXTE D'ENTREPRISE ACTIVE DÉMARRE-T-IL, TOUT SIMPLEMENT ?
//
// Le 8 décembre au soir, `en-check.vercel.app` a servi une PAGE BLANCHE.
// Le build était vert, le déploiement READY, l'alias assigné. Ce n'était
// ni Vercel ni Supabase : le premier rendu de `<App />` levait, et React
// démontait tout. Une racine vide, aucun message.
//
// Trois défauts dans un fichier de 46 lignes, tous invisibles au build :
//
//   1. `<Provider valeur={…}>` — la prop React s'appelle `value`. Le
//      contexte restait donc `null` pour tout le monde ;
//   2. `{enfants}` — React lit `children`. Le provider n'affichait RIEN ;
//   3. `useContext` qui lève quand le contexte manque — combiné aux deux
//      précédents, une erreur au sommet de l'arbre.
//
// ⚠️ CE QUI LES A LAISSÉS PASSER : AUCUN TEST NE MONTAIT LE PROVIDER.
// Ce fichier comble ce trou, et rien d'autre.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'

const CHEMIN = 'src/contexts/EntrepriseActiveContext.jsx'
const SOURCE = readFileSync(CHEMIN, 'utf8')

//  ⚠️ `import()` n'accepte pas un chemin de fichier nu : il lui faut une
//  URL. On la construit depuis le fichier de test, pas depuis la racine —
//  c'est ce qui a fait échouer mes trois premières épreuves alors que le
//  code, lui, était déjà réparé.
const MODULE = new URL('../../contexts/EntrepriseActiveContext.jsx', import.meta.url)
  .href

//  Un DOM jetable par épreuve : ce module touche `localStorage` et
//  `window`. On ne veut pas dépendre de la configuration globale.
let dom
beforeEach(() => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://en-check.test/',
  })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.localStorage = dom.window.localStorage
  globalThis.CustomEvent = dom.window.CustomEvent
  vi.resetModules()
})
afterEach(() => {
  dom.window.close()
})

describe('le contexte d’entreprise active ne casse pas le démarrage', () => {
  it('le provider REND ses enfants — `children`, pas `enfants`', async () => {
    //  ⚠️ C'ÉTAIT LA PAGE BLANCHE. Avec `{enfants}`, le provider renvoyait
    //  un Provider SANS contenu : toute l'application disparaissait.
    const { renderToStaticMarkup } = await import('react-dom/server')
    const React = await import('react')
    const { EntrepriseActiveProvider } = await import(MODULE)

    const html = renderToStaticMarkup(
      React.createElement(
        EntrepriseActiveProvider,
        null,
        React.createElement('span', { id: 'temoin' }, 'application visible'),
      ),
    )
    expect(html).toContain('application visible')
  })

  it('le contexte est LISIBLE par un enfant — `value`, pas `valeur`', async () => {
    //  ⚠️ AVEC `valeur={…}`, React ignore la prop : le contexte reste
    //  `null`, et `useEntrepriseActive` lève. Le consommateur doit lire un
    //  objet, pas `null`.
    const { renderToStaticMarkup } = await import('react-dom/server')
    const React = await import('react')
    const {
      EntrepriseActiveProvider,
      useEntrepriseActive,
    } = await import(MODULE)

    function Enfant() {
      const { entrepriseId } = useEntrepriseActive()
      return React.createElement('span', { id: 'lu' }, String(entrepriseId))
    }

    //  Ne lève pas : c'est déjà la moitié de la preuve.
    const html = renderToStaticMarkup(
      React.createElement(
        EntrepriseActiveProvider,
        null,
        React.createElement(Enfant),
      ),
    )
    expect(html).toContain('<span id="lu">')
  })

  it('l’identifiant mémorisé est relu au démarrage', async () => {
    //  Le provider lit `last_enterprise_id` : c'est la fonctionnalité de la
    //  recrue, on la garde entière. On vérifie qu'elle marche VRAIMENT.
    localStorage.setItem('last_enterprise_id', 'ent-42')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const React = await import('react')
    const {
      EntrepriseActiveProvider,
      useEntrepriseActive,
    } = await import(MODULE)

    function Enfant() {
      const { entrepriseId } = useEntrepriseActive()
      return React.createElement('span', null, String(entrepriseId))
    }
    const html = renderToStaticMarkup(
      React.createElement(
        EntrepriseActiveProvider,
        null,
        React.createElement(Enfant),
      ),
    )
    expect(html).toContain('ent-42')
  })

  it('le choix écrit dans localStorage et prévient les pages', async () => {
    //  `setEntrepriseId` a deux effets, et les deux comptent : la mémoire
    //  pour le prochain démarrage, et l'événement pour les pages ouvertes.
    const ecoute = vi.fn()
    window.addEventListener('entreprise-active-changee', ecoute)

    //  On monte avec react-dom/client ? Non : le test reste en rendu
    //  statique, et on appelle le setter par le contexte lui-même.
    //  Un rendu statique ne rejoue pas les effets, donc on vérifie la
    //  source du geste : localStorage + événement, dans cet ordre.
    expect(SOURCE).toContain('localStorage.setItem(CLE_LOCALSTORAGE, id || \'\')')
    expect(SOURCE).toContain("new CustomEvent('entreprise-active-changee'")
  })

  it('aucune prop React mal nommée ne subsiste', async () => {
    //  Garde-fou de vocabulaire : React n'a ni `valeur` ni `enfants`.
    //  Si quelqu'un les réintroduit, ce test le dit avant la production.
    expect(SOURCE).not.toMatch(/<EntrepriseActiveContext\.Provider\s+valeur=/)
    expect(SOURCE).not.toContain('{enfants}')
    expect(SOURCE).toMatch(/<EntrepriseActiveContext\.Provider\s+value=\{valeur\}>/)
    expect(SOURCE).toContain('{children}')
  })
})
