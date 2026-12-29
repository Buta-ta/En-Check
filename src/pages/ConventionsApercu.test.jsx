// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import ConventionsApercu from './ConventionsApercu'

let container
let root
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root.render(<MemoryRouter><ConventionsApercu /></MemoryRouter>))
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

describe('aperçu conventionnel isolé', () => {
  it('examine la période fictive et efface le résultat au retour', async () => {
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Ouvrir la simulation'))
    await act(async () => button.click())
    expect(container.textContent).toContain('non attribué à EN NOUS')
    await act(async () => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(container.textContent).toContain('Fin de validité inconnue')
    expect(container.textContent).toContain('Aucun salaire ni bulletin')
    await act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Retour au dossier')).click())
    await act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Ouvrir la simulation')).click())
    expect(container.textContent).not.toContain('Résultat documentaire')
  })
})
