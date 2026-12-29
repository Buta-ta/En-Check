// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { ListeNotifications } from '../NotificationBell'

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

function Ou() {
  const loc = useLocation()
  return <div data-testid="ou">{loc.pathname}</div>
}

const notifications = [
  {
    key: 'conflits_grp_1_2',
    category: 'pointages',
    actionnable: true,
    title: '2 conflits absence/pointage à résoudre',
    subtitle: 'Chacha Test, Emma Test',
    count: 2,
    color: '#F97316',
    path: '/pointages',
    timestamp: '2026-10-23T08:30:00.000Z',
    elements: [
      { employe: 'Chacha Test', detail: 'Absence déclarée : congé', quand: '2026-10-23T08:30:00.000Z' },
      { employe: 'Emma Test', detail: 'Absence déclarée', quand: '2026-10-23T09:00:00.000Z' },
    ],
  },
]

it('un clic sur une annonce ouvre son explication sans quitter la page', async () => {
  await act(async () => root.render(
    <MemoryRouter initialEntries={['/tableau']}>
      <Routes>
        <Route path="*" element={<><Ou /><ListeNotifications variante="carte" notifications={notifications} actionCount={1} markAsRead={() => {}} /></>} />
      </Routes>
    </MemoryRouter>,
  ))
  await act(async () => host.querySelector('.cloche-item').click())
  const fenetre = document.querySelector('[role="dialog"]')
  expect(fenetre).not.toBeNull()
  expect(fenetre.textContent).toContain('Pourquoi c’est signalé')
  expect(fenetre.textContent).toContain('Chacha Test')
  expect(fenetre.textContent).toContain('Emma Test')
  expect(host.querySelector('[data-testid="ou"]').textContent).toBe('/tableau')
})
