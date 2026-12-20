// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import EnCheckBrandMark from '../../components/EnCheckBrandMark'

/*  ═══ LA MARQUE — la tablette de pointage (08/12) ═══

    Le fondateur a retenu la maquette 2 : « je préfère le logo choix 2 tablette -
    support » (`docs/captures/logo/choix-2-tablette-support.png`). Ces contrôles
    tiennent le dessin, les couleurs et les deux pièges de la journée : une
    marque en or oubliée, et une marque posée sur l'espresso qui disparaît.

    Ce que jsdom ne peut PAS dire : si la marque se lit bien à 22 px. C'est la
    planche de contrôle (`docs/captures/logo/`) et l'œil du fondateur. */

/*  Le rendu se fait avec `createRoot`, comme les autres suites du dépôt : le
    projet n'embarque pas @testing-library/react, et une dépendance de plus pour
    un seul fichier ne se justifie pas. */
let hote = null
let racine = null
function rendre(element) {
  hote = document.createElement('div')
  document.body.appendChild(hote)
  racine = createRoot(hote)
  act(() => { racine.render(element) })
  return hote
}
afterEach(() => {
  if (racine) act(() => { racine.unmount() })
  if (hote) hote.remove()
  hote = null
  racine = null
})

const source = readFileSync('src/components/EnCheckBrandMark.jsx', 'utf8')
const peau = readFileSync('src/components/EnCheckBrandMark.css', 'utf8')

describe('la marque En-Check — la tablette de pointage', () => {
  it('dessine la tablette, sa béquille, son empreinte et sa coche', () => {
    const container = rendre(<EnCheckBrandMark />)
    const svg = container.querySelector('svg.ec-marque')
    expect(svg).toBeTruthy()

    //  La tablette : un boîtier de 66 × 54, rayon 7 — les nombres de la maquette.
    const boite = container.querySelector('.ec-marque-boite')
    expect(Number(boite.getAttribute('width'))).toBe(66)
    expect(Number(boite.getAttribute('height'))).toBe(54)

    //  L'écran est un TROU (il prend la couleur du support), pas un troisième aplat.
    expect(container.querySelector('.ec-marque-ecran')).toBeTruthy()

    //  La béquille : deux pieds et une ligne de sol.
    expect(container.querySelectorAll('.ec-marque-socle polygon')).toHaveLength(2)
    expect(container.querySelector('.ec-marque-socle rect')).toBeTruthy()

    //  L'empreinte : trois arcs d'argile, ouverts en bas (là où la coche entre).
    const arcs = container.querySelectorAll('.ec-marque-empreinte path')
    expect(arcs).toHaveLength(3)
    for (const arc of arcs) {
      expect(arc.getAttribute('d')).toMatch(/^M [\d.]+ [\d.]+ A /)
      expect(arc.getAttribute('d')).toContain(' 0 1 1 ') //  grand arc, sens horaire
    }

    //  La coche : un trait, pas un aplat.
    const coche = container.querySelector('.ec-marque-coche')
    //  `fill: none` est porté par la feuille (une classe), pas par l'attribut :
    //  c'est le CSS qui dit que la coche est un trait. On vérifie les deux.
    expect(peau).toMatch(/\.ec-marque-coche \{[^}]*stroke: var\(--charte-encre\)/)
    expect(source).toContain('<path\n        className="ec-marque-coche"')
    expect(coche).toBeTruthy()
    expect(coche.getAttribute('d')).toBe('M 56 54 L 63 62 L 74 45')
  })

  it('ne peint avec aucune couleur en dur : deux jetons, et c’est tout', () => {
    //  Le contrôle C1 ne lit pas encore les jetons dans un SVG : on le tient ici.
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(peau).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(peau).toContain('fill: var(--charte-encre)')
    expect(peau).toContain('stroke: var(--charte-aplat)')
    //  Ni or, ni ambre : l'ancienne marque était en dégradé doré (#C4A574).
    expect(source).not.toMatch(/C4A574|F59E0B|D97706|8B6914/i)
  })

  it('n’a ni dégradé, ni ombre, ni flou (D-016)', () => {
    expect(source).not.toMatch(/Gradient|radialGradient|linearGradient/)
    expect(peau).not.toMatch(/drop-shadow|filter:|blur\(/)
    expect(peau).not.toMatch(/box-shadow/)
  })

  it('se pose sur une plaque quand le fond est espresso — sinon elle disparaît', () => {
    //  Encre sur espresso : 1,04:1. C'est le piège que la plaque évite.
    const sans = rendre(<EnCheckBrandMark />)
    expect(sans.querySelector('.ec-marque-plaque-fond')).toBeNull()
    act(() => { racine.unmount() })
    hote.remove()

    const avec = rendre(<EnCheckBrandMark plaque />)
    const disque = avec.querySelector('.ec-marque-plaque-fond')
    expect(disque).toBeTruthy()
    //  Le plus grand disque qui ne touche pas le bord de l'icône.
    expect(Number(disque.getAttribute('r'))).toBe(61.5)

    //  Les quatre emplacements à fond espresso de l'application portent la plaque.
    for (const fichier of [
      'src/components/SidebarUnique.jsx',
      'src/components/SidebarRail.jsx',
      'src/pages/Login.jsx',
      'src/components/AssistantAnswer.jsx',
    ]) {
      const s = readFileSync(fichier, 'utf8')
      expect(s, fichier).toMatch(/<EnCheck(?:BrandMark|SearchTrigger)[^>]* plaque/)
    }
  })

  it('reste la marque UNIQUE du produit : plus aucune marque dorée à l’écran', () => {
    const anciens = ['src/pages/en-check.jsx', 'src/components/PageHeader.jsx', 'src/pages/Dashboard.jsx']
    for (const fichier of anciens) {
      expect(readFileSync(fichier, 'utf8'), fichier).toMatch(/EnCheckBrandMark|EnCheckSearchTrigger/)
    }
    //  Le composant ne s'appelle plus par un nom qui parlait d'un rond doré.
    expect(source).not.toContain('en-check-brand-circle')
    expect(peau).not.toContain('en-check-brand-circle')
  })

  it('la fabrique des icônes reproduit la même figure', () => {
    const usine = readFileSync('scripts/generer-icones-marque.mjs', 'utf8')
    //  Mêmes nombres que le composant : une seule géométrie, deux sorties.
    for (const nombre of ['33,76 38,76 28,84 23,84', 'M 56 54 L 63 62 L 74 45', 'stroke-width="7.4"']) {
      expect(usine, nombre).toContain(nombre)
    }
    //  Et les icônes du manifeste existent, refaites depuis cette figure.
    for (const fichier of ['public/pwa-192x192.png', 'public/pwa-512x512.png', 'public/icon-512.png', 'public/favicon.ico']) {
      expect(readFileSync(fichier).length, fichier).toBeGreaterThan(200)
    }
  })
})
