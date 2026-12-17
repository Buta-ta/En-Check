// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc, from, auth: { getSession: async () => ({ data: { session: null } }) } } }))
vi.mock('../../services/notificationRetardContext', () => ({ loadNotificationRetardContext: async () => ({ employees: [], employeeSchedulesMap: {}, defaultScheduleByEnterprise: {}, timezones: {} }) }))
import useVoyantCloche from '../useVoyantCloche'

let host, root, donnees, erreurs
const admin = { id: 'u', role: 'admin', enterprise_id: 'a' }
function Vue({ domaine = 'absences', entreprise = 'a', autorise = true }) {
  const voyant = useVoyantCloche(admin, entreprise, domaine, autorise)
  return <output data-message={voyant.message || ''}>{voyant.etat}/{voyant.clignote ? 'anime' : 'fixe'}</output>
}
function requete(table) {
  const q = { then: resolve => Promise.resolve({ data: donnees[table] || [], error: erreurs[table] ? { message: 'échec' } : null }).then(resolve) }
  for (const nom of ['select','eq','in','is','gte','lte','lt','order','limit']) q[nom] = () => q
  return q
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers(); localStorage.clear(); sessionStorage.clear()
  donnees = {}; erreurs = {}; from.mockReset().mockImplementation(requete); rpc.mockReset()
  rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [] : nom === 'encheck_custom_role_id' ? null : true, error: null }))
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers() })
const rendre = props => act(async () => root.render(<Vue {...props} />))
describe('voyants de la cloche', () => {
  it.each(['absences', 'planning', 'pointages', 'retards'])('%s vert seulement quand les sources sont disponibles', async domaine => {
    await rendre({ domaine }); expect(host.textContent).toBe('vert/anime')
  })
  it('congé non lu rouge puis vert après lecture inter-onglets', async () => {
    donnees.absences = [{ id: '1', created_at: '2026-12-08', employees: {} }]
    await rendre({ domaine: 'absences' }); expect(host.textContent).toBe('rouge/anime')
    expect(host.querySelector('output').dataset.message).toBe('Une demande d’absence attend votre réponse.')
    const jour = new Date().toISOString().split('T')[0]
    localStorage.setItem('notif_read_u', JSON.stringify({ [`conges_pending_${jour}_1`]: Date.now() }))
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: 'notif_read_u' })))
    expect(host.textContent).toBe('vert/anime')
    expect(host.querySelector('output').dataset.message).toBe('')
  })
  it('demande planning non lue rouge sans allumer Absences', async () => {
    donnees.schedule_change_requests = [{ id: 'p1', employee_id: null, created_at: '2026-12-08' }]
    await rendre({ domaine: 'planning' }); expect(host.textContent).toBe('rouge/anime')
    expect(host.querySelector('output').dataset.message).toBe('Une demande de modification est à consulter.')
    await rendre({ domaine: 'absences' }); expect(host.textContent).toBe('vert/anime')
  })
  it.each([['absences', 'absences'], ['planning', 'schedule_change_requests']])('%s neutre sur erreur de sa source', async (domaine, table) => {
    erreurs[table] = true; await rendre({ domaine }); expect(host.textContent).toBe('neutre/anime')
  })
  it('neutre si entreprise absente ou accès refusé', async () => {
    await rendre({ entreprise: 'all' }); expect(host.textContent).toBe('neutre/anime')
    await rendre({ entreprise: 'a', autorise: false }); expect(host.textContent).toBe('neutre/anime')
  })
  it('Retards reste neutre face à une anomalie serveur non classifiable', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [{ id: '1', type: null, gravite: 'attention' }] : nom === 'encheck_custom_role_id' ? null : true, error: null }))
    await rendre({ domaine: 'retards' }); expect(host.textContent).toBe('neutre/anime')
  })
  it('une ligne agrégée contenant un retard non lu allume Retards et sa lecture l’éteint', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [{ id: 'r1', type: 'retard', gravite: 'attention' }, { id: 'h1', type: 'hors_zone', gravite: 'attention' }] : nom === 'encheck_custom_role_id' ? null : true, error: null }))
    await rendre({ domaine: 'retards' }); expect(host.textContent).toBe('rouge/anime')
    expect(host.querySelector('output').dataset.message).toBe('Un nouveau retard a été signalé.')
    localStorage.setItem('notif_read_u', JSON.stringify({ alertes_grp_attention_h1_r1: Date.now() }))
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: 'notif_read_u' })))
    expect(host.textContent).toBe('vert/anime')
  })
  it('un groupe typé sans retard ne met pas Retards en rouge', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [{ id: 'h1', type: 'hors_zone', gravite: 'attention' }] : nom === 'encheck_custom_role_id' ? null : true, error: null }))
    await rendre({ domaine: 'retards' }); expect(host.textContent).toBe('vert/anime')
  })
  it('un groupe de congés ne colore pas Pointages et colore Absences', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [{ id: 'c1', type: 'demande_conges', gravite: 'attention' }] : nom === 'encheck_custom_role_id' ? null : true, error: null }))
    await rendre({ domaine: 'pointages' }); expect(host.textContent).toBe('vert/anime')
    await rendre({ domaine: 'absences' }); expect(host.textContent).toBe('rouge/anime')
  })
  it('un type inconnu sans autre alerte connue empêche un faux vert', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [{ id: 'i1', type: 'type_inconnu', gravite: 'attention' }] : nom === 'encheck_custom_role_id' ? null : true, error: null }))
    await rendre({ domaine: 'pointages' }); expect(host.textContent).toBe('neutre/anime')
    await rendre({ domaine: 'absences' }); expect(host.textContent).toBe('neutre/anime')
    await rendre({ domaine: 'retards' }); expect(host.textContent).toBe('neutre/anime')
  })
  it('un refus silencieux de droits ne devient jamais vert', async () => {
    rpc.mockImplementation(async nom => ({ data: nom === 'encheck_alertes_lister' ? [] : nom === 'encheck_custom_role_id' ? null : nom !== 'admin_has_access_to_enterprise', error: null }))
    await rendre({ domaine: 'absences' }); expect(host.textContent).toBe('neutre/anime')
  })
  it('une source qui ne répond pas expire en état neutre', async () => {
    const normale = requete
    from.mockImplementation(table => {
      if (table !== 'schedule_change_requests') return normale(table)
      const q = { then: () => {} }
      for (const nom of ['select','eq','in','is','gte','lte','lt','order','limit']) q[nom] = () => q
      return q
    })
    await rendre({ domaine: 'planning' })
    expect(host.textContent).toBe('neutre/anime')
    await act(async () => vi.advanceTimersByTime(15001))
    expect(host.textContent).toBe('neutre/anime')
  })
  it('respecte le réglage personnel', async () => {
    localStorage.setItem('voyants_clignotement_u', 'false')
    await rendre({ domaine: 'planning' }); expect(host.textContent).toBe('vert/fixe')
  })
})
