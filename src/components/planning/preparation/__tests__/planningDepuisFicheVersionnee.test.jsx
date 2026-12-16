// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { preparerSemaine, semaineVide } from '../semaine'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../../../lib/supabase', () => ({ supabase: { rpc } }))
import PlanningDepuisFiche from '../../PlanningDepuisFiche'
let node, root
const jours = preparerSemaine(semaineVide()).jours
const version = { id: '3', effet_le: '2027-01-04', mode: 'personnel', jours, modele_id: null }
const setValue = (el, value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }
const rendre = async props => act(async () => root.render(<PlanningDepuisFiche enterpriseId="ent" employeeId="emp" employeeName="Ada" canEdit onClose={vi.fn()} semaineVersionneeInterne {...props} />))
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; rpc.mockReset(); node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })

describe('semaine partagée depuis la fiche, mode de recette', () => {
  it('ouvre le même formulaire de sept jours sans redirection ni ancienne RPC', async () => {
    rpc.mockImplementation(async nom => nom.endsWith('_editeur') ? { data: { date_minimale: '2027-01-05', version }, error: null } : { data: 1, error: null })
    const close = vi.fn()
    await rendre({ onClose: close })
    expect(node.querySelectorAll('.sem-jour')).toHaveLength(7)
    expect(node.textContent).toContain('Les dates planifiées dans le passé ne seront pas affectées.')
    expect(rpc).toHaveBeenCalledWith('encheck_semaine_prototype_editeur', { p_enterprise: 'ent', p_employee: 'emp' })
    await act(async () => setValue(node.querySelector('input[type=date]'), '2027-01-06'))
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(rpc).toHaveBeenLastCalledWith('encheck_semaine_prototype_ecrire', expect.objectContaining({ p_employee: 'emp', p_enterprise: 'ent', p_attendu: '3', p_effet: '2027-01-06' }))
    expect(close).toHaveBeenCalledOnce()
    expect(rpc.mock.calls.some(([nom]) => nom === 'encheck_fiche_planning_affecter')).toBe(false)
  })
  it('prépare une semaine versionnée pour une nouvelle personne sans écrire avant la création', async () => {
    rpc.mockResolvedValue({ data: { date_minimale: '2027-01-05', version: null }, error: null })
    const onDraft = vi.fn(), close = vi.fn()
    await rendre({ employeeId: null, onDraft, onClose: close })
    expect(node.querySelectorAll('.sem-jour')).toHaveLength(7)
    await act(async () => setValue(node.querySelector('input[type=date]'), '2027-01-06'))
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(onDraft).toHaveBeenCalledWith(expect.objectContaining({ type: 'versionne', enterpriseId: 'ent', effet: '2027-01-06', jours }))
    expect(close).toHaveBeenCalledOnce()
    expect(rpc.mock.calls.map(([nom]) => nom)).toEqual(['encheck_semaine_prototype_editeur'])
  })
  it('ne lit pas l’éditeur sans droit local et conserve le formulaire habituel par défaut', async () => {
    rpc.mockResolvedValue({ data: { models: [], assignment: null, can_create: true, can_update: true }, error: null })
    await rendre({ canEdit: false })
    expect(rpc.mock.calls.some(([nom]) => nom === 'encheck_semaine_prototype_editeur')).toBe(false)
    await rendre({ canEdit: true, semaineVersionneeInterne: false })
    expect(node.querySelector('#fiche-mode-horaire')).not.toBeNull()
    expect(rpc.mock.calls.some(([nom]) => nom === 'encheck_fiche_planning_catalogue')).toBe(true)
  })
})
