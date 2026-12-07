// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AdresseResumeEmploye from '../../components/AdresseResumeEmploye'
const mocks = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabaseEmployee: { functions: { invoke: mocks.invoke } } }))
let host, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; mocks.invoke.mockReset(); mocks.invoke.mockResolvedValue({ data: { adresse: null } }); host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); history.replaceState(null, '', '/') })
it('affiche l’état, envoie une demande et ne prétend pas confirmer l’adresse', async () => {
  await act(async () => root.render(<AdresseResumeEmploye />))
  expect(host.textContent).toContain('aucune adresse personnelle confirmée')
  const input = host.querySelector('input'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  await act(async () => { setter.call(input, 'alice@example.test'); input.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(mocks.invoke).toHaveBeenCalledWith('adresse-resume', { body: { action: 'demander', email: 'alice@example.test' } })
  expect(host.textContent).toContain('Courriel envoyé')
  expect(host.textContent).not.toContain('adresse confirmée')
})
it('retire le jeton de l’URL et confirme seulement avec la session employé', async () => {
  history.replaceState(null, '', '/employee/informations#confirmer-adresse=abc')
  await act(async () => root.render(<AdresseResumeEmploye />))
  expect(mocks.invoke).toHaveBeenCalledWith('adresse-resume', { body: { action: 'confirmer', token: 'abc' } })
  expect(location.hash).toBe('')
  expect(host.textContent).toContain('Adresse confirmée')
})
it('affiche les erreurs et jamais un succès en cas de refus', async () => {
  mocks.invoke.mockResolvedValue({ error: { context: { json: async () => ({ error: 'Lien expiré' }) } } })
  history.replaceState(null, '', '/employee/informations#confirmer-adresse=abc')
  await act(async () => root.render(<AdresseResumeEmploye />))
  expect(host.querySelector('[role="alert"]').textContent).toContain('Lien expiré')
  expect(host.textContent).not.toContain('Adresse confirmée')
})
