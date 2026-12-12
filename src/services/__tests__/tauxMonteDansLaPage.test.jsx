// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE BLOC DU TAUX EST RÉELLEMENT MONTÉ
// ═══════════════════════════════════════════════════════════════════════════
// Le composant `TauxHeuresComplementaires` a ses propres tests. Ils ne disent
// pas s'il est BRANCHÉ : un composant parfait que personne ne monte est
// exactement la dette que ce round devait payer.
//
// ⚠️ CE FICHIER PROUVE TROIS RENCONTRES, PAS UN RENDU :
//   1. la page APPELLE `encheck_taux_hc_a_la_date` (la RPC existe pour elle) ;
//   2. un taux lu est AFFICHÉ avec sa source — pas seulement stocké ;
//   3. un refus de lecture est DIT et n'est pas confondu avec « pas de taux ».
// ═══════════════════════════════════════════════════════════════════════════

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import HeuresSupplementaires from '../../pages/HeuresSupplementaires'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ data: [], error: null })),
  entreprise: {
    id: 'ent', name: 'Usine Sokale', code: 'SOK',
    country_code: 'BJ', module_heures_supplementaires: true,
  },
}))

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, toggleTheme: vi.fn() }),
}))
vi.mock('../../components/PageHeader', () => ({ default: () => null }))
vi.mock('../holidayService', () => ({ default: { isHoliday: async () => null } }))
vi.mock('../featureService', () => ({
  FEATURES: { HEURES_SUPPLEMENTAIRES: 'overtime' },
  default: {
    hasFeature: async () => true,
    getOvertimeSettings: async () => ({ rate_normal: 25, rate_major: 50 }),
    getOvertimeSettingsAvecOrigine: async () => ({
      settings: { rate_normal: 25, rate_major: 50 },
      provenance: { origine: 'entreprise', motif: 'test' },
    }),
    loadSchedules: async () => [],
    calculateOvertimeForEmployeeDay: vi.fn(),
    saveOvertimeSettings: vi.fn(),
  },
}))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: mocks.rpc,
    from: () => {
      const q = {
        select: () => q, eq: () => q, in: () => q, gte: () => q, lte: () => q,
        order: () => q,
        maybeSingle: async () => ({ error: null, data: mocks.entreprise }),
        single: async () => ({ error: null, data: mocks.entreprise }),
        range: async () => ({ error: null, data: [mocks.entreprise] }),
      }
      return q
    },
  },
}))

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mocks.rpc.mockReset()
  mocks.rpc.mockImplementation(async () => ({ data: [], error: null }))
  localStorage.setItem('admin', JSON.stringify({
    role: 'admin', enterprise_id: 'ent', selectedEnterprise: { id: 'ent' },
  }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  root.unmount()
  host.remove()
  localStorage.clear()
})

const texte = () => String(host.textContent || '').replace(/\s+/g, ' ')

async function monter() {
  await act(async () => {
    root.render(<MemoryRouter><HeuresSupplementaires /></MemoryRouter>)
  })
  //  La page enchaîne plusieurs lectures ; on laisse les promesses se poser.
  await act(async () => { await new Promise((r) => setTimeout(r, 350)) })
}

it('la page demande le taux à la base', async () => {
  await monter()
  expect(mocks.rpc.mock.calls.map((c) => c[0])).toContain('encheck_taux_hc_a_la_date')
  expect(mocks.rpc.mock.calls.map((c) => c[0])).toContain('encheck_socle_lignes')
})

it('zéro ligne → « comptées et non valorisées », pas une erreur', async () => {
  await monter()
  expect(texte()).toContain('non valorisées')
  expect(texte()).not.toContain('n’a pas pu être lu')
})

it('🔴 un taux lu est AFFICHÉ avec sa source et son article', async () => {
  mocks.rpc.mockImplementation(async (nom) => (
    nom === 'encheck_taux_hc_a_la_date'
      ? {
        error: null,
        data: [{
          taux: 12.5,
          source_reference: 'Convention de branche du 4 avril',
          article_cite: 'art. 12',
          date_effet: '2026-04-01',
        }],
      }
      : { data: [], error: null }
  ))
  await monter()
  expect(texte()).toContain('12.5 %')
  expect(texte()).toContain('Convention de branche du 4 avril')
  expect(texte()).toContain('art. 12')
})

it('⚠️ une lecture ratée est DITE, et ne passe pas pour « pas de taux »', async () => {
  mocks.rpc.mockImplementation(async (nom) => (
    nom === 'encheck_taux_hc_a_la_date'
      ? { data: null, error: { message: 'permission denied' } }
      : { data: [], error: null }
  ))
  await monter()
  expect(texte()).toContain('n’a pas pu être lu')
  expect(texte()).not.toContain('non valorisées')
})
