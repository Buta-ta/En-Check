// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Signaux from '../../pages/Signaux'

const mocks = vi.hoisted(() => ({ lire: vi.fn(), read: vi.fn(), snooze: vi.fn(), unsnooze: vi.fn(), resolve: vi.fn() }))
vi.mock('../../services/signauxService', () => ({
  FAMILLES: [{ code: 'presence', label: 'Présence' }],
  HORIZONS: [{ code: 'now', label: 'Maintenant' }],
  SEVERITES: [{ code: 'warning', label: 'À surveiller' }],
  budgetAttention: () => ({ parMois: 3, motif: 'Provisoire.' }),
  lireSignaux: mocks.lire,
  marquerSignalLu: mocks.read,
  reporterSignal: mocks.snooze,
  reactiverSignal: mocks.unsnooze,
  resoudreSignal: mocks.resolve,
  preuveLisible: (s) => ({ lignes: [`Code : ${s.signal_code}`], limite: s.data?.limite || null }),
  resumer: (signals = []) => ({ total: signals.length, critiques: 0, avertissements: signals.length, informations: 0 }),
}))

let root, host
const click = (button) => act(async () => button.click())
const button = (label) => [...host.querySelectorAll('button')].find((node) => node.textContent.includes(label))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'enterprise-1' }))
  mocks.lire.mockReset().mockResolvedValue({ ok: true, motif: null, signaux: [{
    id: 'signal-1', signal_code: 'repos_quotidien', family: 'presence', horizon: 'now', severity: 'warning',
    target_type: 'employee', target_id: 'employee-1', personne_concernee: { id: 'employee-1', first_name: 'Emma', last_name: 'Bayle', photo_url: null }, personne_status: 'available',
    legal_reference: 'Code du travail, art. 147', legal_effective_date: '2026-01-01',
    title: 'Repos à vérifier', detail: 'Intervalle mesuré sous le réglage.', detected_at: '2026-11-08T10:00:00Z',
    valid_until: '2026-11-09T00:00:00Z', data: { limite: 'Le contrôle ne certifie pas la conformité.' },
    source_status: 'partial', jurisdiction_code: 'BJ', legal_rule_version: '2026-A', read_at: null,
    snoozed_until: null, delivery_status: [{ channel: 'email', status: 'accepted', attempt_count: 1 }],
  }] })
  mocks.read.mockResolvedValue({ error: null })
  mocks.snooze.mockResolvedValue({ error: null })
  mocks.unsnooze.mockResolvedValue({ error: null })
  mocks.resolve.mockResolvedValue({ error: null })
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove(); localStorage.clear(); vi.restoreAllMocks()
})

async function render() {
  await act(async () => root.render(<MemoryRouter><Signaux /></MemoryRouter>))
  await act(async () => {})
}

describe('page Signaux — file personnelle et actions', () => {
  it('affiche preuve, provenance partielle et statut de livraison sans exposer de destination', async () => {
    await render()
    expect(host.textContent).toContain('Code : repos_quotidien')
    expect(host.textContent).toContain('Source partial')
    expect(host.textContent).toContain('Pays de règle : BJ')
    expect(host.textContent).toContain('e-mail accepted')
    expect(host.textContent).toContain('Emma Bayle')
    expect(host.textContent).toContain('Référence de droit : Code du travail, art. 147')
    expect(host.textContent).toContain('applicable depuis le 2026-01-01')
    expect(host.textContent).not.toContain('@')
  })

  it('marque comme lu, reporte et propose la résolution partagée aux administrateurs', async () => {
    await render()
    await click(button('Marquer comme lu'))
    expect(mocks.read).toHaveBeenCalledWith('signal-1')
    await click(button('Reporter 1 jour'))
    expect(mocks.snooze).toHaveBeenCalledWith('signal-1', expect.any(String))
    window.confirm = vi.fn(() => true)
    await click(button('Résoudre pour l’entreprise'))
    expect(mocks.resolve).toHaveBeenCalledWith('signal-1')
  })
})
