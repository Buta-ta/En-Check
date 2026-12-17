// ═══════════════════════════════════════════════════════════════════════════
//  🧱 L'EN-TÊTE BENTO — ce qu'il doit tenir
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ LE DÉFAUT D'ORIGINE, POUR MÉMOIRE.
//
//     La page affichait « Heures supplémentaires » DEUX FOIS : une fois dans
//     `PageHeader` (blanc, sur une barre noire hors charte), une fois en `<h1>`
//     brun dans le contenu, séparées par le bandeau bogolan. Le tissu avait
//     l'air d'une frontière entre deux pages, et un lecteur d'écran annonçait
//     deux titres de niveau 1 pour un seul écran.
//
//     Ces tests empêchent les trois morceaux du retour en arrière : un second
//     titre, un second `<h1>`, un bandeau isolé entre les deux.
// ═══════════════════════════════════════════════════════════════════════════

import { it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { MemoryRouter } from 'react-router-dom'
import EnTeteBento from '../EnTeteBento'

const rendre = (props) => renderToStaticMarkup(
  <MemoryRouter><EnTeteBento {...props} /></MemoryRouter>,
)

const lire = (chemin) => readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')

it('⚠️ ne pose qu’UN titre de niveau 1', () => {
  const html = rendre({ titre: 'Heures supplémentaires' })
  expect((html.match(/<h1/g) || []).length).toBe(1)
  expect(html).toContain('Heures supplémentaires')
})

it('⚠️ le détail est optionnel — pas de ligne vide quand il n’y a rien de vrai', () => {
  //  Une phrase de promesse (« comprendre les dépassements ») ne vaut pas
  //  mieux qu'une ligne vide : elle ne peut pas être fausse, donc elle
  //  n'apprend rien.
  expect(rendre({ titre: 'Heures supplémentaires' })).not.toContain('eb-detail')
  expect(rendre({ titre: 'Heures supplémentaires', detail: 'Bénin · 13 décembre 2026' }))
    .toContain('Bénin · 13 décembre 2026')
})

it('le retour est un bouton nommé, pas une flèche muette', () => {
  const html = rendre({ titre: 'X' })
  expect(html).toContain('aria-label="Retour au tableau de bord"')
  expect(html).toContain('<button')
})

it('la tuile d’action se désactive quand elle ne peut pas agir', () => {
  const html = rendre({
    titre: 'X',
    action: { libelle: 'Exporter CSV', onClick: () => {}, desactive: true },
  })
  expect(html).toMatch(/<button[^>]*disabled=""/)
  expect(html).toContain('Exporter CSV')
})

it('⚠️ le tissu vient du COMPOSANT de toile, pas d’une image recopiée', () => {
  /*  ⚠️ CE TEST A CHANGÉ LE 13/12/2026, ET POUR UNE BONNE RAISON.
   *
   *     La première version recollait elle-même quatre `background-image`
   *     dans sa feuille. Le rendu demandé, lui, est celui de Paie : un cadre
   *     unique sur tout le tour, posé par `PageCulturalBand`. Recopier
   *     l'image en dur, c'était accepter que des bandeaux 2D et un cadre 4
   *     côtés divergent un jour sans que personne ne le voie.
   *
   *     Le tissu vient donc de la SEULE source des motifs
   *     (`culturalMotif.js`, qui renvoie le bogolan pour `/paie`), et c'est
   *     cela que le test tient.
   */
  const jsx = lire('components/EnTeteBento.jsx')
  expect(jsx).toContain("import PageCulturalBand from './PageCulturalBand'")
  expect(jsx).toContain('pathname="/paie"')
  expect(jsx).toContain('placement="cadre"')
})

it('⚠️ aucune couleur en dur, aucune ombre floue (C1 et C9)', () => {
  const css = lire('components/EnTeteBento.css')
  expect(css.match(/#[0-9A-Fa-f]{3,8}\b/g) || []).toEqual([])
  /*  ⚠️ UNE SEULE EXCEPTION, ET ELLE EST HÉRITÉE DE PAIE : la bande de colle
      est écrite `rgba(42, 23, 8, 0.14)` — l'encre à 14 % — dans
      `PaieWorkspace.css`. La charte C1 interdit les teintes INVENTÉES ; celle
      ci n'est pas inventée, elle est posée par la référence. On vérifie donc
      qu'il n'y en a qu'UNE, et que c'est bien celle-là — pas qu'il n'y en a
      aucune. La recopier en jeton changerait le rendu de la colle. */
  const teintes = [...new Set(css.match(/\b(?:rgb|rgba|hsl|hsla)\([^)]*\)/g) || [])]
  expect(teintes).toEqual(['rgba(42, 23, 8, 0.14)'])
  expect(css).not.toMatch(/blur\(/)
  expect(css).toContain('3px 3px 0 var(--charte-encre)')
  expect(css).toContain('7px 7px 0 var(--charte-encre)')
})

it('⚠️ les rayons viennent des jetons de la charte', () => {
  const css = lire('components/EnTeteBento.css')
  /*  ⚠️ LE COIN CARRÉ DE PAIE EST UNE EXCEPTION ASSUMÉE, ET UNE SEULE.
      `border-radius: 0 6px 6px 6px` : le coin haut-gauche de la planche est
      CARRÉ, c'est là que l'intercalaire entre dans la feuille. Un rayon
      arrondi y laisserait voir le sable entre les deux — la raison est dans
      `PaieWorkspace.css`, elle est la même ici. Toute autre valeur est
      refusée. */
  const EXCEPTIONS = ['0 6px 6px 6px', '0 5px 5px 5px']
  const rayons = [...css.matchAll(/border-radius:\s*([^;]+);/g)].map((m) => m[1].trim())
  expect(rayons.length).toBeGreaterThan(0)
  let exceptions = 0
  for (const r of rayons) {
    if (EXCEPTIONS.includes(r)) { exceptions += 1; continue }
    expect(r, `rayon hors charte : ${r}`).toMatch(/^var\(--charte-rayon-(champ|carte|badge|tuile|pilule)\)$/)
  }
  //  Les deux coins carrés de Paie : la planche (6) et sa toile (5).
  expect(exceptions, 'les deux coins carrés de la planche').toBe(2)
})

it('⚠️ l’écran ne remonte plus `PageHeader` ni un bandeau isolé', () => {
  //  Le bandeau isolé entre deux titres était la cause du « frontière entre
  //  deux pages ». Deux bandeaux restent légitimes sur cette page : ceux de
  //  l'écran de chargement, qui n'ont pas de titre à séparer.
  const page = lire('pages/HeuresSupplementaires.jsx')
  //  ⚠️ On cherche l'IMPORT et le MONTAGE, pas le mot : le commentaire qui
  //     explique la correction cite `PageHeader` en toutes lettres, et une
  //     recherche de mot le confondrait avec le retour du défaut.
  expect(page).not.toMatch(/^import PageHeader/m)
  expect(page).not.toMatch(/<PageHeader/)
  expect(page, 'le bandeau isolé entre deux titres a disparu').not.toMatch(/<div className="ot-bandeau-bogolan" \/>\s*<main/)
  expect(page).toContain('<EnTeteBento')
  expect(page).toContain('<EnTeteBento')
})

it('⚠️ ne réintroduit pas la rubrique ni l’étape — retirées le 13/12/2026', () => {
  /*  ⚠️ CE QUE LE RESPONSABLE A RETIRÉ, MOT POUR MOT : « Vue d'ensemble »,
   *     « Étape 1 sur 1 », « toutes les rubriques sont ici ».
   *
   *     Ces trois textes étaient recopiés de Paie, où ils ont un sens : sept
   *     rubriques, donc une étape et une suite. Sur cet écran il n'y a qu'une
   *     page, et ils ne disaient rien que la page ne dise déjà. Le cartouche
   *     répétait même le mot du titre.
   *
   *     Le test tient les deux côtés : les textes partent, ET le composant ne
   *     doit pas les rendre par accident si on lui repasse les props d'avant.
   */
  const html = rendre({
    titre: 'Heures supplémentaires',
    detail: 'Bénin · 13 décembre 2026',
    sous: { rubrique: 'Vue d’ensemble', etape: { rang: 1, sur: 1, suivante: 'X' }, modules: 'Heures supplémentaires' },
  })
  expect(html).not.toContain('Vue d’ensemble')
  expect(html).not.toContain('Étape')
  expect(html).not.toContain('sur 1')
  expect(html).not.toContain('eb-rubrique-cartouche')
  expect(html).not.toContain('eb-etape')
  expect(html).not.toContain('eb-jauge')
  //  ce qui reste : la période, et le module réellement ouvert
  expect(html).toContain('Bénin · 13 décembre 2026')
  expect(html).toContain('Heures supplémentaires')
  expect(html).toContain('Modules actifs')
})

it('⚠️ l’écran ne passe plus de rubrique ni d’étape au composant', () => {
  const page = lire('pages/HeuresSupplementaires.jsx')
  expect(page).not.toContain("rubrique: '")
  expect(page).not.toMatch(/etape:\s*\{/)
  expect(page).toContain("sous={{ modules: 'Heures supplémentaires' }}")
})

it.each(['cadre', 'personnage', 'fixe'])('ne montre plus le lien compteur ni sa cloche en mode %s', modeSignal => {
  const props = { titre: 'X', sous: { modules: 'Heures supplémentaires' }, modeSignal }
  for (const notifications of [1, 2, 50]) {
    const html = rendre({ ...props, notifications, notificationsDisponibles: true })
    expect(html).not.toContain('notification à lire')
    expect(html).not.toContain('notifications à lire')
    expect(html).not.toContain('href="/dashboard"')
    expect(html).not.toContain('class="eb-notifications"')
    expect(html).not.toContain('🔔')
    expect(html).toContain('Notifications non lues') // accessible status, not a counter link
    if (modeSignal !== 'personnage') expect(html).toContain('eb-cadre--notifications')
    else expect(html).not.toContain('eb-cadre--notifications')
    expect(html).toContain('Modules actifs')
  }
  expect(rendre({ ...props, notificationsDisponibles: false })).toContain('Notifications indisponibles')
})

it('en sombre, les surfaces et le double feutre restent contrastés ; le mouvement peut être désactivé', () => {
  const css = lire('components/EnTeteBento.css')
  expect(css).toContain("[data-theme='dark'] .eb-bandeau button.eb-retour")
  expect(css).toContain('background: var(--charte-surface2)')
  expect(css).toContain("[data-theme='dark'] .eb-feutre::after { background: var(--charte-espresso)")
  expect(css).toContain('prefers-reduced-motion: reduce')
  expect(css).toContain('--eb-couleur-feutre: var(--charte-erreur)')
  expect(css).toContain('--eb-couleur-feutre: var(--charte-succes)')
  expect(css).not.toContain('eb-parcours')
  expect(css).not.toContain('eb-lumiere')
})


it('le vert ne s’allume que pour une liste vide confirmée, jamais pour un état inconnu', () => {
  const props = { titre: 'X', sous: { modules: 'Heures supplémentaires' } }
  const inconnu = rendre(props)
  expect(inconnu).not.toContain('eb-cadre--aucune-notification')
  expect(inconnu).not.toContain('eb-cadre--notifications')
  const indisponible = rendre({ ...props, notificationsDisponibles: false })
  expect(indisponible).not.toContain('eb-cadre--aucune-notification')
  expect(indisponible).toContain('Notifications indisponibles')
  const vide = rendre({ ...props, notificationsDisponibles: true })
  expect(vide).toContain('eb-cadre--aucune-notification')
  expect(vide).toContain('eb-annonce-lecteur')
  expect(vide).toContain('Aucune notification à lire')
  expect(vide).not.toContain('href="/dashboard"')
  expect(vide).not.toContain('eb-lumiere')
})


it('le double trait du cadre clignote en clair comme en sombre, sauf mouvement réduit', () => {
  const css = lire('components/EnTeteBento.css')
  for (const theme of ['light', 'dark']) {
    for (const etat of ['aucune-notification', 'notifications']) {
      expect(css).toContain(`[data-theme='${theme}'] .eb-cadre--${etat}`)
    }
  }
  expect(css).toMatch(/animation:\s*eb-feutre-clignote\s+3s/)
  expect(css).toMatch(/prefers-reduced-motion:\s*reduce[\s\S]*eb-cadre--notifications\s*\{\s*animation:\s*none/)
})

it('le choix fixe conserve le statut du cadre', () => {
  const html = rendre({ titre: 'Heures supplémentaires', notificationsDisponibles: true, notifications: 1, clignotement: false })
  expect(html).toContain('eb-cadre--notifications')
  expect(html).toContain('eb-cadre--fixe')
})
it('le personnage remplace le voyant coloré sans toucher à la planche', () => {
  const html = rendre({ titre: 'Heures supplémentaires', modeSignal: 'personnage', notifications: 1, notificationsDisponibles: true })
  expect(html).not.toContain('eb-cadre--notifications')
  expect(html).not.toContain('eb-cadre--aucune-notification')
  expect(html).toContain('eb-bandeau')
  expect(html).toContain('Notifications non lues')
})
