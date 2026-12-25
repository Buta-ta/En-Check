// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ data: null, error: null, saves: vi.fn(), id: null, versions: [] }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: (table) => ({ select: () => ({ eq: (_k, id) => { m.id = id; const c = { maybeSingle: async () => ({ data: m.data, error: m.error }), order: () => c, then: resolve => Promise.resolve({ data: table === 'employee_amo_versions' ? m.versions : m.data, error: m.error }).then(resolve) }; return c } }) }) } }))
vi.mock('../../services/simulateurPaieService', () => ({ enregistrerAmo: (...args) => m.saves(...args) }))
import AmoFicheSalarie from '../AmoFicheSalarie'
let node, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; m.data = null; m.error = null; m.id = null; m.versions = []; m.saves.mockReset().mockResolvedValue({}); node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })
async function mount(canEdit = true) { await act(async () => root.render(<AmoFicheSalarie employeeId="s1" canEdit={canEdit} />)) }
describe('AMO dans la fiche salarié', () => {
  it('affiche des exemples sans renseigner les données manquantes', async () => {
    await mount()
    const inputs = [...node.querySelectorAll('input')]
    expect(inputs[0].placeholder).toContain('NSIA')
    expect(inputs[0].value).toBe('')
    expect(inputs[1].value).toBe('')
    expect(inputs[2].value).toBe('')
    expect(node.querySelector(`#${inputs[2].getAttribute('aria-describedby')}`).textContent).toContain('15/01/2025')
    expect(inputs[3].value).toBe('80')
    expect(inputs[4].value).toBe('0')
    expect(inputs[5].value).toBe('')
    expect(m.saves).not.toHaveBeenCalled()
  })
  it('relit les données existantes et les réutilise sans ressaisie', async () => {
    m.data = { organisme: 'NSIA', police_reference: 'P1', date_effet: '2026-01-01', prime_annuelle: 16000, part_employeur_pct: 80, nb_ayants_droit: 0 }
    await mount()
    expect(m.id).toBe('s1')
    expect(node.querySelector('input').value).toBe('NSIA')
    await act(async () => [...node.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer')).click())
    expect(m.saves).toHaveBeenCalledWith('s1', expect.objectContaining({ organisme: 'NSIA', police_reference: 'P1', prime_annuelle: '16000' }))
  })
  it('ne permet aucune écriture si la lecture échoue ou si le profil est en lecture seule', async () => {
    m.error = { message: 'accès refusé' }; await mount()
    expect(node.textContent).toContain('Lecture impossible')
    expect(node.querySelector('button').disabled).toBe(true)
    await act(async () => root.render(<AmoFicheSalarie employeeId="s1" canEdit={false} />))
    expect(node.querySelector('button')).toBeNull()
    expect(m.saves).not.toHaveBeenCalled()
  })
  it('distingue la version future de la couverture du mois et affiche l’historique', async () => {
    m.data = { organisme: 'Futur', police_reference: 'P2', date_effet: '2099-01-01', prime_annuelle: 24000, part_employeur_pct: 90, nb_ayants_droit: 0 }
    m.versions = [
      { id: 2, ...m.data, observe_le: '2026-01-01' },
      { id: 1, organisme: 'Actuel', police_reference: 'P1', date_effet: '2020-01-01', observe_le: '2020-01-01', prime_annuelle: 16000, part_employeur_pct: 80, observation_initiale: true },
    ]
    await mount()
    expect(node.textContent).toContain('Actuel · police P1')
    expect(node.textContent).toContain('Futur · police P2')
    expect(node.textContent).toContain('historique antérieur inconnu')
    expect(node.querySelector('input').value).toBe('Futur')
  })

})
