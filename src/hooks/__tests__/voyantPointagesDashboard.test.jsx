// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc, from, auth: { getSession: async () => ({ data: { session: null } }) } } }))
vi.mock('../../services/notificationRetardContext', () => ({ loadNotificationRetardContext: async () => ({ employees: [], employeeSchedulesMap: {}, defaultScheduleByEnterprise: {}, timezones: {} }) }))
import useNotifications, { notificationPointageOuHeures } from '../useNotifications'
import EnTeteBento from '../../components/EnTeteBento'

const admin = { id: 'u', role: 'admin', enterprise_id: 'a' }
let host, root, donnees, erreurs
const garde = nom => ['admin_has_access_to_enterprise','encheck_admin_channel_allowed','encheck_mfa_access_allowed'].includes(nom) ? true : null
function Cloche() {
  const e = useNotifications(admin)
  return <button onClick={() => e.markAllAsRead()}>{e.notifications.filter(n => !n.read).map(n => n.title).join(',')}</button>
}
function Ecran() {
  const e = useNotifications(admin, { voyantSeulement: true })
  return <MemoryRouter><EnTeteBento titre="Heures supplémentaires" sous={{ modules: "Heures supplémentaires" }} notifications={e.pointagesNonLus} notificationsDisponibles={e.pointagesDisponibles} /></MemoryRouter>
}
function requete(table) {
  const q = { then: resolve => Promise.resolve({ data: donnees[table] || [], error: erreurs[table] ? { message: 'échec' } : null }).then(resolve) }
  for (const nom of ['select','eq','in','is','gte','lte','lt','order','limit']) q[nom] = () => q
  return q
}
const rendre = () => act(async () => root.render(<Ecran />))
const cadre = cls => host.querySelector(`.eb-cadre--${cls}`)
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers(); localStorage.clear(); sessionStorage.clear()
  donnees = {}; erreurs = {}; from.mockReset().mockImplementation(requete); rpc.mockReset()
  rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [] : garde(nom), error: null }))
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers() })
describe('voyant et cloche existante', () => {
  it('vert sans texte lorsque les sources de pointage sont consultées et vides', async () => {
    await rendre()
    expect(cadre('aucune-notification')).not.toBeNull()
    expect(host.querySelector('.eb-notifications-indisponibles')).toBeNull()
    expect(host.querySelector('.eb-annonce-lecteur')?.textContent).toBe('Aucune notification à lire')
    expect(rpc).toHaveBeenCalledWith('encheck_alertes_lister', { p_enterprise:'a', p_limite:50 })
    expect(rpc).not.toHaveBeenCalledWith('encheck_notifications_non_lues', expect.anything())
  })
  it('rouge pour une alerte de pointage, puis vert après lecture dans un autre onglet', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [{ id:'a1',type:'anomalie',gravite:'attention',titre:'Pointage' }] : garde(nom), error:null }))
    await rendre()
    expect(cadre('notifications')).not.toBeNull()
    const cle = 'alertes_grp_attention_a1'
    localStorage.setItem('notif_read_u', JSON.stringify({ [cle]: Date.now() }))
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key:'notif_read_u' })))
    expect(cadre('aucune-notification')).not.toBeNull()
  })
  it('une lecture dans la vraie cloche est reprise en arrivant sur la page', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [{ id:'a1',type:'anomalie',gravite:'info',titre:'Pointage' }] : garde(nom), error:null }))
    await act(async () => root.render(<Cloche />))
    expect(host.textContent).toContain('anomalie')
    await act(async () => host.querySelector('button').click())
    await rendre()
    expect(cadre('aucune-notification')).not.toBeNull()
  })
  it('une panne du service dalertes existant reste neutre', async () => {
    rpc.mockResolvedValue({ data:null, error:{ message:'service indisponible' } })
    await rendre()
    expect(cadre('aucune-notification')).toBeNull()
    expect(host.querySelector('.eb-notifications-indisponibles')).not.toBeNull()
  })
  it('le refus silencieux de la RPC dalertes ne peut pas devenir vert', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'admin_has_access_to_enterprise' ? false : nom === 'encheck_alertes_lister' ? [] : garde(nom), error:null }))
    await rendre()
    expect(cadre('aucune-notification')).toBeNull()
    expect(host.querySelector('.eb-notifications-indisponibles')).not.toBeNull()
  })
  it('un conflit de pointage non lu passe le cadre en rouge', async () => {
    donnees.attendance_conflicts = [{ id:'c1', created_at:'2026-01-01', employees:{} }]
    await rendre(); expect(cadre('notifications')).not.toBeNull()
  })
  it('une erreur dune source de pointage reste neutre, jamais verte', async () => {
    erreurs.attendances = true
    await rendre(); expect(cadre('aucune-notification')).toBeNull(); expect(cadre('notifications')).toBeNull()
    expect(host.querySelector('.eb-notifications-indisponibles')).not.toBeNull()
  })
  it('une réponse bloquée fait perdre le vert et une réponse tardive ne le restaure pas', async () => {
    let resoudre
    let appels = 0
    rpc.mockImplementation(nom => nom !== 'encheck_alertes_lister' ? Promise.resolve({ data:garde(nom), error:null }) : ++appels === 1 ? Promise.resolve({ data:[], error:null }) : new Promise(r => { resoudre = r }))
    await rendre(); expect(cadre('aucune-notification')).not.toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
    await act(async () => { await vi.advanceTimersByTimeAsync(15000) })
    expect(cadre('aucune-notification')).toBeNull()
    await act(async () => resoudre({ data:[], error:null }))
    expect(cadre('aucune-notification')).toBeNull()
  })
  it('ne rougit pas pour une alerte de congé groupée, mais réagit aux heures supplémentaires', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [{ id:'c1', type:'demande_conges', gravite:'attention' }] : garde(nom), error:null }))
    await rendre(); expect(cadre('aucune-notification')).not.toBeNull()
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [{ id:'h1', type:'heures_sup', gravite:'attention' }] : garde(nom), error:null }))
    await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
    expect(cadre('notifications')).not.toBeNull()
  })
  it('ne retient que les catégories de pointage et dheures', () => {
    expect(notificationPointageOuHeures({ category:'pointages' })).toBe(true)
    expect(notificationPointageOuHeures({ category:'assiduite' })).toBe(true)
    expect(notificationPointageOuHeures({ category:'heures_supplementaires' })).toBe(true)
    expect(notificationPointageOuHeures({ category:'rh',path:'/absences' })).toBe(false)
    expect(notificationPointageOuHeures({ category:'planning' })).toBe(false)
  })
})
