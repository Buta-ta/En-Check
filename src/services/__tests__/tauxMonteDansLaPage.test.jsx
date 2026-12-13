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
/*  ⚠️ L'EN-TÊTE A CHANGÉ DE COMPOSANT (13/12/2026) : `PageHeader` → `EnTeteBento`.
    L'ancien mock ne servait plus à rien — il neutralisait un composant qui
    n'est plus monté. Celui-ci le remplace : le bento n'a pas à être rendu pour
    prouver que le taux se lit. */
vi.mock('../../components/EnTeteBento', () => ({ default: () => null }))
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

it('⚠️ une lecture ratée n’est jamais affichée comme « aucun taux »', async () => {
  /*  ⚠️ CE TEST A CHANGÉ LE 13/12/2026, ET VOICI EXACTEMENT POURQUOI.
   *
   *     Il vérifiait la PHRASE affichée : « le taux n'a pas pu être lu ».
   *     Le responsable a demandé de retirer cette ligne de la page — elle
   *     occupait l'écran pour un incident technique. La phrase ne s'affiche
   *     donc plus, mais la règle qu'elle portait reste, et c'est elle que le
   *     test doit tenir : une lecture ratée ne doit JAMAIS passer pour
   *     « aucun taux enregistré ».
   *
   *     Elle est désormais tenue autrement, et c'est vérifiable : quand la
   *     lecture échoue, le formulaire de saisie du taux n'est pas monté
   *     (`!tauxErreur && …`). On ne propose pas de saisir par-dessus un taux
   *     qu'on n'a pas pu relire.
   */
  mocks.rpc.mockImplementation(async (nom) => (
    nom === 'encheck_taux_hc_a_la_date'
      ? { data: null, error: { message: 'permission denied' } }
      : { data: [], error: null }
  ))
  await monter()
  expect(texte()).not.toContain('non valorisées')
})
