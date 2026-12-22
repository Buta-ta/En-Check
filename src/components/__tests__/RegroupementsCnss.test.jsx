// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: (...args) => mock.rpc(...args), from: () => {
  const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, then: resolve => resolve({ data: [], error: null }) }
  return q
} } }))
import RegroupementsCnss from '../RegroupementsCnss'
const bulletin = (id, debut, fin) => ({ id, enterprise_id: 'e', employee_id: 's', period_start: debut, period_end: fin, is_deleted: false,
  est_vivant: true, is_rectification: false, status: 'sent', sent_at: '2026-12-01T00:00:00Z', version: 1, gross_salary: 100, worked_days: 10, worked_hours: 80,
  details: { profile: { salary_type: 'monthly' }, earnings: [{ amount: 100 }] } })
let root, node
afterEach(async () => { if (root) await act(async () => root.unmount()); node?.remove(); vi.clearAllMocks() })
it('soumet au serveur les deux bulletins après confirmation et source', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  mock.rpc.mockResolvedValue({ data: 'r', error: null })
  const props = { entrepriseId: 'e', debut: '2026-11-01', fin: '2026-11-30', salaries: [{ id: 's', first_name: 'Awa', last_name: 'TEST' }],
    bulletins: [bulletin('a','2026-11-01','2026-11-15'), bulletin('b','2026-11-16','2026-11-30')] }
  await act(async () => root.render(<RegroupementsCnss {...props} />))
  await act(async () => { const select = node.querySelector('select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 's'); select.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => { const input = node.querySelector('input[type=text]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Registre signé'); input.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => node.querySelector('input[type=checkbox]').click())
  await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(mock.rpc).toHaveBeenCalledWith('encheck_cnss_confirmer_regroupement', expect.objectContaining({ p_confirmation_employeur: true, p_source: 'Registre signé', p_bulletins: [expect.objectContaining({ id: 'a' }), expect.objectContaining({ id: 'b' })] }))
  expect(node.textContent).toContain('Regroupement enregistré')
})
