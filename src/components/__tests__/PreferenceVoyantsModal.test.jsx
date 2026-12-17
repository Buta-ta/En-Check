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
  it('propose trois modes exclusifs et conserve le choix au remontage', async () => {
    await rendre()
    const groupe = host.querySelector('[role="group"]')
    expect(groupe.getAttribute('aria-labelledby')).toBe('me-voyants-libelle')
    const boutons = () => [...host.querySelectorAll('[role="group"] button')]
    expect(boutons().map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false'])
    await act(async () => boutons()[1].click())
    expect(boutons().map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
    expect(localStorage.getItem('voyants_clignotement_a')).toBe('personnage')
    await act(async () => root.render(null))
    await rendre()
    expect(boutons()[1].getAttribute('aria-pressed')).toBe('true')
    await act(async () => boutons()[2].click())
    expect(boutons().map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true'])
    expect(localStorage.getItem('voyants_clignotement_a')).toBe('false')
  })
  it('signale un échec de stockage sans changer le mode affiché', async () => {
    await rendre()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('stockage refusé') })
    await act(async () => host.querySelectorAll('[role="group"] button')[1].click())
    expect(host.querySelectorAll('[role="group"] button')[0].getAttribute('aria-pressed')).toBe('true')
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
