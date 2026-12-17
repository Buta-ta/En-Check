// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PreferenceVoyantsModal from '../PreferenceVoyantsModal'

vi.mock('../MessagerPersonnage', () => ({ default: ({ salutation, apercu }) => <svg data-apercu={String(apercu)} data-salutation={salutation} /> }))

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
    const boutons = () => [...host.querySelectorAll('[aria-labelledby="me-voyants-libelle"] button')]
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
    await act(async () => host.querySelectorAll('[aria-labelledby="me-voyants-libelle"] button')[1].click())
    expect(host.querySelectorAll('[aria-labelledby="me-voyants-libelle"] button')[0].getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('[role="alert"]').textContent).toContain('Enregistrement impossible')
  })
  it('montre le vrai aperçu seulement en mode messager et réserve les futurs personnages', async () => {
    await rendre()
    expect(host.querySelector('.me-voyants-apercu')).toBeNull()
    await act(async () => host.querySelectorAll('[aria-labelledby="me-voyants-libelle"] button')[1].click())
    const apercu = () => host.querySelector('[data-apercu="true"]')
    expect(apercu()).not.toBeNull()
    expect(apercu().getAttribute('data-salutation')).toBe('0')
    expect(host.querySelectorAll('.me-voyants-personnages button:disabled')).toHaveLength(2)
    expect(host.querySelector('.me-voyants-avatar[aria-pressed="true"]').textContent).toContain('Messager En-Check')
    const ecriture = vi.spyOn(Storage.prototype, 'setItem')
    await act(async () => host.querySelector('.me-voyants-tester').click())
    expect(apercu().getAttribute('data-salutation')).toBe('1')
    expect(ecriture).not.toHaveBeenCalled()
    await act(async () => host.querySelector('.me-voyants-tester').click())
    expect(apercu().getAttribute('data-salutation')).toBe('2')
    expect(host.textContent).toContain('Aucun de ces gestes ne marque le message comme lu')
    await act(async () => host.querySelectorAll('[aria-labelledby="me-voyants-libelle"] button')[2].click())
    expect(host.querySelector('.me-voyants-apercu')).toBeNull()
    expect(host.textContent).toContain('couleurs du voyant restent fixes')
  })
  it('garde la légende repliée et une bascule sélectionnée lisible sans couleur', async () => {
    await rendre()
    expect(host.querySelector('details').open).toBe(false)
    expect(host.querySelector('summary').textContent).toContain('Comprendre les couleurs')
    const actif = host.querySelector('[aria-labelledby="me-voyants-libelle"] [aria-pressed="true"]')
    expect(actif.textContent).toBe('Cadre')
    expect(actif.querySelector('svg')).not.toBeNull()
  })
  it('les deux commandes ferment la même fenêtre', async () => {
    await rendre()
    await act(async () => host.querySelector('.me-voyants-fermer').click())
    expect(fermer).toHaveBeenCalledTimes(1)
    await act(async () => host.querySelector('.me-voyants-pied button').click())
    expect(fermer).toHaveBeenCalledTimes(2)
  })
})
