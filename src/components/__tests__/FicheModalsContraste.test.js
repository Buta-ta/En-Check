import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const CSS = readFileSync('src/components/FicheEmployeModal.css', 'utf8')
const CSS_EMPLOYEUR = readFileSync('src/components/FicheEmployeurModal.css', 'utf8')
const TOKENS = readFileSync('src/styles/tokens.css', 'utf8')

function bloc(source, debutSelecteur) {
  const debutSelecteurIndex = source.indexOf(debutSelecteur)
  if (debutSelecteurIndex < 0) return ''
  const debutAccolade = source.indexOf('{', debutSelecteurIndex)
  const finAccolade = source.indexOf('}', debutAccolade)
  return debutAccolade < 0 || finAccolade < 0
    ? ''
    : source.slice(debutAccolade + 1, finAccolade)
}

function valeurJeton(scope, nom) {
  const ligne = scope.split('\n').find(item => item.trim().startsWith(`--charte-${nom}:`))
  return ligne?.split(':')[1]?.trim().split(/[ \t]/, 1)[0]
}

function referenceJeton(blocCss, nom) {
  const ligne = blocCss.split('\n').find(item => item.trim().startsWith(`--fv-${nom}:`))
  return ligne?.split('var(--charte-')[1]?.split(')')[0]
}

function luminance(hex) {
  const canaux = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
  const [rouge, vert, bleu] = canaux.map(canal =>
    canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4,
  )
  return 0.2126 * rouge + 0.7152 * vert + 0.0722 * bleu
}

function contraste(foreground, background) {
  const [clair, sombre] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (clair + 0.05) / (sombre + 0.05)
}

const tokensClairs = bloc(TOKENS, ':root')
const tokensSombres = bloc(TOKENS, "[data-theme='dark']")
const regleFiche = bloc(CSS, '.fiche-v2-overlay.fiche-v2--postit[data-theme]')
const regleFicheSombre = bloc(CSS, ".fiche-v2-overlay.fiche-v2--postit[data-theme='dark']")
const regleChamp = bloc(CSS, '.fiche-v2--postit .fiche-v2-field input,')
const jetonTexte = referenceJeton(regleFiche, 'text')
const jetonFondClair = referenceJeton(regleFiche, 'input-bg')
const jetonFondSombre = referenceJeton(regleFicheSombre, 'input-bg')


describe('modales Fiche employé et Fiche employeur — contraste des champs', () => {
  it('associe une encre lisible à un fond de champ adapté dans les deux thèmes', () => {
    expect(jetonTexte).toBe('encre')
    expect(jetonFondClair).toBe('blanc')
    expect(jetonFondSombre).toBe('surface2')
    expect(regleChamp).toContain('background: var(--fv-input-bg)')
    expect(regleChamp).toContain('color: var(--fv-text)')

    expect(contraste(valeurJeton(tokensClairs, jetonTexte), valeurJeton(tokensClairs, jetonFondClair))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(valeurJeton(tokensSombres, jetonTexte), valeurJeton(tokensSombres, jetonFondSombre))).toBeGreaterThanOrEqual(4.5)
  })

  it('rend les placeholders lisibles et accorde les contrôles natifs au thème actif', () => {
    const reglePlaceholder = bloc(CSS, '.fiche-v2--postit .fiche-v2-modal :is(input, textarea)::placeholder')

    expect(reglePlaceholder).toContain('color: var(--charte-douce)')
    expect(reglePlaceholder).toContain('opacity: 1')
    expect(regleFicheSombre).toContain('color-scheme: dark')
    expect(CSS).toContain(".fiche-v2-overlay.fiche-v2--postit[data-theme='light'] {\n  color-scheme: light;")

    const jetonPlaceholder = 'douce'
    expect(contraste(valeurJeton(tokensClairs, jetonPlaceholder), valeurJeton(tokensClairs, jetonFondClair))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(valeurJeton(tokensSombres, jetonPlaceholder), valeurJeton(tokensSombres, jetonFondSombre))).toBeGreaterThanOrEqual(4.5)
  })

  it('réutilise ce correctif dans la fiche employeur', () => {
    expect(CSS_EMPLOYEUR).toContain("@import './FicheEmployeModal.css';")
  })
})
