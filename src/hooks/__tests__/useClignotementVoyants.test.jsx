// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import useClignotementVoyants from '../useClignotementVoyants'

let host, root
function Ecran({ id }) {
  const { actif, modifier, erreur } = useClignotementVoyants(id)
  return <><button onClick={() => modifier(!actif)}>{actif ? 'animé' : 'fixe'}</button>{erreur && <span role="alert">échec</span>}</>
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks() })
it('mémorise le choix par compte et le retrouve après remontage', async () => {
  await act(async () => root.render(<Ecran id="a" />))
  expect(host.textContent).toBe('animé')
  await act(async () => host.querySelector('button').click())
  expect(host.textContent).toBe('fixe')
  await act(async () => root.render(<Ecran id="b" />))
  expect(host.textContent).toBe('animé')
  await act(async () => root.render(<Ecran id="a" />))
  expect(host.textContent).toBe('fixe')
})
it('synchronise les onglets et signale une écriture impossible', async () => {
  await act(async () => root.render(<Ecran id="a" />))
  localStorage.setItem('voyants_clignotement_a', 'false')
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: 'voyants_clignotement_a' })))
  expect(host.textContent).toBe('fixe')
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('refusé') })
  await act(async () => host.querySelector('button').click())
  expect(host.textContent).toContain('fixe')
  expect(host.querySelector('[role=alert]')).not.toBeNull()
})
it('le personnage exclut toujours le clignotement et le stockage est isolé par compte', async () => {
  function Modes({ id }) {
    const { mode, actif, modifierMode } = useClignotementVoyants(id)
    return <button onClick={() => modifierMode('personnage')}>{mode}/{String(actif)}</button>
  }
  await act(async () => root.render(<Modes id="a" />))
  await act(async () => host.querySelector('button').click())
  expect(host.textContent).toBe('personnage/false')
  await act(async () => root.render(<Modes id="b" />))
  expect(host.textContent).toBe('cadre/true')
  await act(async () => root.render(<Modes id="a" />))
  expect(host.textContent).toBe('personnage/false')
  localStorage.setItem('voyants_clignotement_a', 'false')
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: 'voyants_clignotement_a' })))
  expect(host.textContent).toBe('fixe/false')
})
