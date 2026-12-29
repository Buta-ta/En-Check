// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: m.rpc } }))
vi.mock('../PaieDrawer', () => ({ default: ({ children, className, title }) => <div role="dialog" aria-label={title} className={className}>{children}</div> }))
import ModificationRecurrenteFiche from '../ModificationRecurrenteFiche'
const pret = { id: 'p1', enterprise_id: 'e1', employee_id: 's1', name: 'Prêt', calculation_type: 'remaining', monthly_amount: 5000, total_amount: 12000, remaining_balance: 0, start_date: '2026-01-01', deduction_types: { name: 'Prêt' } }
let host, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; m.rpc.mockReset(); host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
it('transmet le prêt observé sans modifier son solde', async () => {
  const saved = vi.fn(), close = vi.fn()
  m.rpc.mockResolvedValue({ data: { enregistre: true, id: 'p1', action: 'modifier' }, error: null })
  await act(async () => root.render(<ModificationRecurrenteFiche element={pret} action="modifier" nature="retenue" enterpriseId="e1" employeeId="s1" onSaved={saved} onClose={close} />))
  expect(host.querySelector('[role=dialog]').classList.contains('fiche-paie-drawer')).toBe(true)
  await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer')).click())
  const params = m.rpc.mock.calls[0][1]
  expect(params).toMatchObject({ p_nature: 'retenue', p_action: 'modifier', p_montant: 5000, p_observe: { remaining_balance: 0, total_amount: 12000 } })
  expect(params.p_observe).not.toHaveProperty('deduction_types')
  expect(saved).toHaveBeenCalledOnce(); expect(close).toHaveBeenCalledOnce()
})
it('préserve le formulaire si un bulletin bloque la modification', async () => {
  m.rpc.mockResolvedValue({ data: null, error: { code: '55000', message: 'Une période couverte possède déjà un bulletin.' } })
  await act(async () => root.render(<ModificationRecurrenteFiche element={pret} action="modifier" nature="retenue" enterpriseId="e1" employeeId="s1" onClose={() => {}} />))
  await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer')).click())
  expect(host.querySelector('[role=alert]').textContent).toContain('bulletin')
})

it('arrête un prêt à partir d’un mois sans annoncer son remboursement', async () => {
  m.rpc.mockResolvedValue({ data: { enregistre: true, id: 'p1', action: 'arreter' }, error: null })
  await act(async () => root.render(<ModificationRecurrenteFiche element={pret} action="arreter" nature="retenue" enterpriseId="e1" employeeId="s1" onClose={() => {}} />))
  expect(host.textContent).toContain('ne signifie pas que le prêt est remboursé')
  const input = host.querySelector('input[type=month]')
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '2030-02'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Confirmer l’arrêt')).click())
  expect(m.rpc).toHaveBeenCalledWith('encheck_paie_regle_arreter', expect.objectContaining({ p_date: '2030-02-01', p_nature: 'retenue' }))
})
