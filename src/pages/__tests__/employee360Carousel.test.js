import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const PAGE = readFileSync('src/pages/Employee360.jsx', 'utf8')
const CSS = readFileSync('src/pages/Employee360.css', 'utf8')
const DEBUT_CARROUSEL = CSS.indexOf('/* ── carrousel des collègues')
const FIN_CARROUSEL = CSS.indexOf('/* ── boutons de la tête */', DEBUT_CARROUSEL)
const STYLE_CARROUSEL = CSS.slice(DEBUT_CARROUSEL, FIN_CARROUSEL)

describe('fiche collaborateur — carrousel néobrutaliste', () => {
  it('utilise les jetons En-Check et ne conserve pas les styles de débogage', () => {
    expect(STYLE_CARROUSEL).toContain('var(--charte-encre)')
    expect(STYLE_CARROUSEL).toContain('var(--charte-aplat)')
    expect(STYLE_CARROUSEL).toContain('var(--charte-surface2)')
    expect(STYLE_CARROUSEL).not.toMatch(/#(?:ff0000|ffff00)/i)
  })

  it('garde la navigation accessible sans surtitre ni compteur visibles', () => {
    expect(PAGE).toContain('aria-label="Navigation entre les collaborateurs"')
    expect(PAGE).toContain('aria-current={actif ? \'true\' : undefined}')
    expect(PAGE).not.toContain('Fiche active')
    expect(PAGE).not.toContain('e360-carrousel-compteur')
    expect(PAGE).not.toContain('e360-carrousel-surtitre')
    expect(CSS).not.toContain('.e360-carrousel-compteur')
    expect(CSS).not.toContain('.e360-carrousel-surtitre')
  })

  it('garde le sélecteur visible et utilisable dans les mises en page étroites', () => {
    const responsive = CSS.slice(CSS.indexOf('/* Le carrousel reste disponible'))
    expect(responsive).toContain('width: min(100%, 260px)')
    expect(responsive).toContain('grid-row: 2')
    expect(responsive).not.toContain('.e360-carrousel {\n    display: none')
  })

  it('compacte la tête, garde le ratio du bogolan et enlève la carte englobante', () => {
    expect(CSS).toMatch(/\.e360-tete\s*\{[^}]*width: min\(100%, 900px\)/s)
    expect(CSS).toMatch(/\.e360-tete::before\s*\{[^}]*inset: -12px/s)
    expect(CSS).toContain('background-repeat: repeat-x, repeat-x, repeat-y, repeat-y')
    expect(CSS).toContain('background-position: left top, left bottom, left top, right top')
    expect(CSS).toContain('auto 12px, auto 12px, 12px auto, 12px auto')
    expect(CSS).toContain('@container fiche (min-width: 880px)')
    expect(CSS).toContain('grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)')

    const blocCarrousel = STYLE_CARROUSEL.match(/\.e360-carrousel\s*\{([^}]*)\}/s)?.[1] || ''
    expect(blocCarrousel).toContain('width: clamp(220px, 22vw, 260px)')
    expect(blocCarrousel).toContain('background: transparent')
    expect(blocCarrousel).toContain('box-shadow: none')
    expect(blocCarrousel).toContain('border: 0')
    expect(blocCarrousel).toContain('border-radius: 0')
  })
})
