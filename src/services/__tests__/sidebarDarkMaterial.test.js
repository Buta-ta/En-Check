import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const css = readFileSync('src/components/SidebarUnique.css', 'utf8')
const patch = css.slice(css.indexOf('/* D-026'))
const ast = postcss.parse(patch)
const tokenAst = postcss.parse(readFileSync('src/styles/tokens.css', 'utf8'))
const palette = {}
for (const selector of [':root', "[data-theme='dark']"]) {
  tokenAst.nodes.filter(n => n.type === 'rule' && n.selector === selector)
    .forEach(rule => rule.walkDecls(d => { palette[d.prop] = d.value }))
}
function resolve(value) {
  if (value.startsWith('var(')) return resolve(palette[value.slice(4, -1)])
  if (value.startsWith('#')) return value.slice(1).match(/../g).map(n => parseInt(n, 16))
  const mix = value.match(/^color-mix\(in srgb, (var\([^)]+\)) (\d+)%, (var\([^)]+\))\)$/)
  if (!mix) throw new Error(`Couleur non résolue : ${value}`)
  const a = resolve(mix[1]), b = resolve(mix[3]), fraction = Number(mix[2]) / 100
  return a.map((n, i) => n * fraction + b[i] * (1 - fraction))
}
function luminance(value) {
  return resolve(`var(--charte-${value})`).map(n => n / 255)
    .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
    .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0)
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (x + 0.05) / (y + 0.05)
}
function declarations(selector) {
  const found = []
  ast.walkRules(rule => { if (rule.selector === selector) found.push(Object.fromEntries(rule.nodes.filter(n => n.type === 'decl').map(d => [d.prop, d.value]))) })
  expect(found, selector).toHaveLength(1)
  return found[0]
}

describe('Navigation sombre — double feutre terre (D-026)', () => {
  it('limite chaque nouvelle règle au sombre sans couleur brute ni flou', () => {
    ast.walkRules(rule => expect(rule.selector.trim()).toMatch(/^\[data-theme='dark'\]/))
    expect(patch).not.toMatch(/#[\da-f]{3,8}\b|rgba?\(|!important|blur\(/i)
    expect(patch).not.toMatch(/--charte-encre\s*:/)
  })
  it('dissocie contours, relief et encre de lecture', () => {
    expect(palette['--charte-navigation-ombre']).toBe('var(--charte-bordure)')
    expect(resolve(palette['--charte-navigation-trait'])).not.toEqual(resolve(palette['--charte-encre']))
    expect(declarations("[data-theme='dark'] .sb :is(.sb-rail, .sn-registre)")).toEqual({
      'border-color': 'var(--charte-navigation-trait)', 'box-shadow': '3px 3px 0 var(--charte-navigation-ombre)',
    })
    expect(declarations("[data-theme='dark'] .sb .sn-registre--ferme")['box-shadow']).toBe('none')
    expect(declarations("[data-theme='dark'] .sb .sb-feuillet.est-etendu")['box-shadow']).toBe('3px 2px 0 var(--charte-navigation-ombre)')
  })
  it('garde un cartouche sélectionné lisible dans le registre et le rail', () => {
    for (const selector of ['.sb-lien.is-actif', '.sb-rail-item.is-actif']) {
      const rule = declarations(`[data-theme='dark'] .sb ${selector}`)
      expect(rule.background).toBe('var(--charte-surface2)')
      expect(rule.color).toBe('var(--charte-encre)')
      expect(rule['border-color']).toBe('var(--charte-texte)')
    }
    for (const bg of ['surface', 'surface2', 'navigation-ombre']) {
      expect(contrast('encre', bg), bg).toBeGreaterThan(4.5)
      expect(contrast('texte', bg), bg).toBeGreaterThan(3)
    }
  })
  it('conserve le contraste des contrôles au repos et des textes secondaires', () => {
    for (const surface of ['surface', 'surface2']) {
      expect(contrast('navigation-trait', surface), surface).toBeGreaterThan(3)
      expect(contrast('douce', surface), surface).toBeGreaterThan(4.5)
    }
  })
  it('rend le filtre et le focus explicites, scrollbar comprise', () => {
    expect(declarations("[data-theme='dark'] .sb .sb-recherche").background).toBe('var(--charte-surface2)')
    expect(declarations("[data-theme='dark'] .sb .sb-recherche input::placeholder")).toEqual({ color: 'var(--charte-douce)', opacity: '1' })
    expect(patch).toContain('.sb-recherche:focus-within')
    expect(patch).toContain(':is(button, a, input):focus-visible')
    expect(patch).toContain('outline: 2px solid var(--charte-encre)')
    expect(patch).toContain('scrollbar-color: var(--charte-navigation-trait) var(--charte-surface)')
  })
  it('habille aussi le menu entreprise en portail et borne les enveloppes mobiles', () => {
    expect(declarations("[data-theme='dark'] .se-liste--flottante")['border-color']).toBe('var(--charte-navigation-trait)')
    expect(declarations("[data-theme='dark'] .se-liste--flottante .se-ligne.est-active")['border-color']).toBe('var(--charte-texte)')
    const mobile = ast.nodes.find(n => n.type === 'atrule' && n.params === '(max-width: 820px)')
    expect(mobile).toBeDefined()
    expect(declarations("[data-theme='dark'] .sb-panneau :is(.sn-registre-contenu, .sb-panneau-inner)")).toEqual({ 'min-width': '100%', 'max-width': '100%' })
  })
})
