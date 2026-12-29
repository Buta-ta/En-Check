// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const api = vi.hoisted(() => ({ bonuses: vi.fn(), deductions: vi.fn() }))
vi.mock('../../../services/payrollService', () => ({ default: { getPayrollBonuses: api.bonuses, getPayrollDeductions: api.deductions } }))
import ElementsPonctuelsPeriode from '../ElementsPonctuelsPeriode'
let host, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host); api.bonuses.mockReset(); api.deductions.mockReset() })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
it('lit la période exacte et ouvre la fiche du salarié', async () => {
  api.bonuses.mockResolvedValue([{ id: 'b', employee_id: 's', name: 'Prime', amount: 1500, employees: { first_name: 'Awa', last_name: 'D' } }]); api.deductions.mockResolvedValue([])
  const ouvrir = vi.fn()
  await act(async () => root.render(<ElementsPonctuelsPeriode enterpriseId="e" debut="2026-10-01" fin="2026-10-31" onOuvrirFiche={ouvrir} />))
  expect(api.bonuses).toHaveBeenCalledWith('e', '2026-10-01', '2026-10-31', null, { strict: true })
  expect(host.textContent).toContain('Awa D')
  await act(async () => host.querySelector('button').click())
  expect(ouvrir).toHaveBeenCalledWith('s')
})
it('ne présente pas une erreur de lecture comme une période vide', async () => {
  api.bonuses.mockRejectedValue(new Error('erreur')); api.deductions.mockResolvedValue([])
  await act(async () => root.render(<ElementsPonctuelsPeriode enterpriseId="e" debut="2026-10-01" fin="2026-10-31" />))
  expect(host.querySelector('[role="alert"]').textContent).toContain('Impossible de lire')
})
