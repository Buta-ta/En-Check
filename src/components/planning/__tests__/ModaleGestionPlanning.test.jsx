// @vitest-environment jsdom
import React, { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import ModaleGestionPlanning from '../ModaleGestionPlanning'

let root, node, fermer, continuer
const option = scope => node.querySelector(`[data-scope="${scope}"]`)
const boutonOuvrir = () => [...node.querySelectorAll('button')].find(button => button.textContent.trim() === 'Ouvrir')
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

it('ouvre le planning habituel du collaborateur déjà transmis par la ligne', async () => {
  await monter({
    initialScope: 'collaborateur',
    contexte: { employeeId: 'emp-1', employeeName: 'Ada Test', enterpriseId: 'ent-1' },
  })

  expect(node.querySelector('[role="dialog"]').textContent).toContain('Gérer le planning')
  expect(option('collaborateur').getAttribute('aria-checked')).toBe('true')
  expect(node.textContent).toContain('Collaborateur déjà sélectionné : Ada Test')
  expect(node.textContent).not.toContain('ouvrez cette fenêtre depuis la ligne')
  expect(boutonOuvrir().disabled).toBe(false)

  await act(async () => boutonOuvrir().click())
  expect(continuer).toHaveBeenCalledWith('collaborateur', { employeeId: 'emp-1' })
})

it('demande une date et transmet le parcours non récurrent pour le collaborateur déjà sélectionné', async () => {
  await monter({
    initialScope: 'date',
    contexte: { employeeId: 'emp-1', employeeName: 'Ada Test', enterpriseId: 'ent-1' },
  })

  expect(option('date').getAttribute('aria-checked')).toBe('true')
  expect(node.textContent).toContain('ne changera pas l’horaire habituel')
  const champDate = node.querySelector('#gestion-planning-date')
  expect(champDate.value).toBe('')
  expect(boutonOuvrir().disabled).toBe(true)
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(champDate, '2099-01-05')
    champDate.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(boutonOuvrir().disabled).toBe(false)
  await act(async () => boutonOuvrir().click())
  expect(continuer).toHaveBeenCalledWith('date', { employeeId: 'emp-1', date: '2099-01-05' })
})

it('respecte les portées limitées, notamment avant la création d’un collaborateur', async () => {
  await monter({ scopesDisponibles: ['collaborateur'] })
  expect(option('collaborateur')).not.toBeNull()
  expect(option('date')).toBeNull()
})

it('masque les règles de planification tant que le rôle ne les autorise pas', async () => {
  await monter()
  expect(option('regles')).toBeNull()

  await monter({ peutGererRegles: true })
  expect(option('regles')).not.toBeNull()
})

it('permet de choisir directement un collaborateur depuis le hub, sans demander de rouvrir la ligne', async () => {
  await monter({
    initialScope: 'collaborateur',
    employes: [{ id: 'emp-2', first_name: 'Noa', last_name: 'Test' }],
  })

  expect(node.textContent).toContain('Sélectionnez un collaborateur')
  expect(node.querySelector('#gestion-planning-employe').value).toBe('')
  expect(boutonOuvrir().disabled).toBe(true)
  await act(async () => {
    node.querySelector('#gestion-planning-employe').value = 'emp-2'
    node.querySelector('#gestion-planning-employe').dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(boutonOuvrir().disabled).toBe(false)
  await act(async () => boutonOuvrir().click())
  expect(continuer).toHaveBeenCalledWith('collaborateur', { employeeId: 'emp-2' })
})

it('ne sélectionne aucune destination par défaut et exige une entreprise pour ses réglages', async () => {
  await monter({ entrepriseDisponible: false })

  expect(node.textContent).toContain('Choisissez une destination')
  expect(boutonOuvrir().disabled).toBe(true)
  await act(async () => option('semaine-entreprise').click())
  expect(node.textContent).toContain('Sélectionnez une entreprise dans la barre latérale')
  expect(boutonOuvrir().disabled).toBe(true)
  await act(async () => option('modeles').click())
  expect(boutonOuvrir().disabled).toBe(false)
  await act(async () => boutonOuvrir().click())
  expect(continuer).toHaveBeenCalledWith('modeles', {})
})

it('route semaine type, planning général, règles autorisées et création des modèles vers leur portée exacte', async () => {
  await monter({ entrepriseDisponible: true, peutGererRegles: true })
  for (const scope of ['semaine-entreprise', 'entreprise', 'regles', 'horaire-entreprise', 'modele-personnalise']) {
    await act(async () => option(scope).click())
    await act(async () => boutonOuvrir().click())
    expect(continuer).toHaveBeenLastCalledWith(scope, {})
  }
})

it('n’affiche la semaine versionnée que lorsqu’elle est disponible', async () => {
  await monter({ semaineVersionneeDisponible: false })
  expect(option('semaine-versionnee')).toBeNull()
  await monter({ semaineVersionneeDisponible: true, entrepriseDisponible: true })
  expect(option('semaine-versionnee')).not.toBeNull()
  await act(async () => option('semaine-versionnee').click())
  expect(boutonOuvrir().disabled).toBe(false)
})

it('ferme par Annuler ou Échap sans ouvrir une destination', async () => {
  await monter()
  const annuler = [...node.querySelectorAll('button')].find(button => button.textContent.trim() === 'Annuler')
  await act(async () => annuler.click())
  expect(fermer).toHaveBeenCalledOnce()
  expect(continuer).not.toHaveBeenCalled()

  fermer.mockClear()
  await act(async () => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(fermer).toHaveBeenCalledOnce()
})
