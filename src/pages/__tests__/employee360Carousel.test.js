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
    expect(STYLE_CARROUSEL).toContain('var(--charte-ombre-dure)')
    expect(STYLE_CARROUSEL).not.toMatch(/#(?:ff0000|ffff00)/i)
  })

  it('annonce la navigation, le collaborateur actif et son rang', () => {
    expect(PAGE).toContain('aria-label="Navigation entre les collaborateurs"')
    expect(PAGE).toContain('className="e360-carrousel-surtitre">Fiche active</span>')
    expect(PAGE).toContain('aria-current={actif ? \'true\' : undefined}')
    expect(PAGE).toContain('Collaborateur ${Math.max(0, indexActif) + 1} sur ${employesEnt.length}')
  })

  it('garde le sélecteur visible et utilisable dans les mises en page étroites', () => {
    const responsive = CSS.slice(CSS.indexOf('/* Le carrousel reste disponible'))
    expect(responsive).toContain('width: min(100%, 300px)')
    expect(responsive).toContain('grid-row: 2')
    expect(responsive).not.toContain('.e360-carrousel {\n    display: none')
  })

  it('compacte le cadre et conserve le ratio naturel du bogolan répété', () => {
    expect(CSS).toMatch(/\.e360-tete\s*\{[^}]*width: min\(100%, 1380px\)/s)
    expect(CSS).toMatch(/\.e360-tete::before\s*\{[^}]*inset: -18px/s)
    expect(CSS).toContain('auto 18px, auto 18px, 18px auto, 18px auto')
    expect(STYLE_CARROUSEL).toContain('width: clamp(248px, 23vw, 300px)')
    expect(STYLE_CARROUSEL).toContain('box-sizing: border-box')
    expect(STYLE_CARROUSEL).toContain('padding: var(--charte-espace-2)')
  })
})
