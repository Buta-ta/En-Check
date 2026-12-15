// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync, statSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PausesLoadingScreen from '../../components/PausesLoadingScreen'
import { DUREE_MIN_CHARGEMENT_MS } from '../../hooks/useLoadingMinimum'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
beforeEach(() => {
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
const mount = async props => act(async () => root.render(<PausesLoadingScreen {...props} />))

describe('Pauses — scène de dépointage validée', () => {
  it.each([false, true])('emprunte le fond Employés et conserve une seule scène, sombre=%s', darkMode => {
    const html = renderToStaticMarkup(<PausesLoadingScreen darkMode={darkMode} onSkip={() => {}} />)
    expect(html).toContain('emp-loading-shell--map')
    expect(html).toContain('data-testid="loading-coverage-map"')
    expect(html).toContain(`data-theme="${darkMode ? 'dark' : 'light'}"`)
    expect(html).toContain('pauses-depointage-scene')
    expect(html).toContain('/images/pauses-loading-equipe.webp')
    expect(html).not.toContain('pauses-loading-depointage.jpg')
    expect(html).not.toContain('emp-loading-layers')
    expect(html).not.toContain('emp-kiosk-screen')
    expect(html).not.toContain('employes-loading-approved.webp')
    expect(html).toContain('25 %')
    expect(html).toContain('Passer l’animation')
    expect(html.match(/data-country=/g)).toHaveLength(4)
  })

  it('garde les étapes et ne déclenche pas de sortie automatique décorative', async () => {
    const onSkip = vi.fn()
    await mount({ onSkip })
    expect(host.textContent).toContain('Étape 1/4')
    await act(async () => vi.advanceTimersByTime(DUREE_MIN_CHARGEMENT_MS / 4))
    expect(host.textContent).toContain('Étape 2/4')
    await act(async () => vi.advanceTimersByTime(DUREE_MIN_CHARGEMENT_MS))
    expect(host.textContent).toContain('Étape 4/4')
    expect(host.textContent).toContain('95 %')
    expect(host.textContent).not.toContain('100 %')
    expect(onSkip).not.toHaveBeenCalled()
    await act(async () => host.querySelector('button').click())
    expect(onSkip).toHaveBeenCalledTimes(1)
  })

  it('affiche 100 % uniquement quand les données sont prêtes et arrête le zoom de la scène', async () => {
    await mount({ dataReady: true })
    expect(host.querySelector('[aria-busy="false"]')).not.toBeNull()
    expect(host.textContent).toContain('100 %')
    expect(host.textContent).toContain('L’espace Pauses est prêt')
    expect(host.querySelector('.pauses-depointage-scene.est-pret')).not.toBeNull()
  })

  it('reste utilisable si l’illustration ne charge pas', async () => {
    const onSkip = vi.fn()
    await mount({ onSkip })
    await act(async () => host.querySelector('.emp-loading-approved').dispatchEvent(new Event('error')))
    expect(host.querySelector('.emp-loading-stage')).toBeNull()
    expect(host.textContent).toContain('Chargement de l’espace Pauses')
    expect(host.querySelector('.pointages-loading-bar-fill')).not.toBeNull()
    await act(async () => host.querySelector('button').click())
    expect(onSkip).toHaveBeenCalledOnce()
  })

  it('libère les minuteurs au démontage', async () => {
    await mount({})
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    await act(async () => root.render(null))
    expect(vi.getTimerCount()).toBe(0)
  })

  it('sert un WebP optimisé en conservant le format 3:2 et le mouvement réduit', () => {
    const file = 'public/images/pauses-loading-equipe.webp'
    expect(readFileSync(file).subarray(8, 12).toString()).toBe('WEBP')
    expect(statSync(file).size).toBeLessThan(300 * 1024)
    const css = readFileSync('src/components/loading/PausesDepointageScene.css', 'utf8')
    expect(css).toContain('aspect-ratio: 3 / 2;')
    expect(css).toContain('pauses-depointage-zoom 2.2s ease-in-out infinite')
    expect(css).toContain('prefers-reduced-motion: reduce')
    expect(css).toContain('animation: none;')
    expect(css).toContain('transform: none;')
    expect(css).not.toMatch(/#[a-f\d]{3,8}\b|rgba?\(|blur\(/i)
  })
})
