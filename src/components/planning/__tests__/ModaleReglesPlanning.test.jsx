// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import ModaleReglesPlanning from '../ModaleReglesPlanning'

let root, node, client, fermer
const entreprise = { id: 'ent-fixture', name: 'Entreprise fictive' }
const regles = { entreprise_id: 'ent-fixture', protection_active: true, delai_jours: 7, revision: 0, peut_modifier: true }
const bouton = texte => [...node.querySelectorAll('button')].find(b => b.textContent.trim() === texte)
async function monter(ent = entreprise) { await act(async () => root.render(<ModaleReglesPlanning client={client} entreprise={ent} onClose={fermer} />)) }
async function changer(valeur) { await act(async () => { const el = node.querySelector('select'); el.value = valeur; el.dispatchEvent(new Event('change', { bubbles: true })) }) }
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node); fermer = vi.fn()
  client = { rpc: vi.fn(async nom => nom === 'encheck_planning_regles_v1_lire' ? { data: regles, error: null } : { data: { ...regles, delai_jours: 30, revision: 1 }, error: null }) }
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks() })

it('sans entreprise demande une sélection et ne lance aucune requête', async () => {
  await monter(null); expect(node.textContent).toContain('Sélectionnez une entreprise'); expect(client.rpc).not.toHaveBeenCalled(); expect(bouton('Enregistrer').disabled).toBe(true)
})
it('ne prétend pas que les règles sont actives si le serveur est absent', async () => {
  client.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } })
  await monter(); expect(node.textContent).toContain('Réglage indisponible'); expect(node.textContent).toContain('Règles prévues, non confirmées actives'); expect(node.querySelector('select')).toBeNull(); expect(bouton('Enregistrer').disabled).toBe(true)
})
it('refuse une réponse partielle, inactive ou pour une autre entreprise', async () => {
  client.rpc.mockResolvedValue({ data: { ...regles, protection_active: false }, error: null })
  await monter(); expect(node.textContent).toContain('Réglage indisponible'); expect(bouton('Enregistrer').disabled).toBe(true)
})
it('présente les règles sans permettre la modification quand le serveur la refuse', async () => {
  client.rpc.mockResolvedValue({ data: { ...regles, peut_modifier: false }, error: null })
  await monter(); expect(node.querySelector('select').disabled).toBe(true); expect(bouton('Enregistrer').disabled).toBe(true)
})
it('transmet la révision et n’accepte que la confirmation du serveur', async () => {
  await monter(); await changer('30'); expect(bouton('Enregistrer').disabled).toBe(false)
  await act(async () => bouton('Enregistrer').click())
  expect(client.rpc.mock.calls[1]).toEqual(['encheck_planning_regles_v1_enregistrer', { p_enterprise: 'ent-fixture', p_delai_jours: 30, p_revision: 0 }])
  expect(node.textContent).toContain('Réglage enregistré.'); expect(bouton('Enregistrer').disabled).toBe(true)
})
it('bloque tout nouveau changement si l’enregistrement est incertain', async () => {
  client.rpc.mockImplementation(async nom => nom.endsWith('_lire') ? { data: regles, error: null } : { data: null, error: { code: '40001' } })
  await monter(); await changer('30'); await act(async () => bouton('Enregistrer').click())
  expect(node.textContent).toContain('Enregistrement non confirmé'); expect(bouton('Enregistrer').disabled).toBe(true)
})
