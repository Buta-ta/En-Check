import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { parse } from '@babel/parser'

// Check actual JSX ancestry, not text order: the earlier slot followed </header>
// but was still INSIDE Planning's frame, Paie's sticky sheet and Retards' frame.
const files = [
  'pages/Planning', 'pages/PaieFiscalite', 'pages/Retards', 'pages/JoursFeries',
  'pages/HeuresSupplementaires', 'pages/Employes', 'components/DashboardExperience',
  'components/AbsencesChemise', 'components/PointagesAfroTechSections',
  'components/PausesAfroTechSections', 'components/PageHeader',
]
const frameClasses = /^(?:sk-plan-encadrement|pw-fixe|pw-cadre|pw-planche|rt-cadre|rt-planche|rt-bandeau-ligne|eb-cadre|eb-planche|jfr-info|jfr-info-slot)$/
function visit(node, parents, check) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach(child => visit(child, parents, check)); return }
  const element = node.type === 'JSXElement'
  if (element) check(node, parents)
  const next = element ? [...parents, node.openingElement] : parents
  for (const [key, child] of Object.entries(node)) {
    if (!['loc', 'start', 'end', 'tokens', 'comments'].includes(key)) visit(child, next, check)
  }
}

describe('recherche indépendante des cadres d’en-tête', () => {
  it.each(files)('%s : un slot au niveau de la page, jamais dans un cadre ou un header', file => {
    const ast = parse(readFileSync(new URL(`../../${file}.jsx`, import.meta.url), 'utf8'), { sourceType: 'module', plugins: ['jsx'] })
    let found = 0
    visit(ast, [], (node, parents) => {
      if (node.openingElement.name.name !== 'AssistantSearchSlot') return
      found++
      for (const parent of parents) {
        expect(parent.name.name, `${file}: header parent`).not.toBe('header')
        const className = parent.attributes.find(a => a.name?.name === 'className')?.value?.value || ''
        expect(className.split(/\s+/).some(name => frameClasses.test(name)), `${file}: cadre parent ${className}`).toBe(false)
        expect(parent.attributes.some(a => a.name?.name === 'data-cultural-motif')).toBe(false)
      }
    })
    expect(found).toBe(1)
  })
  it.each(['EnTeteBento', 'JoursFeriesInfo', 'RetardsPresentation'])('%s ne place plus lui-même un slot dans le cadre de son appelant', component => {
    const source = readFileSync(new URL(`../../components/${component}.jsx`, import.meta.url), 'utf8')
    expect(source).not.toContain('AssistantSearchSlot')
  })
})
