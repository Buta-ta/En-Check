// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// 🖥️ LE TEST DE RENDU QUI MANQUAIT
//
// Le bug du 7 décembre : `propositions` était une fonction, affichée
// telle quelle par React. La liste des appareils ne s'est JAMAIS
// affichée — et aucun de mes tests ne l'a vu, parce qu'ils lisaient le
// SQL et les fichiers, jamais l'écran.
//
// C'est exactement le reproche qu'on peut me faire : j'ai vérifié le
// serveur, pas ce que le fondateur voit. Ce fichier comble ça.
// ═══════════════════════════════════════════════════════════

import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import AdminBornes from '../../components/AdminBornes'

const mock = vi.hoisted(() => ({ rpc: vi.fn(), mfa: vi.fn() }))
vi.mock('../adminAccounts', () => ({ accountRpc: mock.rpc }))
vi.mock('../../hooks/useAdminMfaCheckpoint', () => ({
  default: () => ({ ensureMfa: mock.mfa, challenge: null }),
}))

const BORNE = {
  id: 'borne-1',
  device_id: 'Borne 1',
  enterprise_id: 'ent',
  expire_le: '2027-01-06T00:00:00Z',
  revoque_le: null,
  device_alias: null,
}

const CANDIDATS = {
  ok: true,
  appareils: [
    {
      device_id: 'f9486271-4fcf-445f-a695-a4edb5dfb38f',
      pointages_30j: 1,
      dernier_pointage: '2026-12-07T21:46:36Z',
      meme_reseau: true,
      deja_lie_a: null,
    },
    {
      device_id: '2de0c986-3e9b-4ecc-a0f8-2417c5612cf3',
      pointages_30j: 2,
      dernier_pointage: '2026-12-07T10:44:14Z',
      meme_reseau: false,
      deja_lie_a: null,
    },
  ],
}

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.resetAllMocks()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  mock.mfa.mockResolvedValue()
  mock.rpc.mockImplementation(async (name) => {
    if (name === 'encheck_bornes_lister') return { ok: true, bornes: [BORNE] }
    if (name === 'encheck_borne_appareils_candidats') return CANDIDATS
    return { ok: true }
  })
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

async function monterEtOuvrir() {
  await act(async () =>
    root.render(<AdminBornes enterprises={[{ id: 'ent', name: 'EN-NOUS' }]} />),
  )
  //  Charger la liste (le registre exige un geste explicite)
  const charger = [...host.querySelectorAll('button')].find((b) =>
    b.textContent.includes('Charger les bornes'),
  )
  await act(async () => {
    charger.click()
    await Promise.resolve()
  })
  //  Ouvrir le geste de rattachement
  const rattacher = [...host.querySelectorAll('button')].find((b) =>
    b.textContent.includes('Rattacher l’appareil'),
  )
  await act(async () => {
    rattacher.click()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const texte = () => host.textContent

it('la liste des appareils S’AFFICHE vraiment', async () => {
  await monterEtOuvrir()

  const items = host.querySelectorAll('.aa-modal-appareil')
  //  ⚠️ LE CŒUR DU TEST. Avant la correction, cette liste était vide :
  //  React recevait une fonction au lieu d'un élément.
  expect(items).toHaveLength(2)
  expect(texte()).toContain('f9486271-4fcf-445f-a695-a4edb5dfb38f')
  expect(texte()).toContain('2de0c986-3e9b-4ecc-a0f8-2417c5612cf3')
})

it('aucune fonction n’est rendue comme du texte', async () => {
  await monterEtOuvrir()
  //  Un composant mal appelé laisse parfois fuiter sa source dans le DOM.
  expect(texte()).not.toContain('choisir')
  expect(texte()).not.toContain('=>')
  expect(texte()).not.toContain('function')
})

it('cliquer une proposition remplit le champ', async () => {
  await monterEtOuvrir()

  const premier = host.querySelectorAll('.aa-modal-appareil')[0]
  await act(async () => {
    premier.click()
    await Promise.resolve()
  })

  const champ = host.querySelector('.aa-modal-champ input')
  expect(champ.value).toBe('f9486271-4fcf-445f-a695-a4edb5dfb38f')
})

it('le même réseau est annoncé comme un indice, pas une preuve', async () => {
  await monterEtOuvrir()
  expect(texte()).toContain('même réseau que la borne')
  expect(texte()).toContain('pas une preuve')
  //  Et la mise en garde générale est là.
  expect(texte()).toContain('Aucun appareil ne peut être prouvé')
})

it('saisir « Borne 1 » est refusé AVANT l’envoi', async () => {
  await monterEtOuvrir()

  const champ = host.querySelector('.aa-modal-champ input')
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    ).set
    setter.call(champ, 'Borne 1')
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  })

  expect(texte()).toContain('C’est le nom de la borne')
  //  Et le bouton d'action est bloqué.
  //  ⚠️ Le bouton du REGISTRE porte le même libellé, derrière la modale.
  //  On cible le pied de la modale, sinon on teste le mauvais bouton —
  //  ce que mon premier essai a fait.
  const confirmer = host.querySelector('.aa-modal-pied button:last-child')
  expect(confirmer.disabled).toBe(true)
})

it('le champ n’est pas obligatoire : la liste suffit', async () => {
  await monterEtOuvrir()
  const champ = host.querySelector('.aa-modal-champ input')
  expect(champ.hasAttribute('required')).toBe(false)

  //  On choisit dans la liste, on met un motif, et le bouton s'active —
  //  sans jamais rien taper dans le champ.
  const premier = host.querySelectorAll('.aa-modal-appareil')[0]
  await act(async () => {
    premier.click()
    await Promise.resolve()
  })
  //  ⚠️ `.aa-modal textarea` ET PAS `textarea` : la page porte AUSSI le
  //  textarea du formulaire de création. `querySelector('textarea')`
  //  attrapait le mauvais — mon test passait à côté du composant.
  const motif = host.querySelector('.aa-modal textarea')
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    ).set
    setter.call(motif, 'tablette du comptoir')
    motif.dispatchEvent(new Event('input', { bubbles: true }))
  })

  const confirmer = host.querySelector('.aa-modal-pied button:last-child')
  expect(confirmer.disabled).toBe(false)
})
