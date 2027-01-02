// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))

vi.mock('../../lib/supabase', () => ({
  supabase: { rpc, from, auth: { getSession: async () => ({ data: { session: null } }) } },
}))
vi.mock('../../services/notificationRetardContext', () => ({
  loadNotificationRetardContext: vi.fn().mockResolvedValue({ employees: [], employeeSchedulesMap: {}, defaultScheduleByEnterprise: {}, timezones: {} }),
}))
vi.mock('../../services/holidayService', () => ({
  default: { getHolidaysForRange: vi.fn().mockResolvedValue([]), buildHolidaySet: () => new Set() },
}))

import useNotifications from '../useNotifications'

const enterpriseId = 'entreprise-test'
const admin = { id: 'admin-test', role: 'admin', enterprise_id: enterpriseId }
const ALERTE = {
  id: 'alerte-1', type: 'retard', gravite: 'attention', titre: 'Arrivée tardive', detail: '21 min de retard',
  employe: 'Chacha BIYOKILA', employee_id: 'employe-1', quand: '2027-01-01T10:51:00Z', lu: false,
}

let host
let root
let etatCourant
function Ecran() {
  etatCourant = useNotifications(admin)
  return null
}

function query(data) {
  const result = { data, error: null }
  const builder = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
  for (const m of ['select', 'eq', 'in', 'is', 'gte', 'lte', 'lt', 'order', 'limit', 'range']) builder[m] = () => builder
  return builder
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  sessionStorage.clear()
  rpc.mockReset().mockImplementation(async (nom) => {
    if (nom === 'encheck_alertes_lister') return { data: [ALERTE], error: null }
    return { data: null, error: null }
  })
  from.mockReset().mockImplementation((table) => query(
    table === 'employees' ? [{ id: 'employe-1', photo_url: 'https://cdn.example/chacha.jpg' }] : [],
  ))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

describe('photo de profil dans les alertes de pointage', () => {
  it('transmet la photo du salarié à la fenêtre explicative et à la ligne de cloche', async () => {
    await act(async () => root.render(<Ecran />))
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })

    expect(from).toHaveBeenCalledWith('employees')
    const groupe = etatCourant.notifications.find((n) => String(n.key).startsWith('alertes_grp_'))
    expect(groupe).toBeTruthy()
    expect(groupe.elements[0].employe).toBe('Chacha BIYOKILA')
    expect(groupe.elements[0].photoUrl).toBe('https://cdn.example/chacha.jpg')
  })

  it('garde le repli en initiales quand le salarié n’a pas de photo', async () => {
    from.mockReset().mockImplementation((table) => query(
      table === 'employees' ? [{ id: 'employe-1', photo_url: null }] : [],
    ))
    await act(async () => root.render(<Ecran />))
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })

    const groupe = etatCourant.notifications.find((n) => String(n.key).startsWith('alertes_grp_'))
    expect(groupe.elements[0].photoUrl).toBe('')
  })
})
