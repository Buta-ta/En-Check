// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ read: vi.fn(), insert: vi.fn() }))
vi.mock('../lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ order: () => ({ limit: mock.read }) }) }) }), insert: mock.insert }) } }))
import ConventionProfilEntreprise from './ConventionProfilEntreprise'
let root, host
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); mock.read.mockReset(); mock.insert.mockReset(); mock.read.mockResolvedValue({ data: [], error: null }) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); delete globalThis.IS_REACT_ACT_ENVIRONMENT })
it('propose un profil adapté au pays et ne change pas la mention historique', async () => {
  await act(async () => root.render(<ConventionProfilEntreprise enterpriseId="entreprise" countryCode="FR" legacyName="Historique" canEdit />))
  await act(async () => host.querySelector('button').click())
  expect(host.textContent).toContain('Historique')
  expect(host.textContent).toContain('Renseigner une autre convention')
  expect(host.textContent).not.toContain('Convention générale du Bénin')
  expect(host.textContent).toContain('aucune règle de paie')
})
