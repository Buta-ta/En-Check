// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const historyMock = vi.hoisted(() => ({ events: [] }))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: historyMock.events, error: null }),
  },
}))

import EmployeeChangeHistoryModal from '../../components/EmployeeChangeHistoryModal'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host
let root

beforeEach(() => {
  historyMock.events = [
    {
      id: 'e1',
      action: 'updated',
      actor_label: 'Emma BAYLE',
      occurred_at: '2026-12-29T20:16:52.000Z',
      changed_fields: { pin_hash: { before: '[masqué]', after: '[masqué]', sensitive: true } },
    },
    {
      id: 'e2',
      action: 'updated',
      actor_label: 'Chacha BIYOKILA',
      occurred_at: '2026-12-28T17:48:08.000Z',
      changed_fields: { department: { before: 'Caisse', after: 'Vente' } },
    },
  ]
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function ouvrirEtChercher(texte) {
  await act(async () => {
    root.render(<EmployeeChangeHistoryModal employeeId="employee-1" timezone="UTC" />)
  })
  await act(async () => {
    host.querySelector('button[aria-label^="Historique"]').click()
  })
  const champ = host.querySelector('.ech-recherche input')
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(champ, texte)
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('historique de fiche — recherche', () => {
  it('affiche la barre de recherche dans la modale', async () => {
    await ouvrirEtChercher('')
    expect(host.querySelector('.ech-recherche input')).not.toBeNull()
  })

  it('filtre les entrées par nom d’auteur', async () => {
    await ouvrirEtChercher('biyokila')
    const entrees = host.querySelectorAll('.ech-entree')
    expect(entrees.length).toBe(1)
    expect(entrees[0].textContent).toContain('Chacha BIYOKILA')
    expect(host.querySelector('.ech-recherche-compte').textContent).toBe('1 sur 2')
  })

  it('filtre par champ affiché, sans tenir compte des accents', async () => {
    await ouvrirEtChercher('service')
    expect(host.querySelectorAll('.ech-entree').length).toBe(1)
  })

  it('ne retrouve pas une valeur protégée (code PIN)', async () => {
    await ouvrirEtChercher('code mis')
    expect(host.querySelectorAll('.ech-entree').length).toBe(1)
    expect(host.querySelector('.ech-entree').textContent).toContain('Emma BAYLE')
  })

  it('annonce l’absence de résultat', async () => {
    await ouvrirEtChercher('zzzz')
    expect(host.querySelectorAll('.ech-entree').length).toBe(0)
    expect(host.textContent).toContain('Aucune entrée ne correspond à « zzzz »')
  })
})
