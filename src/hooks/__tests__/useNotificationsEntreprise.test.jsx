// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { lire } = vi.hoisted(() => ({ lire: vi.fn() }))
vi.mock('../../services/notificationsEntrepriseService', () => ({
  notificationsNonLues: lire,
  EVENEMENT_LECTURE_NOTIFICATION: 'encheck:notification-lue',
  CLE_LECTURE_NOTIFICATION: 'encheck:notification-lue',
}))
import useNotificationsEntreprise from '../useNotificationsEntreprise'

let host, root
function Ecran({ entreprise = 'a', utilisateur = 'u' }) {
  const etat = useNotificationsEntreprise(entreprise, utilisateur)
  return <p>{etat.disponible === null ? 'chargement' : etat.disponible ? etat.notifications.map((n) => n.id).join(',') || 'aucune' : 'indisponible'}</p>
}
const rendre = async (props = {}) => act(async () => root.render(<Ecran {...props} />))
const resultat = (...ids) => ({ ok: true, notifications: ids.map((id) => ({ id })) })

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  lire.mockReset()
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers() })

describe('notifications individuelles de l’entreprise', () => {
  it('relit après une lecture sur la même page ou un autre onglet', async () => {
    lire.mockResolvedValueOnce(resultat('n1', 'n2')).mockResolvedValueOnce(resultat('n2')).mockResolvedValueOnce(resultat())
    await rendre()
    expect(host.textContent).toBe('n1,n2')
    await act(async () => window.dispatchEvent(new Event('encheck:notification-lue')))
    expect(host.textContent).toBe('n2')
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: 'encheck:notification-lue' })))
    expect(host.textContent).toBe('aucune')
  })
  it('ne mélange pas les entreprises et ignore une réponse ancienne', async () => {
    let terminer
    lire.mockImplementationOnce(() => new Promise((resolve) => { terminer = resolve })).mockResolvedValueOnce(resultat('b1'))
    await rendre({ entreprise: 'a' })
    await rendre({ entreprise: 'b' })
    expect(host.textContent).toBe('b1')
    await act(async () => terminer(resultat('a1')))
    expect(host.textContent).toBe('b1')
  })
  it('ne confond ni un échec réseau ni un autre utilisateur avec zéro notification', async () => {
    lire.mockResolvedValueOnce(resultat('n1')).mockRejectedValueOnce(new Error('réseau'))
    await rendre()
    await rendre({ utilisateur: 'autre' })
    expect(host.textContent).toBe('indisponible')
  })
  it('relit au retour et périodiquement pour les lectures externes', async () => {
    vi.useFakeTimers()
    lire.mockResolvedValueOnce(resultat('n1')).mockResolvedValue(resultat())
    await rendre()
    await act(async () => { vi.advanceTimersByTime(30000) })
    expect(host.textContent).toBe('aucune')
    expect(lire).toHaveBeenCalledTimes(2)
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(lire).toHaveBeenCalledTimes(3)
  })
  it('un serveur bloqué ne laisse pas le vert en place et une réponse tardive ne le rétablit pas', async () => {
    vi.useFakeTimers()
    let terminer
    lire.mockResolvedValueOnce(resultat()).mockImplementationOnce(() => new Promise((resolve) => { terminer = resolve }))
    await rendre()
    expect(host.textContent).toBe('aucune')
    await act(async () => { vi.advanceTimersByTime(30000) })
    await act(async () => { vi.advanceTimersByTime(10000) })
    expect(host.textContent).toBe('indisponible')
    await act(async () => terminer(resultat()))
    expect(host.textContent).toBe('indisponible')
  })
  it('ignore une réponse plus ancienne après une lecture confirmée', async () => {
    let terminer
    lire.mockImplementationOnce(() => new Promise((resolve) => { terminer = resolve })).mockResolvedValueOnce(resultat())
    await rendre()
    await act(async () => window.dispatchEvent(new Event('encheck:notification-lue')))
    await act(async () => terminer(resultat('ancienne')))
    expect(host.textContent).toBe('aucune')
  })
})
