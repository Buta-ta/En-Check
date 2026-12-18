// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ModaleSemaine from '../ModaleSemaine'
import { semaineVide } from '../semaine'

let node, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })
function change(el, value) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }
async function render(props = {}) { await act(async () => root.render(<ModaleSemaine initialSemaine={semaineVide()} dateMinimale="2027-01-02" onClose={vi.fn()} onSave={vi.fn()} {...props} />)) }
async function submit() { await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))) }

describe('maquette fonctionnelle préparatoire de la semaine', () => {
  it('affiche les sept jours et refuse une date dans le passé ou absente', async () => {
    const save = vi.fn(); await render({ onSave: save })
    expect(node.querySelectorAll('.sem-jour')).toHaveLength(7)
    expect(node.textContent).toContain('Les dates planifiées dans le passé ne seront pas affectées.')
    await submit(); expect(save).not.toHaveBeenCalled(); expect(node.querySelector('[role="alert"]').textContent).toContain('date d’effet')
    await act(async () => change(node.querySelector('input[type="date"]'), '2027-01-01'))
    await submit(); expect(save).not.toHaveBeenCalled()
  })
  it('transmet les horaires précis sans inventer les autres jours', async () => {
    const save = vi.fn().mockResolvedValue(); await render({ onSave: save })
    await act(async () => node.querySelector('.sem-jour input[type="checkbox"]').click())
    await act(async () => { change(node.querySelector('[aria-label="Début Lundi"]'), '08:00'); change(node.querySelector('[aria-label="Fin Lundi"]'), '17:00'); change(node.querySelector('input[type="date"]'), '2027-01-05') })
    await submit()
    expect(save).toHaveBeenCalledOnce()
    const resultat = save.mock.calls[0][0]
    expect(resultat.effet).toBe('2027-01-05')
    expect(resultat.jours).toHaveLength(7)
    expect(resultat.jours[0]).toMatchObject({ jour: 1, actif: true, debut: '08:00', fin: '17:00' })
    expect(resultat.jours[1]).toMatchObject({ jour: 2, actif: false, debut: null })
  })
  it('annonce un échec sans fermer la modale', async () => {
    const close = vi.fn(); const save = vi.fn().mockRejectedValue(new Error('refus'))
    await render({ onSave: save, onClose: close })
    await act(async () => change(node.querySelector('input[type="date"]'), '2027-01-05'))
    await submit()
    expect(node.querySelector('[role="alert"]').textContent).toContain('n’a pas pu être enregistrée')
    expect(close).not.toHaveBeenCalled()
  })
  it('ne lance qu’une sauvegarde lorsque deux soumissions arrivent avant le rendu', async () => {
    let terminer
    const save = vi.fn(() => new Promise(resolve => { terminer = resolve }))
    await render({ onSave: save })
    await act(async () => change(node.querySelector('input[type="date"]'), '2027-01-05'))
    await act(async () => {
      node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(save).toHaveBeenCalledOnce()
    await act(async () => terminer())
  })
  it('refuse d’enregistrer sans date minimale fournie par le serveur', async () => {
    const save = vi.fn(); await render({ onSave: save, dateMinimale: null })
    await act(async () => change(node.querySelector('input[type="date"]'), '2027-01-05'))
    await submit()
    expect(save).not.toHaveBeenCalled(); expect(node.querySelector('[role="alert"]').textContent).toContain('date minimale est indisponible')
  })
})

it('en aperçu reste interactif sans proposer ni exécuter de sauvegarde', async () => {
  const save = vi.fn()
  await render({ apercu: true, onSave: save, dateMinimale: null })
  expect(node.textContent).toContain('Aperçu vierge')
  expect(node.textContent).toContain('Aucune modification n’est enregistrée')
  expect(node.querySelector('button[type="submit"]')).toBeNull()
  await act(async () => node.querySelector('.sem-jour input[type="checkbox"]').click())
  expect(node.querySelector('[aria-label="Début Lundi"]')).not.toBeNull()
  await submit()
  expect(save).not.toHaveBeenCalled()
})

it('applique le même horaire seulement aux jours travaillés puis permet de les différencier', async () => {
  const save = vi.fn().mockResolvedValue()
  await render({ onSave: save })
  await act(async () => node.querySelector('input[type="radio"]').click())
  await act(async () => {
    change(node.querySelector('[aria-label="Début commun"]'), '08:00')
    change(node.querySelector('[aria-label="Fin commune"]'), '17:00')
    node.querySelectorAll('.sem-jour input[type="checkbox"]')[1].click()
    node.querySelectorAll('.sem-jour input[type="checkbox"]')[2].click()
    change(node.querySelector('input[type="date"]'), '2027-01-05')
  })
  await submit()
  expect(save).toHaveBeenCalledOnce()
  let jours = save.mock.calls[0][0].jours
  expect(jours[0]).toMatchObject({ actif: true, debut: '08:00', fin: '17:00' })
  expect(jours[1]).toMatchObject({ actif: true, debut: '08:00', fin: '17:00' })
  expect(jours[2]).toMatchObject({ actif: false, debut: null })
  await act(async () => node.querySelectorAll('input[type="radio"]')[1].click())
  await act(async () => change(node.querySelector('[aria-label="Début Mardi"]'), '09:00'))
  await submit()
  jours = save.mock.calls[1][0].jours
  expect(jours[0].debut).toBe('08:00')
  expect(jours[1].debut).toBe('09:00')
})

it('en choisissant un horaire commun utilise le premier jour actif et le propage aux nouveaux jours', async () => {
  const initiale = semaineVide()
  initiale[0] = { ...initiale[0], actif: true, debut: '08:00', fin: '17:00', pause: true, pauseDebut: '12:00', pauseFin: '13:00' }
  initiale[1] = { ...initiale[1], actif: true, debut: '09:00', fin: '18:00' }
  const save = vi.fn().mockResolvedValue()
  await render({ initialSemaine: initiale, onSave: save })
  await act(async () => node.querySelector('input[type="radio"]').click())
  await act(async () => {
    node.querySelectorAll('.sem-jour input[type="checkbox"]')[3].click()
    change(node.querySelector('input[type="date"]'), '2027-01-05')
  })
  await submit()
  const jours = save.mock.calls[0][0].jours
  for (const index of [0, 1, 2]) expect(jours[index]).toMatchObject({ actif: true, debut: '08:00', fin: '17:00', pause: true, pauseDebut: '12:00', pauseFin: '13:00' })
})
