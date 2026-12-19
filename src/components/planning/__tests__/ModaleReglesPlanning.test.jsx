// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ModaleReglesPlanning from '../ModaleReglesPlanning'

let root, node, client, fermer
const entreprise = { id: 'ent-ennous', name: 'EN-NOUS' }
const reglesServeurFictives = {
  entreprise_id: 'ent-ennous',
  protection_active: true,
  delai_jours: 7,
  revision: 0,
  peut_modifier: true,
}
const bouton = texte => [...node.querySelectorAll('button')].find(b => b.textContent.trim() === texte)
const dialogue = () => node.querySelector('[role="dialog"][aria-labelledby="regles-planning-titre"]')

async function monter(ent = entreprise) {
  await act(async () => root.render(
    <ModaleReglesPlanning client={client} entreprise={ent} onClose={fermer} />,
  ))
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  fermer = vi.fn()
  client = { rpc: vi.fn(async () => ({ data: reglesServeurFictives, error: null })) }
})

afterEach(async () => {
  if (root) await act(async () => root.unmount())
  node?.remove()
  root = null
  node = null
  vi.restoreAllMocks()
})

it('sans entreprise affiche les règles indisponibles sans requête ni modification', async () => {
  await monter(null)
  const dialog = dialogue()
  expect(dialog).not.toBeNull()
  expect(dialog.textContent).toContain('Sélectionnez une entreprise dans la barre latérale')
  expect(dialog.textContent).toContain('Identifiant entreprise : Aucune entreprise sélectionnée')
  expect(dialog.textContent).toContain('Réglage indisponible : les protections serveur ne sont pas confirmées. Aucune modification n’est possible ici. Les restrictions actuelles restent en vigueur.')
  expect(dialog.textContent).toContain('Règles prévues, non confirmées actives.')
  expect(dialog.querySelector('select, input, textarea')).toBeNull()
  expect(bouton('Enregistrer')).toBeUndefined()
  expect(client.rpc).not.toHaveBeenCalled()
})

it('identifie EN-NOUS et garde les règles non actives même si un RPC fictif les dit actives', async () => {
  await monter()
  const dialog = dialogue()
  expect(dialog.textContent).toContain('Planning · Paramètres')
  expect(dialog.textContent).toContain('Règles de modification')
  expect(dialog.textContent).toContain('Identifiant entreprise : EN-NOUS')
  expect(dialog.querySelector('[role="alert"]').textContent).toBe('Réglage indisponible : les protections serveur ne sont pas confirmées. Aucune modification n’est possible ici. Les restrictions actuelles restent en vigueur.')
  expect(dialog.querySelector('[role="status"]')?.textContent).toContain('Règles prévues, non confirmées actives.')
  expect(dialog.textContent).toContain('Pour une date passée, un motif est obligatoire.')
  expect(dialog.textContent).toContain('Si un bulletin est établi pour la personne et la période, seul un administrateur autorisé peut corriger, après avertissement et confirmation.')
  expect(dialog.textContent).toContain('Aucun bulletin établi ne sera recalculé automatiquement.')
  expect(dialog.textContent).toContain('Un aperçu de paie reste provisoire et ne constitue pas un bulletin établi.')
  expect(dialog.querySelector('select, input, textarea')).toBeNull()
  expect(bouton('Enregistrer')).toBeUndefined()
  expect(client.rpc).not.toHaveBeenCalled()
})

it('ne laisse disponibles que les commandes de fermeture et ferme sur Échap', async () => {
  await monter()
  const commandes = [...dialogue().querySelectorAll('button')]
  expect(commandes).toHaveLength(2)
  expect(commandes.every(button => button.textContent.trim() === '' || button.textContent.trim() === 'Fermer')).toBe(true)

  await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(fermer).toHaveBeenCalledOnce()
})

it('garde le focus dans la fenêtre et le fait revenir à la fermeture', async () => {
  const avant = document.createElement('button')
  avant.textContent = 'Avant'
  document.body.append(avant)
  avant.focus()

  await monter()
  const [fermerEntete, fermerPied] = dialogue().querySelectorAll('button')
  expect(document.activeElement).toBe(fermerEntete)

  await act(async () => {
    fermerEntete.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
  })
  expect(document.activeElement).toBe(fermerPied)

  await act(async () => root.unmount())
  root = null
  expect(document.activeElement).toBe(avant)
  avant.remove()
})
