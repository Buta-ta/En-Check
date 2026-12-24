// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import HistoriqueBulletins from '../HistoriqueBulletins'
let node, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })
it('lit la période et la devise demandées puis affiche les montants enregistrés sans recalcul', async () => {
  const fiche = { id: 'b1', employee_id: 's1', slip_number: 'FP-1', gross_salary: 1000, net_salary: 800, currency: 'XOF', status: 'sent' }
  const query = { select: vi.fn(), eq: vi.fn(), or: vi.fn() }
  query.select.mockReturnValue(query); query.eq.mockReturnValue(query); query.or.mockReturnValue(query)
  query.then = (resolve) => Promise.resolve({ data: [fiche], error: null }).then(resolve)
  const client = { from: vi.fn(() => query) }
  await act(async () => root.render(<HistoriqueBulletins client={client} selection={{ enterpriseId: 'e1', debut: '2026-10-01', fin: '2026-10-31', currency: 'XOF' }} employees={[{ id: 's1', first_name: 'Emma' }]} onClose={() => {}} />))
  expect(query.eq).toHaveBeenCalledWith('enterprise_id', 'e1')
  expect(query.eq).toHaveBeenCalledWith('currency', 'XOF')
  expect(query.eq).toHaveBeenCalledWith('period_start', '2026-10-01')
  await act(async () => [...node.querySelectorAll('button')].find(b => b.textContent.includes('Emma')).click())
  expect(node.textContent).toContain('1 000 XOF')
  expect(node.textContent).toContain('800 XOF')
  expect(node.textContent).toContain('lecture seule')
  expect(client.from).toHaveBeenCalledTimes(1)
})
it('signale une erreur de lecture sans inventer de données', async () => {
  const query = { select() { return this }, eq() { return this }, or() { return this }, then(resolve) { return Promise.resolve({ error: new Error('non autorisé') }).then(resolve) } }
  await act(async () => root.render(<HistoriqueBulletins client={{ from: () => query }} selection={{ enterpriseId: 'e1', debut: '2026-10-01', fin: '2026-10-31', currency: 'XOF' }} employees={[]} onClose={() => {}} />))
  expect(node.querySelector('[role=alert]').textContent).toContain('Impossible')
})
it('distingue les fiches du même salarié et affiche les lignes enregistrées sans inventer les montants manquants', async () => {
  const fiches = [{ id: 'b1', employee_id: 's1', slip_number: 'FP-1', net_salary: 90, currency: 'XOF', details: { earnings: [{ label: 'Salaire de base', amount: 100 }] } }, { id: 'b2', employee_id: 's1', slip_number: 'FP-2', is_rectification: true, net_salary: 120, currency: 'XOF', details: { earnings: [{ label: 'Salaire corrigé', amount: 130 }] } }]
  const q = { select() { return this }, eq() { return this }, or() { return this }, then(resolve) { return Promise.resolve({ data: fiches }).then(resolve) } }
  await act(async () => root.render(<HistoriqueBulletins client={{ from: () => q }} selection={{ enterpriseId: 'e1', debut: '2026-10-01', fin: '2026-10-31', currency: 'XOF' }} employees={[{ id: 's1', first_name: 'Emma' }]} onClose={() => {}} />))
  await act(async () => [...node.querySelectorAll('button')].find(b => b.textContent.includes('FP-2')).click())
  const carte = node.querySelector('[aria-label="Bulletin enregistré en lecture seule"]')
  expect(carte.textContent).toContain('Salaire corrigé')
  expect(carte.textContent).toContain('120 XOF')
  expect(carte.textContent).not.toContain('Salaire de base')
  expect(carte.textContent).toContain('Non renseigné')
  expect(carte.querySelector('button')).toBeNull()
})
