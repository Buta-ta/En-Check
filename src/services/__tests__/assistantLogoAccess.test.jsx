// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AssistantDock from '../../components/AssistantDock'
import EnCheckSearchTrigger from '../../components/EnCheckSearchTrigger'
import EnCheckBrandMark from '../../components/EnCheckBrandMark'
import { AssistantSearchProvider } from '../../components/AssistantSearchAccess'
import { SESSION_TTL } from '../assistantDialogue'

const { search, auth } = vi.hoisted(() => ({ search: vi.fn(), auth: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: auth } } }))
vi.mock('../holidayService', () => ({ default: {} }))
vi.mock('../spotlightService', () => ({ searchSpotlight: search }))
vi.mock('../../components/SpotlightSearch/SearchResults', () => ({ default: () => null }))

let root, host, authReset
const panel = () => document.getElementById('ec-assistant-panel')
const input = () => panel().querySelector('input')
const trigger = () => host.querySelector('.ec-brand-search')
const click = async el => act(async () => el.click())
const type = async text => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input(), text)
  input().dispatchEvent(new Event('input', { bubbles: true }))
})
function Fixture() {
  const navigate = useNavigate()
  return <><EnCheckSearchTrigger size={30} /><EnCheckSearchTrigger size={44} />
    <EnCheckBrandMark size={20} />
    <button onClick={() => navigate('/pointages')}>Autre page</button><AssistantDock /></>
}
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  localStorage.clear()
  localStorage.setItem('admin', JSON.stringify({ id: 'a', enterprise_id: 'e1' }))
  auth.mockImplementation(cb => { authReset = cb; return { data: { subscription: { unsubscribe: vi.fn() } } } })
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  await act(async () => root.render(<MemoryRouter><AssistantSearchProvider><Fixture /></AssistantSearchProvider></MemoryRouter>))
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove(); localStorage.clear(); vi.useRealTimers(); vi.clearAllMocks()
})
it('reste fermé, sans dock/espacement ni appel ; boutons nommés et logos décoratifs inertes', () => {
  expect(panel().open).toBe(false)
  expect(document.querySelector('.ec-assistant-dock, .ec-assistant-space')).toBeNull()
  expect(trigger().getAttribute('aria-haspopup')).toBe('dialog')
  expect(trigger().getAttribute('aria-expanded')).toBe('false')
  expect(trigger().textContent).toContain('Ctrl K')
  expect(host.querySelector('svg[aria-label="En-Check"]:not(button svg)')).toBeTruthy()
  expect(search).not.toHaveBeenCalled()
})
it('un clic ouvre directement et place le focus ; fermer et rouvrir garde le brouillon', async () => {
  const opener = trigger()
  await click(opener)
  expect(panel().open).toBe(true)
  expect(document.activeElement).toBe(input())
  expect(opener.getAttribute('aria-expanded')).toBe('true')
  await type('Mon brouillon')
  await click(panel().querySelector('[aria-label="Fermer l’assistant"]'))
  expect(panel().open).toBe(false)
  expect(document.activeElement).toBe(opener)
  await click(host.querySelectorAll('.ec-brand-search')[1])
  expect(input().value).toBe('Mon brouillon')
  expect(search).not.toHaveBeenCalled()
})
it('le logo du panneau remet le focus sans fermer ni effacer', async () => {
  await click(trigger()); await type('À conserver')
  await click(panel().querySelector('.ec-brand-search'))
  expect(panel().open).toBe(true)
  expect(input().value).toBe('À conserver')
  expect(document.activeElement).toBe(input())
})
it('Échap et clic extérieur ferment ; nouvelle discussion efface explicitement', async () => {
  await click(trigger()); await type('Brouillon')
  await act(async () => panel().dispatchEvent(new Event('cancel', { cancelable: true })))
  expect(panel().open).toBe(false)
  await click(trigger()); expect(input().value).toBe('Brouillon')
  await click(panel().querySelector('.ec-assistant-new'))
  expect(input().value).toBe('')
  expect(panel().open).toBe(true)
  await click(panel())
  expect(panel().open).toBe(false)
})
it('préserve une réponse et les échanges à la fermeture, mais nouvelle discussion les efface', async () => {
  await click(trigger()); await type('bonjour')
  await act(async () => input().closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  const question = panel().querySelector('.ec-dialogue-user').textContent
  const response = panel().querySelector('.ec-dialogue-answer')?.textContent || panel().textContent
  await click(panel().querySelector('.ec-assistant-close'))
  await click(trigger())
  expect(panel().querySelector('.ec-dialogue-user').textContent).toBe(question)
  expect(panel().textContent).toContain(response)
  await click(panel().querySelector('.ec-assistant-new'))
  expect(panel().querySelector('.ec-dialogue-user')).toBeNull()
})
it.each(['ctrlKey', 'metaKey'])('conserve le raccourci %s + K et restitue le focus', async modifier => {
  trigger().focus()
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', [modifier]: true, cancelable: true })))
  expect(panel().open).toBe(true)
  expect(document.activeElement).toBe(input())
  await click(panel().querySelector('.ec-assistant-close'))
  expect(document.activeElement).toBe(trigger())
})
it('ne recouvre pas une autre modale, par logo ou raccourci', async () => {
  const business = document.createElement('div'); business.setAttribute('role', 'dialog'); document.body.append(business)
  try {
    await click(trigger())
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })))
    expect(panel().open).toBe(false)
  } finally { business.remove() }
})
it('ne réutilise pas le brouillon si le contexte entreprise change avant le prochain timer', async () => {
  await click(trigger()); await type('Donnée entreprise A')
  await click(panel().querySelector('.ec-assistant-close'))
  localStorage.setItem('admin', JSON.stringify({ id: 'a', enterprise_id: 'e2' }))
  await click(trigger())
  expect(input().value).toBe('')
})
it('efface le brouillon lors de la déconnexion et de la navigation', async () => {
  await click(trigger()); await type('Donnée à oublier')
  await act(async () => authReset('SIGNED_OUT'))
  expect(input().value).toBe('')
  await type('Autre brouillon')
  await click([...host.querySelectorAll('button')].find(b => b.textContent === 'Autre page'))
  expect(panel().open).toBe(false)
  await click(trigger()); expect(input().value).toBe('')
})
it('efface la mémoire de conversation expirée', async () => {
  await click(trigger()); await type('bonjour')
  await act(async () => input().closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  await type('Brouillon privé')
  await act(async () => vi.advanceTimersByTime(SESSION_TTL + 1000))
  expect(input().value).toBe('')
  expect(panel().querySelector('.ec-dialogue-user')).toBeNull()
})
it('un composant réutilisé hors coque protégée reste un simple logo', async () => {
  await act(async () => root.render(<EnCheckSearchTrigger size={30} />))
  expect(host.querySelector('button')).toBeNull()
  expect(host.querySelector('svg')).toBeTruthy()
})

it('ignore une modale métier masquée et recentre le raccourci dans la recherche déjà ouverte', async () => {
  const business = document.createElement('div')
  business.setAttribute('role', 'dialog'); business.hidden = true; document.body.append(business)
  try {
    await click(trigger())
    expect(panel().open).toBe(true)
    await click(panel().querySelector('.ec-assistant-new'))
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true })))
    expect(document.activeElement).toBe(input())
  } finally { business.remove() }
})
it('suit le viewport visuel pour maintenir la saisie au-dessus du clavier puis nettoie ses écouteurs', async () => {
  const viewport = new EventTarget()
  Object.assign(viewport, { height: 400, offsetTop: 0 })
  const remove = vi.spyOn(viewport, 'removeEventListener')
  vi.stubGlobal('visualViewport', viewport)
  try {
    await click(trigger())
    expect(panel().style.getPropertyValue('--ec-assistant-viewport-height')).toBe('400px')
    expect(panel().style.getPropertyValue('--ec-assistant-keyboard-offset')).toBe(`${innerHeight - 400}px`)
    viewport.height = 300
    await act(async () => viewport.dispatchEvent(new Event('resize')))
    expect(panel().style.getPropertyValue('--ec-assistant-viewport-height')).toBe('300px')
    await click(panel().querySelector('.ec-assistant-close'))
    expect(panel().style.getPropertyValue('--ec-assistant-viewport-height')).toBe('')
    expect(remove).toHaveBeenCalledTimes(2)
  } finally { vi.unstubAllGlobals() }
})
