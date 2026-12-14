// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { existsSync, readFileSync } from 'node:fs'
import JoursFeriesLoading from '../../components/JoursFeriesLoading'
import EmployesLoadingScreen from '../../components/EmployesLoadingScreen'

let node, root
const render = async props => { await act(async () => root.render(<JoursFeriesLoading {...props} />)) }
const event = async (img, type) => { await act(async () => img.dispatchEvent(new Event(type))) }
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks(); vi.useRealTimers() })

it('emprunte carte, fond, étapes, marque et sortie avec pourcentage et barre visibles', async () => {
  for (const darkMode of [false, true]) {
    await render({ darkMode, nomEntreprise: 'Entreprise A', onSkip: vi.fn() })
    expect(node.querySelector('.emp-loading-card')).toBeTruthy()
    expect(node.querySelector('[data-testid="loading-coverage-map"]')).toBeTruthy()
    expect(node.querySelector('section').dataset.theme).toBe(darkMode ? 'dark' : 'light')
    expect(node.textContent).toContain('Entreprise A')
    expect(node.textContent).toContain('Étape 1/4')
    expect(node.textContent).not.toMatch(/collaborateurs|On dresse la trame/)
    expect(node.querySelector('.emp-loading-badge-pct').textContent).toContain('8 %')
    expect(node.querySelector('.pointages-loading-bar-track')).toBeTruthy()
    expect(node.querySelector('.pointages-loading-bar-fill').style.width).toBe('8%')
    expect(node.querySelectorAll('.emp-loading-step')).toHaveLength(4)
  }
})
it('ne change pas le compteur par défaut du composant Employés partagé', async () => {
  await act(async () => root.render(<EmployesLoadingScreen dataReady />))
  expect(node.textContent).toContain('100 %')
  expect(node.querySelector('.pointages-loading-bar-track')).toBeTruthy()
})
it('zoome sur la même image choisie une fois décodée, sans les anciens calques', async () => {
  await render({})
  const layer = node.querySelector('.feries-partage-animation')
  const image = layer.querySelector('img')
  expect(layer.querySelectorAll('img')).toHaveLength(1)
  expect(image.src).toBe(node.querySelector('.emp-loading-approved').src)
  expect(existsSync(`public${image.getAttribute('src')}`)).toBe(true)
  expect(node.querySelector('.feries-partage-calque')).toBeNull()
  expect(layer.dataset.ready).toBe('false')
  let decoded
  image.decode = vi.fn(() => new Promise(resolve => { decoded = resolve }))
  await event(image, 'load')
  expect(layer.dataset.ready).toBe('false')
  await act(async () => decoded())
  expect(layer.dataset.ready).toBe('true')
})
it('une image de zoom en erreur conserve l’illustration complète et la sortie', async () => {
  const skip = vi.fn()
  await render({ onSkip: skip })
  await event(node.querySelector('.feries-partage-camera'), 'error')
  expect(node.querySelector('.feries-partage-animation').dataset.ready).toBe('false')
  expect(node.querySelector('.emp-loading-approved')).toBeTruthy()
  await act(async () => node.querySelector('button').click())
  expect(skip).toHaveBeenCalledTimes(1)
})
it('une erreur de décodage conserve aussi le repli', async () => {
  await render({})
  const image = node.querySelector('.feries-partage-camera')
  image.decode = vi.fn().mockRejectedValue(Error('decode'))
  await event(image, 'load')
  expect(node.querySelector('.feries-partage-animation').dataset.ready).toBe('false')
  expect(node.querySelector('.emp-loading-approved')).toBeTruthy()
})
it('une illustration indisponible ne masque pas les informations ni Passer', async () => {
  await render({ onSkip: vi.fn() })
  await event(node.querySelector('.emp-loading-approved'), 'error')
  expect(node.querySelector('.emp-loading-stage')).toBeNull()
  expect(node.textContent).toContain('Passer l’animation')
})
it('le pourcentage et les étapes ne terminent que sur dataReady', async () => {
  await render({})
  expect(node.querySelectorAll('.emp-loading-step.is-done')).toHaveLength(0)
  expect(node.textContent).not.toContain('100 %')
  await render({ dataReady: true })
  expect(node.textContent).toContain('100 %')
  expect(node.querySelector('.pointages-loading-bar-fill').style.width).toBe('100%')
  expect(node.textContent).toContain('Ouverture du calendrier')
  expect(node.querySelectorAll('.emp-loading-step.is-done')).toHaveLength(4)
  expect(node.querySelector('section').getAttribute('aria-busy')).toBe('false')
  const css = readFileSync('src/components/loading/AnimationCalendrierPartage.css', 'utf8')
  expect(css).toContain('prefers-reduced-motion: reduce')
  expect(css).toContain('.feries-partage-animation { display: none; }')
  expect(css).toContain('feries-partage-portraits 2.2s')
  expect(css).not.toContain('rotate(')
  expect(css).not.toMatch(/#[\da-f]{3,8}\b|rgba?\(/i)
})
it('le délai total reste 2200 ms même si les images ne répondent pas ou les props changent', async () => {
  vi.useFakeTimers()
  const done = vi.fn(), latest = vi.fn()
  await render({ onIntroDone: done })
  await act(async () => vi.advanceTimersByTime(1100))
  await render({ onIntroDone: latest, dataReady: true })
  await act(async () => vi.advanceTimersByTime(1099))
  expect(latest).not.toHaveBeenCalled()
  await act(async () => vi.advanceTimersByTime(1))
  expect(done).not.toHaveBeenCalled()
  expect(latest).toHaveBeenCalledTimes(1)
  await act(async () => vi.advanceTimersByTime(15000))
  expect(latest).toHaveBeenCalledTimes(1)
})
it('annule le timer au démontage', async () => {
  vi.useFakeTimers()
  const done = vi.fn()
  await render({ onIntroDone: done })
  await act(async () => root.render(null))
  await act(async () => vi.advanceTimersByTime(20000))
  expect(done).not.toHaveBeenCalled()
})
it('une préférence de mouvement réduit activée pendant la scène libère le délai', async () => {
  const listeners = new Set()
  vi.stubGlobal('matchMedia', () => ({ matches: false,
    addEventListener: (_, callback) => listeners.add(callback),
    removeEventListener: (_, callback) => listeners.delete(callback),
  }))
  try {
    const done = vi.fn()
    await render({ onIntroDone: done })
    await act(async () => { for (const listener of listeners) listener({ matches: true }) })
    expect(done).toHaveBeenCalledTimes(1)
    await act(async () => root.render(null))
    expect(listeners.size).toBe(0)
  } finally { vi.unstubAllGlobals() }
})
