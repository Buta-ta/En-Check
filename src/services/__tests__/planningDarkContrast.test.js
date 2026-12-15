import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { parse } from '@babel/parser'

const source = readFileSync('src/pages/Planning.jsx', 'utf8')
const css = readFileSync('src/pages/PlanningPostIt.css', 'utf8')
const patch = css.slice(css.indexOf('/* ── Lisibilité sombre :'))
const tokens = readFileSync('src/styles/tokens.css', 'utf8')
const dark = tokens.slice(tokens.indexOf("[data-theme='dark']"))
function token(name) {
  const match = dark.match(new RegExp(`--charte-${name}:\\s*#([a-f0-9]{6})`, 'i'))
  expect(match, name).not.toBeNull()
  return match[1].match(/../g).map(n => parseInt(n, 16))
}
function mix(a, b, fraction) { return a.map((n, i) => n * fraction + b[i] * (1 - fraction)) }
function luminance(rgb) {
  return rgb.map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
    .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0)
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (x + 0.05) / (y + 0.05)
}
function nodes(node, type) {
  if (!node || typeof node !== 'object') return []
  return [ ...(node.type === type ? [node] : []), ...Object.values(node).flatMap(value =>
    Array.isArray(value) ? value.flatMap(item => nodes(item, type)) : nodes(value, type)) ]
}
const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })

describe('Planning — contrastes sombres et suppression de demande', () => {
  it('raccorde le bouton à la classe réellement stylée, sans suppression directe', () => {
    const button = nodes(ast, 'JSXElement').find(node => node.openingElement.name.name === 'button' &&
      node.children.some(child => child.type === 'JSXText' && child.value.includes('Supprimer la demande')))
    expect(button).toBeDefined()
    const attributes = button.openingElement.attributes
    expect(attributes.find(a => a.name?.name === 'className').value.value).toBe('sk-demande-action is-suppression')
    const click = attributes.find(a => a.name?.name === 'onClick').value.expression
    expect(source.slice(click.start, click.end)).toBe('() => confirmDeleteRequest(req)')
    expect(css).toContain('.sk-demande-action.is-suppression {')
    expect(source).not.toContain('sk-demande-action is-dossier')
  })

  it('conserve la confirmation puis le gestionnaire de suppression existants', () => {
    const fn = nodes(ast, 'VariableDeclarator').find(node => node.id?.name === 'confirmDeleteRequest')
    const calls = nodes(fn.init.body, 'CallExpression').map(node => source.slice(node.start, node.end))
    expect(calls).toEqual(['setRequestToDelete(request)', 'setShowDeleteRequestModal(true)'])
    expect(source).toContain('Supprimer cette demande ?')
    expect(source).toContain('onClick={handleDeleteRequest}')
    expect(source).toContain('openReviewRequestModal(req, "pending")')
  })

  it('inverse ensemble fond et texte des choix sélectionnés et du badge Aujourd’hui', () => {
    expect(patch).toContain("[data-theme='dark'] .sk-today-pill")
    expect(patch).toContain("[data-theme='dark'] .sk-day-pill.active")
    expect(patch).toContain("[data-theme='dark'] .sk-avail-choice.active:not(.is-no)")
    expect(patch).toContain('color: var(--charte-surface);')
    expect(patch).toContain('background-color: var(--charte-encre);')
    expect(contrast(token('surface'), token('encre'))).toBeGreaterThan(4.5)
  })

  it('assure des filets discernables sur les trois surfaces sombres principales', () => {
    expect(patch).toContain('--charte-bordure: color-mix(in srgb, var(--charte-encre) 50%, var(--charte-surface))')
    const border = mix(token('encre'), token('surface'), 0.5)
    for (const surface of ['sable', 'surface', 'surface2']) expect(contrast(border, token(surface)), surface).toBeGreaterThan(3)
  })

  it('garde les sous-totaux lisibles jusque sur le fond du jour courant', () => {
    const wash = mix(token('blanc'), token('surface'), 0.12)
    const today = mix(token('alerte'), wash, 0.16)
    expect(contrast(token('encre'), today)).toBeGreaterThan(4.5)
    expect(contrast(token('douce'), token('surface2'))).toBeGreaterThan(4.5)
    expect(patch).toContain("[data-theme='dark'] .sk-th-day-sub {\n  color: var(--charte-encre);")
    expect(patch).toContain('opacity: 1;')
    expect(patch).toContain('background-image: none;')
  })

  it('rend le jour indisponible lisible sur son lavis sans enlever son signal', () => {
    const foreground = mix(token('erreur'), token('encre'), 0.7)
    const background = mix(token('erreur'), token('surface'), 0.14)
    expect(contrast(foreground, background)).toBeGreaterThan(4.5)
    expect(patch).toContain('var(--charte-erreur) 70%, var(--charte-encre)')
  })

  it('reste local à la page et aux jetons, avec focus visible et mots mobiles non superposés', () => {
    expect(patch).not.toMatch(/#[a-f\d]{3,8}\b|rgba?\(|!important|blur\(/i)
    expect(patch).toContain('.sk-demande-action.is-suppression:focus-visible')
    expect(patch).toContain('outline: var(--charte-trait) solid var(--charte-encre)')
    expect(patch).toContain('overflow-wrap: anywhere;')
    expect(patch).toContain('--sk-text-muted: var(--charte-douce);')
    expect(patch).toContain('scrollbar-color: var(--charte-douce) var(--charte-surface);')
  })
})
