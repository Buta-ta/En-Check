// @vitest-environment jsdom
import React, { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import ModaleGestionPlanning from '../ModaleGestionPlanning'

let root, node, fermer, continuer
const option = scope => node.querySelector(`[data-scope="${scope}"]`)
const boutonContinuer = () => [...node.querySelectorAll('button')].find(button => button.textContent.trim() === 'Continuer')
async function monter(props = {}) {
  await act(async () => root.render(
    <ModaleGestionPlanning onClose={fermer} onContinue={continuer} {...props} />
  ))
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  fermer = vi.fn()
  continuer = vi.fn()
})

afterEach(async () => {
  await act(async () => root.unmount())
  node.remove()
  vi.restoreAllMocks()
})

it('préselectionne « Cette date » depuis une case et transmet sa portée après confirmation', async () => {
  await monter({
    initialScope: 'date',
    contexte: { employeeId: 'emp-1', employeeName: 'Ada Test', date: '2026-11-24' },
  })

  expect(node.querySelector('[role="dialog"]').textContent).toContain('Gérer le planning')
  expect(node.querySelector('[role="dialog"]').textContent).toContain('Exception pour mar. 24 nov.')
  expect(option('date').getAttribute('aria-checked')).toBe('true')
  expect(node.textContent).toContain('Portée : cette date uniquement')
  expect(boutonContinuer().disabled).toBe(false)

  await act(async () => boutonContinuer().click())
  expect(continuer).toHaveBeenCalledWith('date')
})

it('n’autorise pas une date seule sans contexte collaborateur/date et indique comment l’ouvrir', async () => {
  await monter({ initialScope: 'date' })

  expect(node.textContent).toContain('ouvrez cette fenêtre depuis une case de collaborateur')
  expect(boutonContinuer().disabled).toBe(true)
  await act(async () => option('regles').click())
  expect(boutonContinuer().disabled).toBe(false)
  await act(async () => boutonContinuer().click())
  expect(continuer).toHaveBeenCalledWith('regles')
})

it('refuse une date mal formée même si un collaborateur est sélectionné', async () => {
  await monter({
    initialScope: 'date',
    contexte: { employeeId: 'emp-1', employeeName: 'Ada Test', date: '2026-02-31' },
  })

  expect(node.textContent).toContain('La date de cette case est illisible')
  expect(boutonContinuer().disabled).toBe(true)
})

it('verrouille le planning général sans entreprise, mais laisse accessibles les modèles', async () => {
  await monter({ initialScope: 'entreprise', entrepriseDisponible: false })

  expect(node.textContent).toContain('Sélectionnez une entreprise dans la barre latérale')
  expect(boutonContinuer().disabled).toBe(true)
  await act(async () => option('modeles').click())
  expect(node.textContent).toContain('Modèles à appliquer, sans changer le planning général')
  expect(boutonContinuer().disabled).toBe(false)
  await act(async () => boutonContinuer().click())
  expect(continuer).toHaveBeenCalledWith('modeles')
})

it('exige une entreprise pour créer un horaire entreprise, sans bloquer le dock de modèles génériques', async () => {
  await monter({
    initialScope: 'modeles',
    entrepriseDisponible: false,
    modelesNecessitentEntreprise: true,
  })

  expect(node.textContent).toContain('Sélectionnez une entreprise dans la barre latérale avant de créer un modèle')
  expect(boutonContinuer().disabled).toBe(true)
})

it('empêche d’ouvrir une exception datée protégée par un congé ou un jour férié', async () => {
  await monter({
    initialScope: 'date',
    contexte: { employeeId: 'emp-1', employeeName: 'Ada Test', date: '2026-11-24', dateInterdite: true },
  })

  expect(node.textContent).toContain('protégée par un jour férié, un congé ou une absence')
  expect(boutonContinuer().disabled).toBe(true)
  await act(async () => option('collaborateur').click())
  expect(boutonContinuer().disabled).toBe(false)
  await act(async () => boutonContinuer().click())
  expect(continuer).toHaveBeenCalledWith('collaborateur')
})

it('ferme par Annuler ou Échap sans choisir de portée', async () => {
  await monter({ initialScope: 'regles' })
  const annuler = [...node.querySelectorAll('button')].find(button => button.textContent.trim() === 'Annuler')
  await act(async () => annuler.click())
  expect(fermer).toHaveBeenCalledOnce()
  expect(continuer).not.toHaveBeenCalled()

  fermer.mockClear()
  await act(async () => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(fermer).toHaveBeenCalledOnce()
})
