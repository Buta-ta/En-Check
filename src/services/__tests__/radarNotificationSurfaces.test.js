import { describe, expect, it, vi } from 'vitest'
import { emettreToastsRadar } from '../radarToastService'
import { transformerAlertesRadarPourDashboard } from '../../lib/notificationsRadarDashboard'

function memoryStorage() {
  const map = new Map()
  return { getItem: (key) => map.get(key) || null, setItem: (key, value) => map.set(key, value) }
}

const notice = (id, priority = 'high', read = false) => ({ key: `radar_${id}`, radarSignalId: id, priority, read, timestamp: '2026-11-08T12:00:00.000Z', title: `Signal ${id}`, subtitle: 'À examiner', path: '/pointages' })

describe('surfaces des alertes Radar', () => {
  it('n’émet qu’un toast récent, non lu et important une fois par administrateur', () => {
    const toastFn = vi.fn(); const storage = memoryStorage(); const now = Date.parse('2026-11-08T12:01:00.000Z')
    const items = [notice('fresh'), notice('read', 'high', true), notice('info', 'low'), { ...notice('old'), timestamp: '2026-11-08T11:50:00.000Z' }]
    expect(emettreToastsRadar(items, { adminId: 'admin-1', now, toastFn, storage })).toHaveLength(1)
    expect(toastFn).toHaveBeenCalledWith('Signal fresh', expect.objectContaining({ id: 'radar-toast-fresh' }))
    expect(emettreToastsRadar(items, { adminId: 'admin-1', now: now + 1000, toastFn, storage })).toHaveLength(0)
    expect(toastFn).toHaveBeenCalledTimes(1)
  })

  it('mappe les signaux à la carte du dashboard et marque le signal lu avant navigation', () => {
    const navigate = vi.fn(); const markAsRead = vi.fn()
    const items = transformerAlertesRadarPourDashboard([notice('one'), { key: 'legacy', title: 'Legacy' }], { navigate, markAsRead })
    expect(items).toHaveLength(1)
    expect(items[0].title).toBe('Signal one')
    items[0].onAction()
    expect(markAsRead).toHaveBeenCalledWith('radar_one')
    expect(navigate).toHaveBeenCalledWith('/pointages')
  })
})
