// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ModaleReglesPlanning from '../ModaleReglesPlanning'

let root, node, client, fermer, regles, erreurLecture, erreurEcriture, ecritureConcurrente
const entreprise = { id: 'ent-ennous', name: 'EN-NOUS' }
const bouton = texte => [...node.querySelectorAll('button')].find(b => b.textContent.includes(texte))
const dialogue = () => node.querySelector('[role="dialog"][aria-labelledby="regles-planning-titre"]')

async function viderAct() {
  await act(async () => { for (let i = 0; i < 16; i += 1) await Promise.resolve() })
}
async function monter(ent = entreprise, role = 'admin') {
  await act(async () => root.render(
    <ModaleReglesPlanning client={client} entreprise={ent} role={role} onClose={fermer} />,
  ))
  await viderAct()
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  fermer = vi.fn()
  regles = {
    entreprise_id: 'ent-ennous',
    protection_active: true,
    delai_jours: 7,
    revision: 0,
    peut_modifier: true,
  }
  erreurLecture = null
  erreurEcriture = null
  ecritureConcurrente = false
  client = { rpc: vi.fn(async (nom, params) => {
    if (nom === 'encheck_planning_regles_v1_lire') {
      return erreurLecture ? { data: null, error: erreurLecture } : { data: { ...regles }, error: null }
    }
    if (nom === 'encheck_planning_regles_v1_enregistrer') {
      if (ecritureConcurrente) {
        regles = { ...regles, delai_jours: 30, revision: 1 }
        return { data: null, error: { code: '40001' } }
      }
      if (erreurEcriture) return { data: null, error: erreurEcriture }
      regles = {
        ...regles,
        delai_jours: params.p_delai_jours,
        revision: params.p_revision + 1,
        peut_modifier: true,
      }
      return { data: { ...regles }, error: null }
    }
    throw new Error(`RPC inattendue ${nom}`)
  }) }
})

afterEach(async () => {
  if (root) await act(async () => root.unmount())
  node?.remove()
  root = null
  node = null
  vi.restoreAllMocks()
})

it('sans entreprise affiche un état neutre sans appeler le serveur ni proposer de changement', async () => {
  await monter(null)
  const dialog = dialogue()
  expect(dialog).not.toBeNull()
  expect(dialog.textContent).toContain('Sélectionnez une entreprise dans la barre latérale')
  expect(dialog.textContent).toContain('Entreprise : Aucune entreprise sélectionnée')
  expect(dialog.querySelectorAll('input[type="radio"]')).toHaveLength(0)
  expect(bouton('Enregistrer')).toBeUndefined()
  expect(client.rpc).not.toHaveBeenCalled()
})

it('refuse le rôle manager avant toute lecture des réglages', async () => {
  await monter(entreprise, 'manager')
  expect(dialogue().textContent).toContain('Accès réservé à un administrateur autorisé')
  expect(dialogue().querySelectorAll('input')).toHaveLength(0)
  expect(bouton('Enregistrer')).toBeUndefined()
  expect(client.rpc).not.toHaveBeenCalled()
})

it('lit la règle active et enregistre le nouveau délai avec la révision serveur', async () => {
  await monter()
  const dialog = dialogue()
  expect(dialog.textContent).toContain('Planning · Paramètres')
  expect(dialog.textContent).toContain('Règles de modification')
  expect(dialog.textContent).toContain('Entreprise : EN-NOUS')
  expect(dialog.textContent).toContain('Protections serveur confirmées.')
  expect(dialog.textContent).toContain('Délai actuellement actif : 7 jours.')
  expect(dialog.textContent).toContain('Un motif est obligatoire pour toute modification d’une date passée.')
  expect(dialog.querySelectorAll('input[type="radio"]')).toHaveLength(2)
  expect(dialog.querySelector('input[value="7"]').checked).toBe(true)
  expect(bouton('Enregistrer').disabled).toBe(true)
  expect(client.rpc).toHaveBeenNthCalledWith(1, 'encheck_planning_regles_v1_lire', { p_enterprise: 'ent-ennous' })

  await act(async () => dialog.querySelector('input[value="30"]').click())
  expect(bouton('Enregistrer').disabled).toBe(false)
  await act(async () => bouton('Enregistrer').click())
  await viderAct()

  expect(client.rpc).toHaveBeenNthCalledWith(2, 'encheck_planning_regles_v1_enregistrer', {
    p_enterprise: 'ent-ennous', p_delai_jours: 30, p_revision: 0,
  })
  expect(dialogue().textContent).toContain('Délai actuellement actif : 30 jours.')
  expect(dialogue().textContent).toContain('Révision serveur : 1.')
  expect(dialogue().textContent).toContain('Règle enregistrée : les modifications rétroactives sont limitées à 30 jours.')
})

it('reste en consultation seule quand le serveur refuse la modification', async () => {
  regles = { ...regles, peut_modifier: false }
  await monter()
  expect(dialogue().textContent).toContain('Délai actuellement actif : 7 jours.')
  expect(dialogue().textContent).toContain('Consultation seule')
  expect(dialogue().querySelectorAll('input[type="radio"]')).toHaveLength(0)
  expect(bouton('Enregistrer')).toBeUndefined()
  expect(client.rpc).toHaveBeenCalledTimes(1)
})

it('échoue en mode fermé si la lecture RPC ne confirme pas les protections', async () => {
  erreurLecture = { code: 'PGRST202' }
  await monter()
  expect(dialogue().querySelector('[role="alert"]').textContent).toContain('Réglage indisponible')
  expect(dialogue().querySelectorAll('input[type="radio"]')).toHaveLength(0)
  expect(bouton('Réessayer la lecture')).toBeTruthy()
  expect(bouton('Enregistrer')).toBeUndefined()
  expect(client.rpc).toHaveBeenCalledOnce()
})

it('recharge la valeur actuelle après un conflit de révision sans réessayer l’écriture', async () => {
  ecritureConcurrente = true
  await monter()
  const dialog = dialogue()
  await act(async () => dialog.querySelector('input[value="30"]').click())
  await act(async () => bouton('Enregistrer').click())
  await viderAct()

  expect(client.rpc.mock.calls.filter(([nom]) => nom === 'encheck_planning_regles_v1_enregistrer')).toHaveLength(1)
  expect(client.rpc.mock.calls.filter(([nom]) => nom === 'encheck_planning_regles_v1_lire')).toHaveLength(2)
  expect(dialogue().textContent).toContain('Les règles ont changé depuis leur lecture')
  expect(dialogue().textContent).toContain('Délai actuellement actif : 30 jours.')
  expect(dialogue().querySelector('input[value="30"]')?.checked).toBe(true)
})

it('ne laisse disponibles que les commandes de fermeture et ferme sur Échap', async () => {
  await monter()
  const commandes = [...dialogue().querySelectorAll('button')]
  expect(commandes.some(button => button.textContent.includes('Enregistrer'))).toBe(true)
  await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(fermer).toHaveBeenCalledOnce()
})

it('garde le focus dans la fenêtre et le fait revenir à la fermeture', async () => {
  const avant = document.createElement('button')
  avant.textContent = 'Avant'
  document.body.append(avant)
  avant.focus()

  await monter()
  const [fermerEntete] = dialogue().querySelectorAll('button')
  expect(document.activeElement).toBe(fermerEntete)

  await act(async () => {
    fermerEntete.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
  })
  expect(document.activeElement).toBe(dialogue().querySelector('.sk-semaine-pied button'))

  await act(async () => root.unmount())
  root = null
  expect(document.activeElement).toBe(avant)
  avant.remove()
})
