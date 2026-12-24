// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import PlanningVisibilityControls from '../../components/PlanningVisibilityControls'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let container, root
function Workspace() {
  const [modelesMasques, setModelesMasques] = useState(false)
  const [filtresMasques, setFiltresMasques] = useState(false)
  return <>
    <PlanningVisibilityControls modelesMasques={modelesMasques} filtresMasques={filtresMasques} onModelesChange={setModelesMasques} onFiltresChange={setFiltresMasques} />
    <section id="sk-planning-modeles" hidden={modelesMasques}><input aria-label="Brouillon modèle" defaultValue="Matin" /></section>
    <section id="sk-planning-filtres" hidden={filtresMasques}><select defaultValue="equipe"><option value="equipe">Mon équipe</option></select></section>
    <main>Grille du planning</main>
  </>
}
beforeEach(async () => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root.render(<Workspace />))
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})
const switches = () => [...container.querySelectorAll('[role="switch"]')]
const panel = index => document.getElementById(switches()[index].getAttribute('aria-controls'))
const click = async index => act(async () => switches()[index].click())

describe('Visibilité indépendante des sections du planning', () => {
  it('laisse les deux panneaux visibles par défaut avec des noms explicites', () => {
    expect(switches().map(el => el.getAttribute('aria-label'))).toEqual(['Masquer les modèles', 'Masquer les filtres'])
    for (let i = 0; i < 2; i++) {
      expect(switches()[i].checked).toBe(false)
      expect(panel(i).hidden).toBe(false)
      expect(panel(i).contains(switches()[i])).toBe(false)
    }
  })
  it('masque les modèles sans modifier les filtres et permet de les réafficher', async () => {
    const input = panel(0).querySelector('input')
    input.value = 'Brouillon conservé'
    await click(0)
    expect(panel(0).hidden).toBe(true)
    expect(panel(1).hidden).toBe(false)
    expect(switches()[0].checked).toBe(true)
    await click(0)
    expect(panel(0).hidden).toBe(false)
    expect(panel(0).querySelector('input')).toBe(input)
    expect(input.value).toBe('Brouillon conservé')
  })
  it('masque les filtres seuls, puis les deux panneaux ; les commandes restent accessibles', async () => {
    await click(1)
    expect(panel(1).hidden).toBe(true)
    expect(panel(0).hidden).toBe(false)
    await click(0)
    expect(panel(0).hidden && panel(1).hidden).toBe(true)
    for (const control of switches()) {
      expect(control.closest('[hidden]')).toBeNull()
      control.focus()
      expect(document.activeElement).toBe(control)
    }
    await click(1)
    expect(panel(1).hidden).toBe(false)
    expect(panel(0).hidden).toBe(true)
    expect(panel(1).querySelector('select').value).toBe('equipe')
    expect(container.querySelector('main').textContent).toBe('Grille du planning')
  })
  it('raccorde les panneaux complets de la vraie page sans changer leur repli interne', () => {
    const source = readFileSync('src/pages/Planning.jsx', 'utf8')
    expect(source).toContain('id="sk-planning-modeles" hidden={modelesMasques}')
    expect(source).toMatch(/id="sk-planning-filtres"\s+hidden=\{filtresMasques\}/)
    expect(source).toContain('onModelesChange={setModelesMasques}')
    expect(source).toContain('onFiltresChange={setFiltresMasques}')
    expect(source.indexOf('<PlanningVisibilityControls')).toBeLessThan(source.indexOf('id="sk-planning-modeles"'))
    expect(source).toContain('{dockOpen && (')
    expect(source).toContain('{legendeOuverte && (')
    expect(source).toContain('const MODELES_DOCK_OPEN_STORAGE_KEY = "encheck_planning_modeles_dock_open_v1"')
    expect(source).toContain('const MODELES_PANEL_HIDDEN_STORAGE_KEY = "encheck_planning_modeles_hidden_v1"')
    expect(source).toContain('readStorage(MODELES_DOCK_OPEN_STORAGE_KEY, true) !== false')
    expect(source).toContain('readStorage(MODELES_PANEL_HIDDEN_STORAGE_KEY, false) === true')
    expect(source).toContain('writeStorage(MODELES_DOCK_OPEN_STORAGE_KEY, dockOpen)')
    expect(source).toContain('writeStorage(MODELES_PANEL_HIDDEN_STORAGE_KEY, modelesMasques)')
    const css = readFileSync('src/components/PlanningVisibilityControls.css', 'utf8')
    expect(css).toMatch(/#sk-planning-modeles\[hidden\],[\s\S]*#sk-planning-filtres\[hidden\]\s*\{\s*display: none !important;/)
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i)
  })
})
