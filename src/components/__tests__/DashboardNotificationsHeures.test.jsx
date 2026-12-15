// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc, marquerAnciennes, toutLireAnciennes, notificationsAnciennes } = vi.hoisted(() => ({
  rpc: vi.fn(), marquerAnciennes: vi.fn(), toutLireAnciennes: vi.fn(), notificationsAnciennes: [],
}))
vi.mock('../../lib/db', () => ({ db: () => ({ rpc }) }))
vi.mock('../../hooks/useNotifications', () => ({
  default: () => ({
    notifications: notificationsAnciennes, unreadCount: 0, actionCount: 0,
    hasHighPriority: false, markAsRead: marquerAnciennes, markAllAsRead: toutLireAnciennes,
  }),
}))

import NotificationBell from '../NotificationBell'
import EnTeteBento from '../EnTeteBento'
import useNotificationsDashboard from '../../hooks/useNotificationsDashboard'
import useNotificationsEntreprise from '../../hooks/useNotificationsEntreprise'

const admin = { id: 'admin-1', role: 'admin', enterprise_id: 'ent-1' }
const alerte = { id: 'alerte-1', type: 'heures_complementaires_en_attente', titre: 'Heures à valoriser', corps: 'Des heures attendent une vérification.', gravite: 'attention', creee_le: '2026-01-01T12:00:00Z' }
let host, root, lignes, refus, panne

function Ecran({ compte = admin, heuresActives = true }) {
  const cloche = useNotificationsDashboard(compte, { heuresActives })
  const entId = compte.selectedEnterprise?.id || (compte.role === 'super_admin' ? null : compte.enterprise_id)
  const heures = useNotificationsEntreprise(heuresActives ? entId : null, heuresActives ? compte.id : null)
  return <MemoryRouter>
    <NotificationBell {...cloche} />
    <EnTeteBento titre="Heures supplémentaires" sous={{ modules: 'Heures supplémentaires' }}
      notifications={heures.notifications.length} notificationsDisponibles={heures.disponible} />
  </MemoryRouter>
}
const rendre = async (compte = admin) => act(async () => root.render(<Ecran compte={compte} />))
const cliquer = async (element) => {
  expect(element).not.toBeNull()
  await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true })))
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  rpc.mockReset(); marquerAnciennes.mockReset(); toutLireAnciennes.mockReset()
  lignes = { 'ent-1': [alerte], 'ent-2': [] }
  refus = false; panne = false
  rpc.mockImplementation(async (fonction, params) => {
    if (fonction === 'encheck_notifications_non_lues') {
      return panne ? { data: null, error: { message: 'indisponible' } } : { data: [...(lignes[params.p_enterprise] || [])], error: null }
    }
    if (fonction === 'encheck_marquer_notification_lue') {
      if (refus) return { data: null, error: { message: 'refus' } }
      Object.keys(lignes).forEach((ent) => { lignes[ent] = lignes[ent].filter((n) => n.id !== params.p_notification) })
      return { data: null, error: null }
    }
    throw new Error(`RPC inattendue : ${fonction}`)
  })
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

describe('la cloche du tableau de bord et la page des heures partagent les lectures', () => {
  it('montre la même notification et la retire des deux écrans après confirmation du serveur', async () => {
    await rendre()
    expect(host.querySelector('.eb-cadre--notifications')).not.toBeNull()
    await cliquer(host.querySelector('.cloche-bouton'))
    expect(host.textContent).toContain('Heures à valoriser')
    expect(host.textContent).toContain('Heures supplémentaires')
    await cliquer(host.querySelector('.cloche-tout-lu'))
    expect(rpc).toHaveBeenCalledWith('encheck_marquer_notification_lue', { p_notification: 'alerte-1' })
    expect(toutLireAnciennes).toHaveBeenCalledOnce()
    expect(host.querySelector('.eb-cadre--aucune-notification')).not.toBeNull()
    expect(host.textContent).not.toContain('Heures à valoriser')
  })

  it('un clic sur la notification de la cloche confirme la lecture auprès du serveur', async () => {
    await rendre()
    await cliquer(host.querySelector('.cloche-bouton'))
    await cliquer(host.querySelector('.cloche-item'))
    expect(rpc).toHaveBeenCalledWith('encheck_marquer_notification_lue', { p_notification: 'alerte-1' })
    expect(marquerAnciennes).not.toHaveBeenCalled()
    expect(host.querySelector('.eb-cadre--aucune-notification')).not.toBeNull()
  })

  it('une lecture effectuée dans un autre onglet rafraîchit la cloche et le cadre', async () => {
    await rendre()
    await cliquer(host.querySelector('.cloche-bouton'))
    expect(host.textContent).toContain('Heures à valoriser')
    lignes['ent-1'] = []
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: 'encheck:notification-lue' })))
    expect(host.textContent).not.toContain('Heures à valoriser')
    expect(host.querySelector('.eb-cadre--aucune-notification')).not.toBeNull()
  })

  it('ne fait pas disparaître une notification si son marquage échoue', async () => {
    refus = true
    await rendre()
    await cliquer(host.querySelector('.cloche-bouton'))
    await cliquer(host.querySelector('.cloche-tout-lu'))
    expect(host.querySelector('.eb-cadre--notifications')).not.toBeNull()
    expect(host.textContent).toContain('Heures à valoriser')
    expect(host.textContent).toContain('Impossible de marquer certaines notifications')
  })

  it('ne montre pas les notifications de la précédente entreprise après changement', async () => {
    await rendre()
    await cliquer(host.querySelector('.cloche-bouton'))
    expect(host.textContent).toContain('Heures à valoriser')
    await rendre({ ...admin, selectedEnterprise: { id: 'ent-2' } })
    expect(host.textContent).not.toContain('Heures à valoriser')
    expect(host.querySelector('.eb-cadre--aucune-notification')).not.toBeNull()
  })

  it('signale une lecture impossible sans prétendre que tout est en ordre', async () => {
    panne = true
    await rendre()
    await cliquer(host.querySelector('.cloche-bouton'))
    expect(host.textContent).toContain('Notifications des heures indisponibles.')
    expect(host.textContent).not.toContain('Tout est en ordre.')
    expect(host.querySelector('.eb-cadre--aucune-notification')).toBeNull()
  })

  it('ne demande pas les notifications des heures lorsque le module est désactivé', async () => {
    await act(async () => root.render(<Ecran heuresActives={false} />))
    await cliquer(host.querySelector('.cloche-bouton'))
    expect(rpc).not.toHaveBeenCalled()
    expect(host.textContent).not.toContain('Notifications des heures indisponibles')
  })

  it('sans entreprise sélectionnée, ne prétend pas avoir contrôlé toutes les entreprises', async () => {
    await rendre({ id: 'super', role: 'super_admin' })
    await cliquer(host.querySelector('.cloche-bouton'))
    expect(host.textContent).toContain('Sélectionnez une entreprise pour vérifier')
    expect(rpc).not.toHaveBeenCalled()
  })
})
