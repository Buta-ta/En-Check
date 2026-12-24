import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const CSS = readFileSync('src/pages/Documentation.css', 'utf8')
const TOKENS = readFileSync('src/styles/tokens.css', 'utf8')

function tokenValue(scope, name) {
  const declaration = scope.split('\n').find(line => line.trim().startsWith(`--charte-${name}:`))
  return declaration?.split(':')[1].trim()
}

function luminance(hex) {
  const channels = hex.match(/[0-9a-f]{2}/gi).map(channel => parseInt(channel, 16) / 255)
  const [red, green, blue] = channels.map(channel =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2,
  )
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrastRatio(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (values[0] + 0.05) / (values[1] + 0.05)
}

const lightTokens = TOKENS.match(/^:root\s*\{([^}]*)\}/m)?.[1] || ''
const darkTokens = TOKENS.match(/^\[data-theme='dark'\]\s*\{([^}]*)\}/m)?.[1] || ''

function finalRoleStyles() {
  const blocks = [...CSS.matchAll(/\.doc-role\s*\{([^}]*)\}/gs)]
  return blocks.at(-1)?.[1] || ''
}

function finalIntroStyles() {
  const blocks = [...CSS.matchAll(/\.doc-ecrans-intro\s*\{([^}]*)\}/gs)]
  return blocks.at(-1)?.[1] || ''
}

describe('documentation — contraste des surfaces thématiques', () => {
  it('utilise le vrai jeton de surface secondaire pour le fond des écrans', () => {
    const screenStyles = CSS.match(/\.doc-ecrans\s*\{([^}]*)\}/s)?.[1] || ''

    expect(screenStyles).toContain('background: var(--charte-surface2)')
    expect(CSS).not.toContain('--charte-surface-2')
  })

  it('garde les libellés secondaires et les rôles lisibles dans les deux thèmes', () => {
    expect(finalIntroStyles()).toContain('color: var(--charte-douce, #6B4A32)')
    expect(finalRoleStyles()).toContain('color: var(--charte-texte)')

    const lightSoft = tokenValue(lightTokens, 'douce')
    const lightSecondarySurface = tokenValue(lightTokens, 'surface2')
    const darkSoft = tokenValue(darkTokens, 'douce')
    const darkSecondarySurface = tokenValue(darkTokens, 'surface2')
    const lightRole = tokenValue(lightTokens, 'texte')
    const lightCard = tokenValue(lightTokens, 'surface')
    const darkRole = tokenValue(darkTokens, 'texte')
    const darkCard = tokenValue(darkTokens, 'surface')

    expect(contrastRatio(lightSoft, lightSecondarySurface)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(darkSoft, darkSecondarySurface)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(lightRole, lightCard)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(darkRole, darkCard)).toBeGreaterThanOrEqual(4.5)
  })
})
