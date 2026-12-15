// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc, from, auth: { getSession: async () => ({ data: { session: null } }) } } }))
vi.mock('../../services/notificationRetardContext', () => ({ loadNotificationRetardContext: async () => ({ employees: [], employeeSchedulesMap: {}, defaultScheduleByEnterprise: {}, timezones: {} }) }))
import useNotifications from '../useNotifications'

let host, root
function Ecran({ entreprise = 'a' }) {
  const etat = useNotifications({ id: 'u', role: 'admin', enterprise_id: entreprise })
  return <div>{etat.notifications.map((n) => <p key={n.key}>{n.title}</p>)}<span>{etat.loading ? 'chargement' : 'terminé'}</span></div>
}
const signal = (titre) => ({ id: '1', type: 'assiduite_signal', titre, gravite: 'info', quand: '2026-03-01T00:00:00Z' })
const rendre = async (entreprise = 'a') => act(async () => root.render(<Ecran entreprise={entreprise} />))
const chaineVide = () => {
  const q = { then: (resolve) => Promise.resolve({ data: [], error: null }).then(resolve) }
  for (const methode of ['select', 'eq', 'in', 'is', 'gte', 'lte', 'lt', 'order', 'limit']) q[methode] = () => q
  return q
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  localStorage.clear(); sessionStorage.clear()
  rpc.mockReset(); from.mockReset().mockImplementation(chaineVide)
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers() })

describe('relève périodique de la cloche historique', () => {
  it('relit après une minute même si les paramètres sont inchangés et actualise les détails de même clé', async () => {
    let titre = 'Ancien titre'
    rpc.mockImplementation(async (nom) => ({ data: nom === 'encheck_alertes_lister' ? [signal(titre)] : null, error: null }))
    await rendre()
    expect(host.textContent).toContain('Ancien titre')
    titre = 'Nouveau titre'
    await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
    expect(rpc.mock.calls.filter(([nom]) => nom === 'encheck_alertes_lister')).toHaveLength(2)
    expect(host.textContent).toContain('Nouveau titre')
    expect(host.textContent).not.toContain('Ancien titre')
  })
  it('une ancienne requête lente ne bloque pas et ne remplace pas la nouvelle entreprise', async () => {
    let resoudreAncienne
    rpc.mockImplementation((nom, params) => {
      if (nom === 'encheck_alertes_lister' && params.p_enterprise === 'a') return new Promise((resolve) => { resoudreAncienne = resolve })
      return Promise.resolve({ data: nom === 'encheck_alertes_lister' ? [signal('Entreprise B')] : null, error: null })
    })
    await rendre('a')
    expect(resoudreAncienne).toBeTypeOf('function')
    await rendre('b')
    expect(host.textContent).toContain('Entreprise B')
    await act(async () => resoudreAncienne({ data: [signal('Entreprise A')], error: null }))
    expect(host.textContent).toContain('Entreprise B')
    expect(host.textContent).not.toContain('Entreprise A')
    expect(host.textContent).toContain('terminé')
  })
  it('ne multiplie pas les requêtes simultanées pendant une relève lente', async () => {
    let resoudre
    rpc.mockImplementation((nom) => nom === 'encheck_alertes_lister'
      ? new Promise((resolve) => { resoudre = resolve }) : Promise.resolve({ data: null, error: null }))
    await rendre()
    await act(async () => { await vi.advanceTimersByTimeAsync(120000) })
    expect(rpc.mock.calls.filter(([nom]) => nom === 'encheck_alertes_lister')).toHaveLength(1)
    await act(async () => resoudre({ data: [], error: null }))
    await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
    expect(rpc.mock.calls.filter(([nom]) => nom === 'encheck_alertes_lister')).toHaveLength(2)
  })
})
