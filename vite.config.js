import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'fs'
import { env } from 'node:process'

export default defineConfig({
  // Vite n'expose pas les variables Vercel à l'app par défaut : on ne transmet
  // que l'environnement non sensible, pour activer la démo sur les Preview.
  define: {
    'import.meta.env.VITE_VERCEL_ENV': JSON.stringify(env.VERCEL_ENV || ''),
  },
  plugins: [
    react(),
    VitePWA({
      // ⚠️ 'prompt' (et non 'autoUpdate') : avec autoUpdate, un onglet SPA
      //    laissé ouvert ne vérifie JAMAIS les mises à jour (le check ne se
      //    fait que sur chargement de document) → l'app restait « en arrière »
      //    sur l'ancien bundle, sans aucun signal pour l'utilisateur
      //    (incident 12/11 : dashboard Kente invisible en prod). En prompt,
      //    le toast « Nouvelle version disponible » apparaît et l'utilisateur
      //    décide quand basculer. registerSW.js relance la vérification
      //    (retour d'onglet + toutes les 2 min) pour les onglets ouverts.
      registerType: 'prompt',
      
      includeAssets: ['favicon.ico', 'pwa-192x192.png', 'pwa-512x512.png'],
      
      workbox: {
        // `geojson` : le monde dessiné de la carte doit rester disponible
        // hors ligne, sinon la carte retombe encore sur un écran vide.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,geojson}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // L'app principale dépasse déjà 4 Mo non compressés; garder le bundle précaché hors ligne.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
            // Auth, REST/RPC, Edge and signed Storage responses must not
            // survive authorization changes through an offline cache fallback.
            handler: 'NetworkOnly'
          },
          {
            urlPattern: /^https:\/\/unpkg\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'cdn-cache',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 365 * 24 * 60 * 60
              }
            }
          }
        ]
      },
      
      manifest: {
        name: 'En-Check Admin',
        short_name: 'En-Check',
        description: 'Gestion de pointage - Administration',
        //  08/12 : les deux teintes du manifeste passent aux jetons de D-001.
        //  L'ancienne barre (#3D2B1F / #E5D4C0) était une paire pré-charthe,
        //  désaccordée du sable et de l'espresso de l'application.
        theme_color: '#2A1708',
        background_color: '#F3E9DA',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        id: '/',
        lang: 'fr',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ],
        screenshots: [
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            form_factor: 'narrow',
            label: 'Dashboard En-Check'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            form_factor: 'wide',
            label: 'Dashboard En-Check'
          }
        ]
      },
      
      devOptions: {
        enabled: true,
        type: 'module'
      }
    })
  ],
  
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // ⚠️ Le chunk « react-vendor » ne contient QUE react, react-dom et
            //    scheduler — leur closure complète en prod, sans aucun import
            //    sortant vers un autre chunk.
            //    L'ancien `id.includes('react')` aspirait aussi react-router,
            //    lucide-react et qrcode.react : le chunk réimportait alors
            //    « vendor » (@remix-run/router) pendant que recharts (vendor)
            //    réimportait « react-vendor » (react) → BOUCLE d'évaluation
            //    entre chunks → React non initialisé quand recharts démarre →
            //    « Cannot read properties of undefined (reading 'forwardRef') »
            //    à l'ouverture de l'app (réglé 12/11).
            //    On identifie le paquet par son nom exact (racine de
            //    node_modules), jamais par sous-chaîne.
            const m = id.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(@[^/]+\/)?([^/]+)/)
            const pkg = m ? `${m[1] || ''}${m[2]}` : ''
            if (pkg === 'react' || pkg === 'react-dom' || pkg === 'scheduler') return 'react-vendor'
            if (pkg.startsWith('@supabase')) return 'supabase-vendor'
            return 'vendor'
          }
        }
      }
    }
  },
  
  resolve: {
    alias: {
      // ⚠️ RETIRÉ le 26/09/2026 — cet alias pointait vers un fichier INTERNE de @supabase/supabase-js
      //    ('dist/module/index.js'). Ce fichier n'existe PLUS depuis la version 2.90.0 (aujourd'hui : 2.109.0).
      //    Tant que package-lock.json fige 2.87.3, le build passe — mais dès un « npm update »,
      //    une suppression du lock ou une installation vierge, le build meurt sur :
      //      Could not load @supabase/supabase-js/dist/module/index.js : ENOENT
      //    Vite résout maintenant le paquet par son champ « exports » officiel (dist/index.mjs) : testé, OK.
      //    Pour revenir en arrière : décommenter la ligne ci-dessous.
      // '@supabase/supabase-js': '@supabase/supabase-js/dist/module/index.js'
    }
  },
  
    // ─────────────────────────────────────────────────────────────────────────
  //  SERVEUR LOCAL (ta machine seulement)
  // ─────────────────────────────────────────────────────────────────────────
  //  Le HTTPS local sert à tester l'appareil photo et la géolocalisation.
  //  MAIS les certificats vivent dans .cert/, un dossier exclu par .gitignore :
  //  il n'existe donc PAS sur Vercel. Les lire sans vérifier leur présence
  //  faisait mourir le build ENTIER avant même la compilation :
  //      Error: ENOENT: no such file or directory, open './.cert/localhost-key.pem'
  //
  //  On ne les lit donc QUE s'ils existent. Vercel gère son propre HTTPS :
  //  il n'y a rien à configurer de ce côté-là.
  //
  //  ⏱️ DÉLAI DES TESTS — POURQUOI 25 SECONDES
  //
  //  Vitest accorde 5 s par test par défaut. C'est juste pour du code pur, et
  //  faux pour nos tests de migration : ils démarrent un PostgreSQL EN MÉMOIRE
  //  (PGlite) puis rejouent le fichier SQL complet. Un seul démarrage mesure
  //  ~2,8 s sur une machine de développement — soit 56 % du budget avant même
  //  d'avoir posé une assertion. Sur un runner CI, plus lent et partagé, il
  //  dépasse 5 s.
  //
  //  Mesuré le 11/12/2026 : `paysObligatoireSql.test.js` → « Test timed out in
  //  5000ms » en CI alors qu'il passe en local. Le test n'a rien de fautif :
  //  c'est le budget qui est mal calibré. Cinquante fichiers de tests SQL sont
  //  dans ce cas ; régler le délai fichier par fichier aurait laissé le
  //  cinquante-et-unième retomber dans le piège.
  //
  //  ⚠️ Un délai plus long ne masque pas une régression : il ne change rien à
  //  la vitesse d'un test qui échoue — une assertion fausse tombe toujours
  //  immédiatement. Il ne protège que du démarrage du moteur.
  //
  //  En résumé :
  //      en local  → .cert/ présent  → HTTPS activé  (comme avant, aucun changement)
  //      sur Vercel→ .cert/ absent   → HTTPS ignoré  (le build passe enfin)
  test: {
    // Les tests qui construisent le client Supabase reçoivent des valeurs
    // factices limitées à localhost : aucun .env ni accès à un projet live.
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: 'test-placeholder',
    },
    //  25 s : le temps de démarrer PGlite sur un runner CI chargé, avec une
    //  marge nette au-dessus des ~3 s mesurés en local. Voir l'en-tête.
    testTimeout: 25_000,
    //  Une suite qui démarre cinquante Postgres ne tient pas dans 10 s.
    hookTimeout: 25_000,
  },
  server: (() => {
    const cle = './.cert/localhost-key.pem'
    const cert = './.cert/localhost.pem'
    if (fs.existsSync(cle) && fs.existsSync(cert)) {
      return {
        https: {
          key: fs.readFileSync(cle),
          cert: fs.readFileSync(cert),
        },
        host: '0.0.0.0',
        port: 5173,
        allowedHosts: ['.e2b.app'],
      }
    }
    return { host: '0.0.0.0', port: 5173, allowedHosts: ['.e2b.app'] }
  })(),
})