// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: m.rpc } }))
vi.mock('../PaieDrawer', () => ({ default: ({ children, className, title }) => <div role="dialog" aria-label={title} className={className}>{children}</div> }))
import ModificationPonctuelleFiche from '../ModificationPonctuelleFiche'
const element = { id: 'b1', enterprise_id: 'e1', employee_id: 's1', nature: 'Prime', name: 'Transport', amount: 1000, period_start: '2026-10-01', period_end: '2026-10-31', cnss_rubrique: 'autres' }
let host, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; m.rpc.mockReset(); host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
const bouton = t => [...host.querySelectorAll('button')].find(x => x.textContent.includes(t))
it('modifie par RPC avec photographie initiale, sans changer période ni classification', async () => {
  const saved = vi.fn(), close = vi.fn()
  m.rpc.mockResolvedValue({ data: { enregistre: true, id: 'b1', action: 'modifier' }, error: null })
  await act(async () => root.render(<ModificationPonctuelleFiche element={element} action="modifier" enterpriseId="e1" employeeId="s1" onSaved={saved} onClose={close} />))
  expect(host.querySelector('[role=dialog]').classList.contains('fiche-paie-drawer')).toBe(true)
  await act(async () => bouton('Enregistrer la modification').click())
  expect(m.rpc).toHaveBeenCalledWith('encheck_paie_element_ponctuel_modifier', expect.objectContaining({ p_entreprise: 'e1', p_employee: 's1', p_action: 'modifier', p_nature: 'prime', p_observe: expect.objectContaining({ id: 'b1', period_start: '2026-10-01', cnss_rubrique: 'autres' }) }))
  expect(m.rpc.mock.calls[0][1].p_observe).not.toHaveProperty('nature')
  expect(saved).toHaveBeenCalledOnce(); expect(close).toHaveBeenCalledOnce()
})
it('demande confirmation de suppression et conserve la fenêtre si le serveur refuse', async () => {
  m.rpc.mockResolvedValue({ data: null, error: { code: '55000', message: 'Un bulletin couvre cette période.' } })
  await act(async () => root.render(<ModificationPonctuelleFiche element={{ ...element, nature: 'Retenue' }} action="supprimer" enterpriseId="e1" employeeId="s1" onClose={() => {}} />))
  expect(m.rpc).not.toHaveBeenCalled()
  await act(async () => bouton('Confirmer la suppression').click())
  expect(host.textContent).toContain('Un bulletin couvre cette période')
  expect(m.rpc.mock.calls[0][1].p_nature).toBe('retenue')
})
it('une réponse perdue exige de relire avant de recommencer', async () => {
  m.rpc.mockRejectedValue(new Error('connexion perdue'))
  await act(async () => root.render(<ModificationPonctuelleFiche element={element} action="supprimer" enterpriseId="e1" employeeId="s1" onClose={() => {}} />))
  await act(async () => bouton('Confirmer la suppression').click())
  expect(host.querySelector('[role=alert]').textContent).toContain('relisez la fiche')
  expect(bouton('Confirmer la suppression').disabled).toBe(true)
})
