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

import EmployeeChangeHistory from '../../components/EmployeeChangeHistory'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host
let root

beforeEach(() => {
  historyMock.events = []
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('historique de fiche — données protégées', () => {
  it('explique le changement de code PIN sans exposer ni nommer son hash technique', async () => {
    historyMock.events = [{
      id: 'event-pin',
      action: 'updated',
      actor_label: 'Administrateur',
      occurred_at: '2026-11-27T10:00:00.000Z',
      changed_fields: {
        pin_hash: { before: '[masqué]', after: '[masqué]', sensitive: true },
      },
    }]

    await act(async () => {
      root.render(<EmployeeChangeHistory employeeId="employee-1" timezone="UTC" />)
    })

    expect(host.textContent).toContain('Code PIN')
    expect(host.textContent).toContain('Code mis à jour — sa valeur n’est jamais affichée ici')
    expect(host.textContent).not.toContain('pin hash')
    expect(host.textContent).not.toContain('Valeur protégée → Valeur protégée')
  })

  it('remplace la répétition de valeurs masquées par une explication simple', async () => {
    historyMock.events = [{
      id: 'event-id',
      action: 'updated',
      actor_label: 'Administrateur',
      occurred_at: '2026-11-27T10:00:00.000Z',
      changed_fields: {
        national_id_number: { before: '[masqué]', after: '[masqué]', sensitive: true },
      },
    }]

    await act(async () => {
      root.render(<EmployeeChangeHistory employeeId="employee-1" timezone="UTC" />)
    })

    expect(host.textContent).toContain('Pièce d’identité')
    expect(host.textContent).toContain('Donnée modifiée — valeur masquée pour protéger votre confidentialité')
    expect(host.textContent).not.toContain('Valeur protégée → Valeur protégée')
  })
})
