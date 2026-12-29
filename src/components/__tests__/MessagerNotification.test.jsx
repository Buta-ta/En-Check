// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, test, vi } from 'vitest'
vi.mock('../../utils/espaceMessager', () => ({ mesurerEspaceMessager: () => ({ left: 10, top: 10, width: 232, height: 44, texte: true }) }))
vi.mock('../MessagerPersonnage', () => ({ default: ({ salutation }) => <span data-salutation={salutation} /> }))
import VoyantCloche from '../VoyantCloche'
it('le clic salue sans effacer le vrai message ni écrire un état de lecture', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div'); document.body.append(host)
  const root = createRoot(host)
  vi.stubGlobal('requestAnimationFrame', cb => setTimeout(cb, 0))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
  const cible = { path: '/retards', date: '2026-10-15', key: 'r1' }
  const consulter = vi.fn(() => expect(host.querySelector('.messager-notification-texte')).not.toBeNull())
  const storage = vi.spyOn(Storage.prototype, 'setItem')
  try {
    await act(async () => { root.render(<div><VoyantCloche etat="rouge" mode="personnage" domaine="retards" cleSignal="r1" cible={cible} onConsulter={consulter} message="Un nouveau retard a été signalé." /></div>); await new Promise(r => setTimeout(r, 10)) })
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
    const fiche = host.querySelector('.messager-notification-texte')
    expect(fiche.tagName).toBe('BUTTON')
    expect(fiche.type).toBe('button')
    expect(fiche.getAttribute('aria-label')).toContain('Consulter :')
    await act(async () => fiche.click())
    expect(host.querySelector('.messager-notification-texte')).toBeNull()
    expect(host.querySelector('[data-salutation]').dataset.salutation).toBe('1')
    expect(consulter).toHaveBeenCalledExactlyOnceWith(cible)
    await act(async () => { window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 10)) })
    expect(host.querySelector('.messager-notification-texte')).toBeNull()
    await act(async () => root.render(<div><VoyantCloche etat="rouge" mode="personnage" domaine="retards" cleSignal="r2" cible={{ ...cible, key: 'r2' }} onConsulter={consulter} message="Un nouveau retard a été signalé." /></div>))
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    expect(host.querySelector('.messager-notification-texte')).not.toBeNull()
    expect(host.querySelector('[data-salutation]').dataset.salutation).toBe('0')
    expect(storage).toHaveBeenCalled()
    expect(host.querySelector('dialog')).toBeNull()
    await act(async () => root.render(<div><VoyantCloche etat="vert" mode="personnage" /></div>))
    expect(host.querySelector('[data-messager-notification]')).toBeNull()
  } finally { await act(async () => root.unmount()); host.remove(); storage.mockRestore(); vi.unstubAllGlobals() }
})

test('fermer masque cette fiche après démontage/remontage, sans acquitter la notification', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div'); document.body.append(host)
  const root = createRoot(host)
  vi.stubGlobal('requestAnimationFrame', cb => setTimeout(cb, 0))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
  const cleSignal = JSON.stringify(['u-close-test', 'e-close-test', 'retards', []])
  const cible = { path: '/retards', date: '2026-10-15', key: `dismiss-${Date.now()}` }
  const rendu = () => <div><VoyantCloche etat="rouge" mode="personnage" domaine="retards" cleSignal={cleSignal} cible={cible} onConsulter={vi.fn()} message="Message à fermer." /></div>
  try {
    await act(async () => { root.render(rendu()); await new Promise(r => setTimeout(r, 10)) })
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    expect(host.querySelector('.messager-notification-texte')).not.toBeNull()
    const fermer = host.querySelector('[aria-label="Fermer ce message à consulter"]')
    expect(fermer).not.toBeNull()
    await act(async () => fermer.click())
    expect(host.querySelector('.messager-notification-texte')).toBeNull()

    await act(async () => { root.unmount() })
    const rootRemonte = createRoot(host)
    await act(async () => { rootRemonte.render(rendu()); await new Promise(r => setTimeout(r, 10)) })
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    expect(host.querySelector('.messager-notification-texte')).toBeNull()
    expect(host.querySelector('[data-messager-notification]')).not.toBeNull()
    await act(async () => rootRemonte.unmount())
  } finally { host.remove(); vi.unstubAllGlobals() }
})
