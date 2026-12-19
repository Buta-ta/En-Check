/**
 * @vitest-environment jsdom
 *
 * 🕳️ LA PAGE BLANCHE — le 8 décembre au soir
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * `en-check.vercel.app` a servi une page blanche. Build vert, déploiement
 * READY, alias assigné : rien à voir avec Vercel ni Supabase. Le premier
 * rendu de `<App />` levait, React démontait tout, la racine restait vide.
 *
 * Ce fichier ne teste PAS le contexte d'entreprise : il monte la vraie
 * application et regarde si quelque chose apparaît. C'est le test qui
 * manquait, et sans lui les trois défauts du 8/12 sont passés sans un bruit.
 *
 * ⚠️ CE QU'IL PROUVE, ET CE QU'IL NE PROUVE PAS.
 *   Il prouve que `App` se monte et affiche quelque chose : la classe
 *   entière des plantages au premier rendu (prop mal nommée, contexte
 *   absent, provider vide) tombe ici.
 *   Il ne prouve pas que chaque page fonctionne — pour cela, il faut un
 *   utilisateur connecté et une base. Ici, on veut seulement « la racine
 *   n'est pas vide ».
 */

import { describe, it, expect, vi, beforeAll } from 'vitest'

//  L'application importe Supabase, Leaflet et html2pdf ; ces modules lisent
//  `import.meta.env` et le DOM dès l'import. On les neutralise : ce test
//  porte sur le MONTAGE, pas sur leurs services.
const factices = new Map()

function neutraliser(chemin, exporte) {
  factices.set(chemin, exporte)
}

beforeAll(() => {
  //  ⚠️ jsdom ne fournit ni l'un ni l'autre ; un navigateur, si. La page
  //  d'accueil observe ses sections pour les révéler au défilement.
  //  Sans ces doublures, on mesurerait un trou de jsdom, pas un défaut.
  class ObservateurNeutre {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() { return [] }
  }
  globalThis.IntersectionObserver = globalThis.IntersectionObserver || ObservateurNeutre
  globalThis.ResizeObserver = globalThis.ResizeObserver || ObservateurNeutre
  window.IntersectionObserver = window.IntersectionObserver || ObservateurNeutre
  window.ResizeObserver = window.ResizeObserver || ObservateurNeutre
  //  Même raison : jsdom n'implémente pas `matchMedia`, un navigateur oui.
  if (!window.matchMedia) {
    window.matchMedia = (requete) => ({
      matches: false,
      media: requete,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() { return false },
    })
  }

  //  ⚠️ `src/lib/supabase.js` LÈVE À L'IMPORT si les variables manquent.
  //  Le bac à sable et la CI n'ont pas de `.env` : on en pose un, factice,
  //  avant tout import. Sans cela, ce test échouerait pour une raison qui
  //  n'a rien à voir avec la page blanche — et il échouerait partout.
  process.env.VITE_SUPABASE_URL ||= 'https://exemple.supabase.co'
  process.env.VITE_SUPABASE_ANON_KEY ||= 'cle-anon-factice'
  if (typeof import.meta.env === 'object') {
    import.meta.env.VITE_SUPABASE_URL ||= 'https://exemple.supabase.co'
    import.meta.env.VITE_SUPABASE_ANON_KEY ||= 'cle-anon-factice'
  }

  //  Supabase : un client inerte qui ne répond jamais.
  const jamais = () => new Promise(() => {})
  neutraliser('../../lib/supabase', {
    supabase: {
      auth: {
        getSession: jamais,
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: jamais,
      },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: jamais }) }) }),
      rpc: jamais,
      channel: () => ({ on() { return this }, subscribe() { return this } }),
      removeChannel: () => {},
    },
  })

  //  Carte et PDF : de vraies dépendances navigateur, hors sujet ici.
  neutraliser('react-leaflet', {
    MapContainer: ({ children }) => children || null,
    TileLayer: () => null,
    Marker: () => null,
    Popup: () => null,
    useMap: () => ({ setView() {}, fitBounds() {} }),
  })
  neutraliser('leaflet', { default: {}, marker: () => ({}), divIcon: () => ({}) })
  neutraliser('html2pdf.js', { default: () => ({ from: () => ({ save: () => {} }) }) })
})

describe('l’application se monte au démarrage', () => {
  //  ⚠️ Le montage de l'application entière prend ~6 s en jsdom ; le délai
  //  par défaut de Vitest (5 s) le couperait, et on lirait un échec de
  //  lenteur au lieu du vrai résultat.
  it('la racine n’est pas vide — sinon, c’est la page blanche', { timeout: 20000 }, async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { act } = await import('react')

    //  Le vrai `App` : c'est lui que le navigateur monte.
    const { default: App } = await vi.importActual('../../App.jsx')

    const hote = document.createElement('div')
    hote.id = 'racine-test'
    document.body.appendChild(hote)

    const erreurs = []
    const consoleError = console.error
    console.error = (...args) => {
      erreurs.push(args.map((a) => (a && a.message) || String(a)).join(' '))
    }

    let racine
    try {
      //  ⚠️ RENDU SYNCHRONE, ET C'EST DÉLIBÉRÉ. Avec un `act` asynchrone,
      //  on attendrait une promesse que la base simulée ne résout jamais —
      //  le test expirerait au lieu de mesurer. Or la page blanche du 8/12
      //  se jouait AVANT la moindre requête : au premier rendu.
      racine = createRoot(hote)
      await act(async () => {
        racine.render(React.createElement(App))
      })
    } catch (e) {
      console.error = consoleError
      //  React 19 agrège : `AggregateError.errors` porte le vrai message.
      const internes = (e && e.errors) || []
      const detail = internes.length
        ? internes
            .map((x) => String((x && (x.stack || x.message)) || x).split('\n').slice(0, 4).join(' / '))
            .join('\n---\n')
            .slice(0, 1200)
        : String((e && (e.stack || e.message)) || e).slice(0, 900)
      throw new Error(
        `Le montage de <App /> a levé.\n${detail}\n` +
          `C'est exactement la page blanche du 8 décembre.`,
      )
    }
    console.error = consoleError

    //  ⚠️ LA SEULE ASSERTION QUI COMPTE. Une racine vide = un écran vide.
    expect(hote.innerHTML.trim().length).toBeGreaterThan(0)

    //  Et aucune erreur de rendu ne doit avoir été avalée en silence :
    //  React 19 console.error les plantages qu'il rattrape.
    const plantages = erreurs.filter((e) =>
      /Provider|contexte|Context|undefined is not|cannot read/i.test(e),
    )
    expect(plantages, plantages.join(' | ')).toHaveLength(0)

    try { racine.unmount() } catch {
      // La racine a pu être démontée par le rendu qui a levé l'erreur.
    }
    hote.remove()
  })
})
