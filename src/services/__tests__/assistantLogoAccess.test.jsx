// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AssistantDock from '../../components/AssistantDock'
import EnCheckSearchTrigger from '../../components/EnCheckSearchTrigger'
import EnCheckBrandMark from '../../components/EnCheckBrandMark'
import AssistantSearchSlot from '../../components/AssistantSearchSlot'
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
const trigger = () => host.querySelector('[aria-label="En-Check — ouvrir la recherche intelligente"]')
const click = async el => act(async () => el.click())
const newChat = async () => {
  if (!panel().classList.contains('is-expanded')) {
    await type('bonjour')
    await act(async () => input().closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  }
  await click(panel().querySelector('.ec-assistant-new'))
}
const type = async text => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input(), text)
  input().dispatchEvent(new Event('input', { bubbles: true }))
})
function Fixture() {
  const navigate = useNavigate()
  const [actions, setActions] = useState(0)
  return <><header>Page métier</header><AssistantSearchSlot /><button onClick={() => setActions(n => n + 1)}>Action métier {actions}</button><EnCheckSearchTrigger size={30} /><EnCheckSearchTrigger size={44} />
    <EnCheckBrandMark size={20} />
    <button onClick={() => navigate('/pointages')}>Autre page</button><AssistantDock /></>
}
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  localStorage.clear()
  localStorage.setItem('admin', JSON.stringify({ id: 'a', enterprise_id: 'e1' }))
  auth.mockImplementation(cb => { authReset = cb; return { data: { subscription: { unsubscribe: vi.fn() } } } })
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  await act(async () => root.render(<MemoryRouter><AssistantSearchProvider><Fixture /></AssistantSearchProvider></MemoryRouter>))
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove(); localStorage.clear(); vi.useRealTimers(); vi.clearAllMocks()
})
it('reste fermé, sans dock/espacement ni appel ; boutons nommés et logos décoratifs inertes', () => {
  expect(!panel().hidden).toBe(false)
  expect(document.querySelector('.ec-assistant-dock, .ec-assistant-space')).toBeNull()
  expect(trigger().hasAttribute('aria-haspopup')).toBe(false)
  expect(trigger().getAttribute('aria-expanded')).toBe('false')
  expect(trigger().textContent).toContain('Ctrl K')
  expect(host.querySelector('svg[aria-label="En-Check"]:not(button svg)')).toBeTruthy()
  expect(search).not.toHaveBeenCalled()
})
it('un clic ouvre directement et place le focus ; fermer et rouvrir garde le brouillon', async () => {
  const opener = trigger()
  await click(opener)
  expect(!panel().hidden).toBe(true)
  expect(document.activeElement).toBe(input())
  expect(opener.getAttribute('aria-expanded')).toBe('true')
  await type('Mon brouillon')
  await click(panel().querySelector('[aria-label="Fermer l’assistant"]'))
  expect(!panel().hidden).toBe(false)
  expect(document.activeElement).toBe(opener)
  await click(host.querySelectorAll('[aria-label="En-Check — ouvrir la recherche intelligente"]')[1])
  expect(input().value).toBe('Mon brouillon')
  expect(search).not.toHaveBeenCalled()
})
it('l’étincelle du champ remet le focus sans fermer ni effacer', async () => {
  await click(trigger()); await type('À conserver')
  await click(panel().querySelector('.ec-assistant-focus'))
  expect(!panel().hidden).toBe(true)
  expect(input().value).toBe('À conserver')
  expect(document.activeElement).toBe(input())
})
it('Échap ferme depuis la saisie, le clic extérieur reste utilisable ; nouvelle discussion efface explicitement', async () => {
  await click(trigger()); await type('Brouillon')
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })))
  expect(!panel().hidden).toBe(false)
  await click(trigger()); expect(input().value).toBe('Brouillon')
  await newChat()
  expect(input().value).toBe('')
  expect(!panel().hidden).toBe(true)
  await click(panel())
  expect(!panel().hidden).toBe(true)
})
it('préserve une réponse et les échanges à la fermeture, mais nouvelle discussion les efface', async () => {
  await click(trigger()); await type('bonjour')
  await act(async () => input().closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  const question = panel().querySelector('.ec-dialogue-user').textContent
  const response = panel().querySelector('.ec-dialogue-answer')?.textContent || panel().textContent
  await click(panel().querySelector('[aria-label="Fermer l’assistant"]'))
  await click(trigger())
  expect(panel().querySelector('.ec-dialogue-user').textContent).toBe(question)
  expect(panel().textContent).toContain(response)
  await newChat()
  expect(panel().querySelector('.ec-dialogue-user')).toBeNull()
})
it.each(['ctrlKey', 'metaKey'])('conserve le raccourci %s + K et restitue le focus', async modifier => {
  trigger().focus()
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', [modifier]: true, cancelable: true })))
  expect(!panel().hidden).toBe(true)
  expect(document.activeElement).toBe(input())
  await click(panel().querySelector('[aria-label="Fermer l’assistant"]'))
  expect(document.activeElement).toBe(trigger())
})
it('ne recouvre pas une autre modale, par logo ou raccourci', async () => {
  const business = document.createElement('div'); business.setAttribute('role', 'dialog'); document.body.append(business)
  try {
    await click(trigger())
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })))
    expect(!panel().hidden).toBe(false)
  } finally { business.remove() }
})
it('ne réutilise pas le brouillon si le contexte entreprise change avant le prochain timer', async () => {
  await click(trigger()); await type('Donnée entreprise A')
  await click(panel().querySelector('[aria-label="Fermer l’assistant"]'))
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
  expect(!panel().hidden).toBe(false)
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
    expect(!panel().hidden).toBe(true)
    await newChat()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true })))
    expect(document.activeElement).toBe(input())
  } finally { business.remove() }
})
it('ouvre le champ et ses deux capsules sous l’en-tête et laisse agir la page sans verrou ni voile', async () => {
  await click(trigger())
  expect(panel().tagName).toBe('SECTION')
  expect(panel().closest('[role="dialog"], dialog, [aria-modal="true"]')).toBeNull()
  expect(host.querySelector('header').nextElementSibling.contains(panel())).toBe(true)
  expect(panel().querySelector('.ec-assistant-content').hidden).toBe(true)
  expect(panel().querySelector('.ec-dialogue-welcome')).toBeNull()
  await type('Brouillon')
  await click([...host.querySelectorAll('button')].find(b => b.textContent === 'Action métier 0'))
  expect(host.textContent).toContain('Action métier 1')
  expect(input().value).toBe('Brouillon')
  expect(!panel().hidden).toBe(true)
  expect(document.querySelector('[inert]')).toBeNull()
})
it('garde l’échange dans le même slot même sur très grand écran, sans perdre le brouillon', async () => {
  const width = window.innerWidth
  try {
    window.innerWidth = 1800
    await act(async () => window.dispatchEvent(new Event('resize')))
    await click(trigger()); await type('bonjour')
    await act(async () => input().closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await type('À conserver')
    const slot = panel().parentElement
    expect(slot.classList.contains('ec-assistant-inline-slot')).toBe(true)
    expect(host.querySelector('.ec-assistant-side-slot')).toBeNull()
    window.innerWidth = 900
    await act(async () => window.dispatchEvent(new Event('resize')))
    expect(panel().parentElement).toBe(slot)
    expect(input().value).toBe('À conserver')
    await click(panel().querySelector('[aria-label="Réduire l’échange"]'))
    expect(panel().querySelector('.ec-assistant-content').hidden).toBe(true)
    expect(input().value).toBe('À conserver')
    await click(panel().querySelector('.ec-assistant-resume'))
    expect(panel().querySelector('.ec-assistant-content').hidden).toBe(false)
    expect(panel().querySelector('.ec-dialogue-user').textContent).toBe('bonjour')
  } finally { window.innerWidth = width }
})
it('prépare une suggestion sans envoyer de requête ni développer un grand accueil', async () => {
  await click(trigger())
  const suggestions = panel().querySelectorAll('.ec-assistant-suggestions button')
  expect(suggestions).toHaveLength(2)
  expect(panel().querySelector('.ec-assistant-panel-header')).toBeNull()
  expect(panel().querySelector('.ec-assistant-context')).toBeNull()
  expect(input().placeholder).toBe('Une question sur En-Check ?')
  await click(suggestions[0])
  expect(input().value).toBe('Quels jours fériés arrivent bientôt ?')
  expect(document.activeElement).toBe(input())
  expect(panel().querySelector('.ec-assistant-content').hidden).toBe(true)
  expect(search).not.toHaveBeenCalled()
})
