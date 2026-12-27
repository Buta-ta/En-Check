// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import EnCheckBrandMark from '../../components/EnCheckBrandMark'

/*  ═══ LA MARQUE — le carré validé ═══

    Un carré d'argile au contour d'encre, une ombre décalée, et une coche crème
    qui le traverse : « validé ». Ces contrôles tiennent le dessin, les jetons
    de couleur (pour que le thème sombre suive) et l'absence d'effets. */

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

describe('la marque En-Check — le carré validé', () => {
  it('dessine un carré d’argile, son contour d’encre et une coche', () => {
    const container = rendre(<EnCheckBrandMark />)
    expect(container.querySelector('svg.ec-marque')).toBeTruthy()

    const contour = container.querySelector('.ec-marque-boite')
    expect(Number(contour.getAttribute('width'))).toBe(74)
    expect(Number(contour.getAttribute('height'))).toBe(74)

    const carre = container.querySelector('.ec-marque-carre')
    expect(Number(carre.getAttribute('width'))).toBe(60)

    //  La coche : deux traits de même tracé, un liseré d'encre puis le trait crème.
    const liseré = container.querySelector('.ec-marque-coche-contour')
    const coche = container.querySelector('.ec-marque-coche')
    expect(liseré.getAttribute('d')).toBe('M 31 53 L 42 64 L 66 36')
    expect(coche.getAttribute('d')).toBe('M 31 53 L 42 64 L 66 36')
    expect(Number(liseré.getAttribute('stroke-width'))).toBeGreaterThan(Number(coche.getAttribute('stroke-width')))
  })

  it('ne peint qu’avec des jetons de charte, donc le thème sombre suit', () => {
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(peau).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(peau).toMatch(/\.ec-marque-boite \{\s*fill: var\(--charte-encre\)/)
    expect(peau).toMatch(/\.ec-marque-carre \{\s*fill: var\(--charte-aplat\)/)
    expect(peau).toMatch(/\.ec-marque-coche \{[^}]*stroke: var\(--charte-blanc\)/)
    expect(source).not.toMatch(/C4A574|F59E0B|D97706|8B6914/i)
  })

  it('n’a ni dégradé, ni ombre portée, ni flou (D-016)', () => {
    expect(source).not.toMatch(/Gradient/)
    expect(peau).not.toMatch(/drop-shadow|filter:|blur\(|box-shadow/)
  })

  it('accepte encore le paramètre plaque sans rien dessiner en plus', () => {
    const avec = rendre(<EnCheckBrandMark plaque />)
    expect(avec.querySelector('.ec-marque-plaque-fond')).toBeNull()
    expect(avec.querySelectorAll('.ec-marque-carre')).toHaveLength(1)
  })

  it('reste la marque UNIQUE du produit : plus aucune marque dorée à l’écran', () => {
    const anciens = ['src/pages/en-check.jsx', 'src/components/PageHeader.jsx', 'src/pages/Dashboard.jsx']
    for (const fichier of anciens) {
      expect(readFileSync(fichier, 'utf8'), fichier).toMatch(/EnCheckBrandMark|EnCheckSearchTrigger/)
    }
    expect(source).not.toContain('en-check-brand-circle')
    expect(peau).not.toContain('en-check-brand-circle')
  })

  it('la fabrique des icônes reproduit la même figure', () => {
    const usine = readFileSync('scripts/generer-icones-marque.mjs', 'utf8')
    for (const nombre of ['M 31 53 L 42 64 L 66 36', 'stroke-width="13"', 'stroke-width="7.5"']) {
      expect(usine, nombre).toContain(nombre)
    }
    for (const fichier of ['public/pwa-192x192.png', 'public/pwa-512x512.png', 'public/icon-512.png', 'public/favicon.ico']) {
      expect(readFileSync(fichier).length, fichier).toBeGreaterThan(200)
    }
  })
})
