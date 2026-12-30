import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/pages/HeuresSupplementaires.css', 'utf8')
const tokens = readFileSync('src/styles/tokens.css', 'utf8')
const blocSombre = tokens.split("[data-theme='dark'] {")[1].split('\n}')[0]
const token = (nom) => blocSombre.match(new RegExp(`--charte-${nom}:\\s*(#[0-9A-Fa-f]{6})`))?.[1]
function contraste(a, b) {
  const luminance = (couleur) => {
    const composantes = couleur.match(/[0-9a-f]{2}/gi).map((c) => parseInt(c, 16) / 255)
    return composantes.map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
  }
  const valeurs = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (valeurs[0] + 0.05) / (valeurs[1] + 0.05)
}

describe('Heures supplémentaires : contraste sombre', () => {
  it('adoucit uniquement les contours des blocs en mode sombre, sans viser le voyant', () => {
    const regle = css.match(/\[data-theme='dark'\] \.ot-page :is\(([^)]+)\)\s*\{([^}]+)\}/)
    expect(regle).not.toBeNull()
    for (const selecteur of ['.ot-filters', '.ot-stats article', '.ot-panel', '.ot-segments', '.ot-coin', '.ot-bar-track']) {
      expect(regle[1]).toContain(selecteur)
    }
    expect(regle[1]).not.toContain('eb-cadre')
    expect(regle[2]).toContain('border-color: var(--charte-douce)')
    expect(contraste(token('douce'), token('surface'))).toBeGreaterThan(3)
  })

  it('garde visibles les pictogrammes et le contour des deux raccourcis', () => {
    expect(css).toMatch(/\[data-theme='dark'\] \.ot-page \.mc-bouton\s*\{[^}]*border-color:\s*var\(--charte-douce\)/)
    expect(css).toMatch(/\[data-theme='dark'\] \.ot-page \.mc-bouton-icone\s*\{[^}]*background:\s*var\(--charte-surface2\);[^}]*color:\s*var\(--charte-encre\)/)
    expect(contraste(token('encre'), token('surface2'))).toBeGreaterThan(4.5)
  })

  it('donne aux commandes du contingent un fond contrasté et un glyphe de 19 px', () => {
    const bouton = css.match(/\.ot-page \.ot-contingent-signaux \.ot-contingent-action\s*\{([^}]+)\}/)?.[1]
    const icone = css.match(/\.ot-page \.ot-contingent-signaux \.ot-contingent-action svg\s*\{([^}]+)\}/)?.[1]
    expect(bouton).toContain('width: 40px')
    expect(bouton).toContain('padding: 0')
    expect(bouton).toContain('color: var(--ot-encre)')
    expect(bouton).toContain('background: var(--ot-lavis)')
    expect(icone).toContain('width: 19px')
    expect(icone).toContain('height: 19px')
    expect(icone).toContain('stroke: currentColor')
    expect(contraste(token('encre'), token('surface2'))).toBeGreaterThan(4.5)
  })
})
