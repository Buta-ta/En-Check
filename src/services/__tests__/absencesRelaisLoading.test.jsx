// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, statSync } from 'node:fs'
import AbsencesLoadingScreen from '../../components/AbsencesLoadingScreen'
import PlanningLoadingScreen from '../../components/PlanningLoadingScreen'
import PausesLoadingScreen from '../../components/PausesLoadingScreen'

let host
let root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
})
const monter = (props = {}) => act(async () => root.render(<AbsencesLoadingScreen {...props} />))

describe('Absences — scène validée du calendrier des relais', () => {
  it('garde l’image entière et découpe trois silhouettes, sans coche dans la scène', async () => {
    await monter()
    const scene = host.querySelector('.abs-relais-scene')
    expect(scene).not.toBeNull()
    expect(scene.getAttribute('aria-hidden')).toBe('true')
    const images = scene.querySelectorAll('img')
    expect(images).toHaveLength(5)
    expect(images[0].getAttribute('src')).toBe('/images/absences-loading-relais.webp')
    for (const nom of ['decor', 'collaborateur', 'collegue', 'responsable']) {
      expect(scene.querySelector(`.abs-relais-${nom}`).getAttribute('src')).toBe(`/images/absences-relais-${nom}.webp`)
    }
    expect(scene.querySelector('.abs-relais-animation').dataset.ready).toBe('false')
    expect(scene.querySelectorAll('.abs-relais-jour')).toHaveLength(2)
    expect(scene.textContent).toBe('')
    expect(scene.querySelector('button')).toBeNull()
    expect(scene.querySelector('.emp-kiosk-screen')).toBeNull()
  })

  it('attend le décodage de tous les calques avant de basculer, même si load est répété', async () => {
    await monter()
    const calques = [...host.querySelectorAll('.abs-relais-calque')]
    const decor = host.querySelector('.abs-relais-animation')
    let finirDecodage
    for (const image of calques) image.decode = vi.fn().mockResolvedValue()
    calques[3].decode = vi.fn(() => new Promise((resolve) => { finirDecodage = resolve }))
    for (const image of [...calques, calques[0]]) {
      await act(async () => image.dispatchEvent(new Event('load')))
    }
    expect(decor.dataset.ready).toBe('false')
    await act(async () => finirDecodage())
    expect(decor.dataset.ready).toBe('true')
    expect(host.querySelector('.emp-loading-approved')).not.toBeNull()
  })

  it('revient à l’image fixe si un calque échoue, sans bloquer Passer', async () => {
    const onSkip = vi.fn()
    await monter({ onSkip })
    const images = host.querySelectorAll('.abs-relais-calque')
    for (const image of images) {
      image.decode = vi.fn().mockResolvedValue()
      await act(async () => image.dispatchEvent(new Event('load')))
    }
    expect(host.querySelector('.abs-relais-animation').dataset.ready).toBe('true')
    await act(async () => images[1].dispatchEvent(new Event('error')))
    expect(host.querySelector('.abs-relais-animation').dataset.ready).toBe('false')
    expect(host.querySelector('.emp-loading-approved')).not.toBeNull()
    await act(async () => host.querySelector('.emp-loading-skip').click())
    expect(onSkip).toHaveBeenCalledTimes(1)
  })

  it('reste sur l’image entière si le décodage échoue malgré load', async () => {
    await monter()
    for (const image of host.querySelectorAll('.abs-relais-calque')) {
      image.decode = vi.fn().mockRejectedValue(new Error('decode'))
      await act(async () => image.dispatchEvent(new Event('load')))
    }
    expect(host.querySelector('.abs-relais-animation').dataset.ready).toBe('false')
  })

  it('réutilise le fond des quatre pays, sans RD Congo', async () => {
    await monter({ darkMode: true })
    expect(host.querySelector('.emp-loading-shell').dataset.theme).toBe('dark')
    const pays = [...host.querySelectorAll('[data-country]')].map((e) => e.dataset.country)
    expect(pays).toEqual(['FR', 'BJ', 'CG', 'SN'])
    expect(host.querySelector('[data-country="CD"]')).toBeNull()
  })

  it('ne déclenche aucune sortie ou approbation quand l’introduction ou une étape finit', async () => {
    const onSkip = vi.fn()
    await monter({ onSkip, dataReady: false })
    const image = host.querySelector('.emp-loading-approved')
    expect(host.textContent).toContain('24 %')
    await act(async () => vi.advanceTimersByTime(4600))
    expect(host.textContent).toContain('95 %')
    expect(onSkip).not.toHaveBeenCalled()
    expect(host.querySelector('.emp-loading-approved')).toBe(image)
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull()
    const bouton = host.querySelector('.emp-loading-skip')
    await act(async () => bouton.click())
    expect(onSkip).toHaveBeenCalledTimes(1)
  })

  it('conserve l’attente des accès et ne montre 100 % que sur dataReady', async () => {
    await monter({ accessChecked: false })
    expect(host.textContent).toContain('Vérification de votre accès')
    expect(host.textContent).not.toContain('100 %')
    await monter({ accessChecked: true, dataReady: true })
    expect(host.textContent).toContain('100 %')
    expect(host.textContent).toContain('L’espace Absences est prêt')
    expect(host.querySelector('[aria-busy="false"]')).not.toBeNull()
  })

  it('laisse les autres illustrations et leurs cadrages inchangés', () => {
    for (const Composant of [PlanningLoadingScreen, PausesLoadingScreen]) {
      const html = renderToStaticMarkup(<Composant />)
      expect(html).not.toContain('abs-relais-scene')
      expect(html).not.toContain('absences-loading-relais.webp')
      expect(html).not.toContain('abs-relais-animation')
    }
  })

  it('dispose d’un WebP optimisé et d’un repli sans animation ni cadrage Planning', () => {
    const file = 'public/images/absences-loading-relais.webp'
    expect(readFileSync(file).subarray(8, 12).toString()).toBe('WEBP')
    expect(statSync(file).size).toBeLessThan(300 * 1024)
    const css = readFileSync('src/components/loading/AnimationCalendrierRelais.css', 'utf8')
    for (const nom of ['decor', 'collaborateur', 'collegue', 'responsable']) {
      const calque = readFileSync(`public/images/absences-relais-${nom}.webp`)
      expect(calque.subarray(8, 12).toString()).toBe('WEBP')
      expect(calque.byteLength).toBeLessThan(200 * 1024)
    }
    for (const mouvement of ['pose', 'ecoute', 'transmission']) {
      expect(css).toContain(`@keyframes abs-relais-${mouvement}`)
    }
    expect(css).toContain('transform: none;')
    expect(css).toContain('scale: 1;')
    expect(css).toContain('prefers-reduced-motion: reduce')
    expect(css).toContain('.abs-relais-animation { display: none; }')
    expect(css).not.toMatch(/#[a-f\d]{3,8}\b|rgba?\(/i)
  })
})
