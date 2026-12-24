// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import useEmployeeRealtimeNotifications from '../useEmployeeRealtimeNotifications'

const notifications = vi.hoisted(() => ({ callbacks: {}, show: vi.fn(), requestPermission: vi.fn(), listenToTable: vi.fn((table, config, callback) => { notifications.callbacks[table] = callback; return () => {} }) }))
vi.mock('../../services/notificationService', () => ({ default: notifications }))
function Fixture() { useEmployeeRealtimeNotifications({ id: 'sal' }); return null }
afterEach(() => { vi.clearAllMocks(); notifications.callbacks = {} })

it('ne notifie pas une rectification établie non remise, mais notifie une remise', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(<MemoryRouter><Fixture /></MemoryRouter>))
  const signaler = notifications.callbacks.employee_payslips
  signaler({ eventType: 'INSERT', new: { is_rectification: true, status: 'established' } })
  expect(notifications.show).not.toHaveBeenCalled()
  signaler({ eventType: 'INSERT', new: { is_rectification: true, status: 'sent' } })
  expect(notifications.show).toHaveBeenCalledTimes(1)
  await act(async () => root.unmount())
})
