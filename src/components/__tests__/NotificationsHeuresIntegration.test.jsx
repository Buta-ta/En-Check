// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../lib/db', () => ({ db: () => ({ rpc }) }))

import EnTeteBento from '../EnTeteBento'
import useNotificationsEntreprise from '../../hooks/useNotificationsEntreprise'

function Bandeau() {
  const { notifications, disponible } = useNotificationsEntreprise('entreprise', 'admin')
  return <MemoryRouter><EnTeteBento titre="Heures supplémentaires" sous={{ modules: "Heures supplémentaires" }} notifications={notifications.length} notificationsDisponibles={disponible} /></MemoryRouter>
}

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  rpc.mockReset()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

async function afficher() {
  await act(async () => root.render(<Bandeau />))
}

describe('du service RPC au cadre des notifications', () => {
  it('une liste vide confirmée allume le vert et ne montre aucun message visible', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    await afficher()
    expect(rpc).toHaveBeenCalledWith('encheck_notifications_non_lues', { p_enterprise: 'entreprise' })
    expect(host.querySelector('.eb-cadre--aucune-notification')).not.toBeNull()
    expect(host.querySelector('.eb-notifications-indisponibles')).toBeNull()
    expect(host.querySelector('.eb-annonce-lecteur')?.textContent).toBe('Aucune notification à lire')
  })

  it('une notification non lue allume le rouge', async () => {
    rpc.mockResolvedValue({ data: [{ id: 'n1' }], error: null })
    await afficher()
    expect(host.querySelector('.eb-cadre--notifications')).not.toBeNull()
    expect(host.querySelector('.eb-cadre--aucune-notification')).toBeNull()
    expect(host.querySelector('.eb-notifications')?.textContent).toContain('1 notification à lire')
  })

  it.each([
    ['RPC absente', { data: null, error: { message: 'fonction introuvable' } }],
    ['réponse non structurée', { data: null, error: null }],
  ])('%s ne se fait pas passer pour une liste vide', async (_nom, reponse) => {
    rpc.mockResolvedValue(reponse)
    await afficher()
    expect(host.querySelector('.eb-cadre--aucune-notification')).toBeNull()
    expect(host.querySelector('.eb-cadre--notifications')).toBeNull()
    expect(host.querySelector('.eb-notifications-indisponibles')?.textContent).toBe('Notifications indisponibles')
  })
})
