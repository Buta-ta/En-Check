// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { existsSync, readFileSync } from 'node:fs'
import JoursFeriesLoading from '../../components/JoursFeriesLoading'

let node, root
const render = async props => { await act(async () => root.render(<JoursFeriesLoading {...props} />)) }
const event = async (img, type) => { await act(async () => img.dispatchEvent(new Event(type))) }
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks() })

it('emprunte carte, fond, étapes, marque et sortie sans scène ou texte collaborateurs', async () => {
  for (const darkMode of [false, true]) {
    await render({ darkMode, nomEntreprise: 'Entreprise A', onSkip: vi.fn() })
    expect(node.querySelector('.emp-loading-card')).toBeTruthy()
    expect(node.querySelector('[data-testid="loading-coverage-map"]')).toBeTruthy()
    expect(node.querySelector('section').dataset.theme).toBe(darkMode ? 'dark' : 'light')
    expect(node.textContent).toContain('Entreprise A')
    expect(node.textContent).toContain('Étape 1/4')
    expect(node.textContent).not.toMatch(/collaborateurs|On dresse la trame/)
    expect(node.querySelector('.ec-cultural-band')).toBeNull()
    expect(node.querySelectorAll('.emp-loading-step')).toHaveLength(4)
  }
})
it('attend le décodage de TOUS les calques avant la bascule', async () => {
  await render({})
  const layer = node.querySelector('.feries-partage-animation')
  const images = [...layer.querySelectorAll('img')]
  expect(images).toHaveLength(8)
  for (const image of images) {
    expect(existsSync(`public${image.getAttribute('src')}`)).toBe(true)
    image.decode = vi.fn().mockResolvedValue(undefined)
  }
  for (const image of images.slice(0, -1)) await event(image, 'load')
  expect(layer.dataset.ready).toBe('false')
  await event(images.at(-1), 'load')
  expect(layer.dataset.ready).toBe('true')
  // Un load répété ne compte jamais deux fois.
  await event(images[0], 'load')
  expect(layer.dataset.ready).toBe('true')
})
it('un calque en erreur conserve l’illustration complète et la sortie', async () => {
  const skip = vi.fn()
  await render({ onSkip: skip })
  await event(node.querySelector('.feries-partage-calque'), 'error')
  expect(node.querySelector('.feries-partage-animation').dataset.ready).toBe('false')
  expect(node.querySelector('.emp-loading-approved')).toBeTruthy()
  await act(async () => node.querySelector('button').click())
  expect(skip).toHaveBeenCalledTimes(1)
})
it('une erreur de décodage conserve aussi le repli', async () => {
  await render({})
  const image = node.querySelector('.feries-partage-calque')
  image.decode = vi.fn().mockRejectedValue(Error('decode'))
  await event(image, 'load')
  expect(node.querySelector('.feries-partage-animation').dataset.ready).toBe('false')
  expect(node.querySelector('.emp-loading-approved')).toBeTruthy()
})
it('une illustration indisponible ne masque pas les informations ni le bouton Passer', async () => {
  await render({ onSkip: vi.fn() })
  await event(node.querySelector('.emp-loading-approved'), 'error')
  expect(node.querySelector('.emp-loading-stage')).toBeNull()
  expect(node.textContent).toContain('Passer l’animation')
  expect(node.querySelector('[aria-busy="true"]')).toBeTruthy()
})
it('ne termine les étapes que sur dataReady et garde un repli fixe sans zoom', async () => {
  await render({})
  expect(node.textContent).not.toContain('100 %')
  expect(node.querySelectorAll('.emp-loading-step.is-done')).toHaveLength(0)
  await render({ dataReady: true })
  expect(node.textContent).toContain('100 %')
  expect(node.querySelectorAll('.emp-loading-step.is-done')).toHaveLength(4)
  expect(node.querySelector('section').getAttribute('aria-busy')).toBe('false')
  const css = readFileSync('src/components/loading/AnimationCalendrierPartage.css', 'utf8')
  expect(css).toContain('prefers-reduced-motion: reduce')
  expect(css).toContain('.feries-partage-animation { display: none; }')
  expect(css).toContain('transform: none')
  expect(css).not.toMatch(/#[\da-f]{3,8}\b|rgba?\(/i)
})
