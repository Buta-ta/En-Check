// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
vi.mock('../../utils/espaceMessager', () => ({ mesurerEspaceMessager: () => ({ left: 10, top: 10, width: 232, height: 44, texte: true }) }))
vi.mock('../MessagerPersonnage', () => ({ default: ({ salutation }) => <span data-salutation={salutation} /> }))
import VoyantCloche from '../VoyantCloche'
it('le clic salue sans effacer le vrai message ni écrire un état de lecture', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div'); document.body.append(host)
  const root = createRoot(host)
  vi.stubGlobal('requestAnimationFrame', cb => setTimeout(cb, 0))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
  const storage = vi.spyOn(Storage.prototype, 'setItem')
  try {
    await act(async () => { root.render(<div><VoyantCloche etat="rouge" mode="personnage" domaine="retards" cleSignal="r1" message="Un nouveau retard a été signalé." /></div>); await new Promise(r => setTimeout(r, 10)) })
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    expect(host.querySelector('.messager-notification-surtitre').textContent).toBe('À consulter')
    expect(host.querySelector('.messager-notification-corps').textContent).toBe('Un nouveau retard a été signalé.')
    expect(host.querySelector('.messager-notification-surtitre svg').getAttribute('aria-hidden')).toBe('true')
    const button = host.querySelector('button')
    expect(button.getAttribute('aria-label')).toBe('Saluer le messager')
    expect(button.closest('[aria-hidden=true]')).toBeNull()
    await act(async () => button.click())
    expect(host.querySelector('[data-salutation]').dataset.salutation).toBe('1')
    expect(host.textContent).toContain('Un nouveau retard a été signalé.')
    expect(storage).not.toHaveBeenCalled()
    expect(host.querySelector('dialog')).toBeNull()
    await act(async () => root.render(<div><VoyantCloche etat="vert" mode="personnage" /></div>))
    expect(host.querySelector('[data-messager-notification]')).toBeNull()
  } finally { await act(async () => root.unmount()); host.remove(); storage.mockRestore(); vi.unstubAllGlobals() }
})
