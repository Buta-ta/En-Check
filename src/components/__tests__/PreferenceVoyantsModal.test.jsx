// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PreferenceVoyantsModal from '../PreferenceVoyantsModal'

let host, root, fermer
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  fermer = vi.fn()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks() })
const rendre = () => act(async () => root.render(<PreferenceVoyantsModal adminId="a" onClose={fermer} />))
describe('réglage personnel des voyants', () => {
  it('explique les pages concernées, les couleurs, le neutre et la portée du choix', async () => {
    await rendre()
    const texte = host.textContent
    for (const mot of ['Heures supplémentaires', 'Pointages', 'Retards', 'Absences', 'Planning', 'Rouge', 'Vert', 'Neutre', 'dans ce navigateur', 'réduction du mouvement']) expect(texte).toContain(mot)
    expect(host.querySelector('dialog').open).toBe(true)
  })
  it('propose un interrupteur nommé et conserve le choix au remontage', async () => {
    await rendre()
    let controle = host.querySelector('[role="switch"]')
    expect(controle.checked).toBe(true)
    expect(controle.getAttribute('aria-labelledby')).toBe('me-voyants-libelle')
    await act(async () => controle.click())
    expect(controle.checked).toBe(false)
    expect(host.querySelector('.me-voyants-statut').textContent).toBe('Désactivé')
    expect(localStorage.getItem('voyants_clignotement_a')).toBe('false')
    await act(async () => root.render(null))
    await rendre()
    controle = host.querySelector('[role="switch"]')
    expect(controle.checked).toBe(false)
  })
  it('signale un échec de stockage sans changer le choix affiché', async () => {
    await rendre()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('stockage refusé') })
    await act(async () => host.querySelector('[role="switch"]').click())
    expect(host.querySelector('[role="switch"]').checked).toBe(true)
    expect(host.querySelector('[role="alert"]').textContent).toContain('Enregistrement impossible')
  })
  it('les deux commandes ferment la même fenêtre', async () => {
    await rendre()
    await act(async () => host.querySelector('.me-voyants-fermer').click())
    expect(fermer).toHaveBeenCalledTimes(1)
    await act(async () => host.querySelector('.me-voyants-pied button').click())
    expect(fermer).toHaveBeenCalledTimes(2)
  })
})
