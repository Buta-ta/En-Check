// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ rpc: vi.fn(), pages: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: (...args) => mock.rpc(...args), from: () => { const q = { select: () => q, eq: () => q, gte: () => q, lte: () => q }; return q } } }))
vi.mock('../../lib/lecturePagesCnss', () => ({ lirePagesCnss: (...args) => mock.pages(...args) }))
import PreparationMultiMoisCnss from '../PreparationMultiMoisCnss'

let node, root
afterEach(async () => { if (root) await act(async () => root.unmount()); node?.remove(); vi.clearAllMocks() })
it('lit chaque mois séparément, garde les erreurs isolées et invalide les résultats si la période change', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  mock.pages.mockResolvedValue([])
  mock.rpc.mockImplementation(async (_, p) => p.p_debut === '2024-02-01' ? { error: new Error('indisponible') } : { data: { salaries: [{ id: 's', first_name: 'Awa', last_name: 'Test', hire_date: '2020-01-01', cnps_number: '1' }], bulletins: [] } })
  await act(async () => root.render(<PreparationMultiMoisCnss donnees={{ entrepriseId: 'e', employeur: { cnss_employer_number: 'E1' }, periode: { annee: 2024, mois: 1 } }} selectionIds={['s']} ouvrirMois={vi.fn()} />))
  const fin = node.querySelectorAll('input[type=month]')[1]
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(fin, '2024-02'); fin.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => node.querySelector('button').click())
  expect(mock.rpc).toHaveBeenCalledTimes(2)
  expect(mock.rpc.mock.calls[1][1]).toMatchObject({ p_debut: '2024-02-01', p_fin: '2024-02-29' })
  expect(node.querySelector('[aria-label="Mois 2024-01"]')).not.toBeNull()
  expect(node.querySelector('[aria-label="Mois 2024-02"]').textContent).toContain('indisponibles')
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(fin, '2024-03'); fin.dispatchEvent(new Event('input', { bubbles: true })) })
  expect(node.querySelector('[aria-label="Mois 2024-01"]')).toBeNull()
})
