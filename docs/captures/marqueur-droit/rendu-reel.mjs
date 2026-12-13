/*  LE RENDU RÉEL — capture des composants tels qu'ils sont codés.

    ⚠️ CE SCRIPT NE DESSINE RIEN.
       Il monte les VRAIS composants, les rend en HTML, puis convertit ce HTML
       en image avec un navigateur sans tête. Ce que la planche montre est ce
       que l'utilisateur verra — pas une intention redessinée à la main.

    Comment : `vite-node` charge les composants (JSX, CSS, jetons), on écrit le
    HTML dans un fichier, puis `playwright` photographie la page.

    Usage : npx vite-node docs/captures/marqueur-droit/rendu-reel.mjs
*/
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ICI = dirname(fileURLToPath(import.meta.url))

const charger = async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const Conformite = (await import('../../../src/components/ConformiteTempsTravail.jsx')).default
  const Panneau = (await import('../../../src/components/PanneauDroit.jsx')).default
  return { React, renderToStaticMarkup, Conformite, Panneau }
}

const { React, renderToStaticMarkup, Conformite, Panneau } = await charger()

const CONFIG = {
  rate_normal: 12,
  rate_major: 35,
  rate_sunday: 60,
  rate_holiday: 60,
  calculation_mode: 'daily',
  daily_threshold_major: 10,
}

const blocConformite = renderToStaticMarkup(
  React.createElement(Conformite, { pays: 'BJ', config: CONFIG }),
)

const blocPanneau = renderToStaticMarkup(
  React.createElement(Panneau, {
    titre: 'Base de décompte des heures supplémentaires',
    pays: 'BJ',
    article: 'art. 147',
    verdict: 'Écart',
    ton: 'alerte',
    explication: 'Vous décomptez à la journée. La loi décompte à la semaine.',
    consequence:
      'Ce n’est pas une infraction : aucun texte n’interdit de décompter autrement. Mais ce n’est pas la loi.',
    surFermer: () => {},
  }),
)

/*  La page d'aperçu : les vrais composants, dans le vrai fond, avec les vrais
    jetons. Le cadre imite `ot-main` sans en dépendre. */
const page = (titre, sous, corps) => `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<title>${titre}</title>
<link rel="stylesheet" href="/src/styles/tokens.css">
<link rel="stylesheet" href="/src/index.css">
</head>
<body class="apercu">
  <main class="apercu-cadre">
    <h1>${titre}</h1>
    <p class="apercu-sous">${sous}</p>
    ${corps}
  </main>
</body></html>`

const CSS_APERCU = `
.apercu { background: var(--charte-sable); color: var(--charte-encre);
  font-family: var(--charte-police); padding: 34px 38px; }
.apercu-cadre { max-width: 1000px; }
.apercu h1 { font-size: var(--charte-taille-titre); font-weight: 700; margin: 0 0 6px; }
.apercu-sous { color: var(--charte-douce); font-size: var(--charte-taille-micro); margin: 0 0 26px; }
.apercu-bloc { margin-bottom: 34px; }
.apercu-etiquette { font-size: var(--charte-taille-micro); font-weight: 700;
  letter-spacing: .09em; text-transform: uppercase; color: var(--charte-douce); margin: 0 0 10px; }
/* La fenêtre modale est un portail : on neutralise son voile pour la photo. */
.apercu .ms-voile { position: static; background: none; padding: 0; }
.apercu .ms-fenetre { max-width: 100%; box-shadow: 3px 3px 0 0 var(--charte-encre); }
`

writeFileSync(join(ICI, 'apercu-1-conformite.html'),
  page('Le tableau, à la place des 609 mots',
    'Le vrai composant, monté avec un réglage béninois : 12 %, 35 %, 60 % au dimanche, décompte journalier.',
    `<div class="apercu-bloc">${blocConformite}</div>`))

writeFileSync(join(ICI, 'apercu-2-panneau.html'),
  page('Le panneau, quand on clique sur le marqueur',
    'Le vrai composant, avec les sources lues dans la fiche du Bénin.',
    `<div class="apercu-bloc">${blocPanneau}</div>`))

writeFileSync(join(ICI, 'apercu.css'), CSS_APERCU)
console.log('✓ deux pages d’aperçu écrites')
