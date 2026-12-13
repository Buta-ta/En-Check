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
  expect(html).toContain('aria-label="Revenir en arrière"')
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

it('⚠️ le tissu vient des images du produit — aucun motif inventé', () => {
  const css = lire('components/EnTeteBento.css')
  expect(css).toContain("/images/paie-bogolan-haut.webp")
  expect(css).toContain("/images/bogolan-vertical.webp")
})

it('⚠️ aucune couleur en dur, aucune ombre floue (C1 et C9)', () => {
  const css = lire('components/EnTeteBento.css')
  expect(css.match(/#[0-9A-Fa-f]{3,8}\b/g) || []).toEqual([])
  expect(css).not.toMatch(/\b(?:rgb|rgba|hsl|hsla)\(/)
  expect(css).not.toMatch(/blur\(/)
  expect(css).toContain('var(--charte-ombre-dure)')
})

it('⚠️ les rayons viennent des jetons de la charte', () => {
  const css = lire('components/EnTeteBento.css')
  const rayons = [...css.matchAll(/border-radius:\s*([^;]+);/g)].map((m) => m[1].trim())
  expect(rayons.length).toBeGreaterThan(0)
  for (const r of rayons) {
    expect(r, `rayon hors charte : ${r}`).toMatch(/^var\(--charte-rayon-(champ|carte|badge|tuile|pilule)\)$/)
  }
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
  expect(page).toContain('<EnTeteBento')
  expect(page).toContain('detail={detailEntete}')
})
