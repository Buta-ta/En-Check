// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../lib/db', () => ({ db: () => ({ rpc }) }))
import { marquerNotificationLue, EVENEMENT_LECTURE_NOTIFICATION, CLE_LECTURE_NOTIFICATION } from '../notificationsEntrepriseService'

describe('signal de lecture individuelle', () => {
  beforeEach(() => { rpc.mockReset(); localStorage.clear() })
  it('ne prévient les autres écrans qu’après la confirmation de la base', async () => {
    const evenement = vi.fn()
    window.addEventListener(EVENEMENT_LECTURE_NOTIFICATION, evenement)
    rpc.mockResolvedValueOnce({ error: { message: 'refus' } }).mockResolvedValueOnce({ error: null })
    expect((await marquerNotificationLue({ notificationId: 'n' })).ok).toBe(false)
    expect(evenement).not.toHaveBeenCalled()
    expect(localStorage.getItem(CLE_LECTURE_NOTIFICATION)).toBeNull()
    expect((await marquerNotificationLue({ notificationId: 'n' })).ok).toBe(true)
    expect(evenement).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(CLE_LECTURE_NOTIFICATION)).toBeTruthy()
    expect(rpc).toHaveBeenCalledWith('encheck_marquer_notification_lue', { p_notification: 'n' })
    window.removeEventListener(EVENEMENT_LECTURE_NOTIFICATION, evenement)
  })
})

it('une réponse non structurée ne devient jamais une liste vide confirmée', async () => {
  const { notificationsNonLues } = await import('../notificationsEntrepriseService')
  rpc.mockResolvedValueOnce({ data: null, error: null })
  expect(await notificationsNonLues({ entrepriseId: 'a' })).toMatchObject({ ok: false })
  rpc.mockResolvedValueOnce({ data: [], error: null })
  expect(await notificationsNonLues({ entrepriseId: 'a' })).toMatchObject({ ok: true, notifications: [] })
})

it('une ligne sans identifiant ne devient pas une notification ignorée', async () => {
  const { notificationsNonLues } = await import('../notificationsEntrepriseService')
  for (const data of [[null], [{}], [{ id: '' }], [{ id: 42 }]]) {
    rpc.mockResolvedValueOnce({ data, error: null })
    expect(await notificationsNonLues({ entrepriseId: 'a' })).toMatchObject({ ok: false })
  }
})
