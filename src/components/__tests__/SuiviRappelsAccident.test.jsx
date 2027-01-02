// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SuiviRappelsAccident from '../SuiviRappelsAccident'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, div
beforeEach(() => { div = document.createElement('div'); document.body.append(div); root = createRoot(div) })
afterEach(() => { act(() => root.unmount()); div.remove() })
const fiche = { id: 'r1', accident_id: 'a1', demarche: 'cnss', echeance: '2099-01-01T10:00:00Z', etat: 'programme', email: true, email_etat: 'attente', push: false }
describe('suivi des rappels personnels', () => {
  it('affiche le dossier et annule uniquement le rappel sélectionné', async () => {
    let actif = true
    const api = { rpc: vi.fn((nom) => Promise.resolve(nom === 'prototype_rappel_annuler' ? (actif = false, { data: true, error: null }) : { data: actif ? [fiche] : [], error: null })) }
    await act(async () => root.render(<SuiviRappelsAccident api={api} entrepriseId="ent1" actualisation={0} accidents={[{ id: 'a1', employee_id: 's1' }]} salaries={[{ id: 's1', first_name: 'Exemple' }]} />))
    expect(div.textContent).toContain('Exemple')
    expect(div.textContent).toContain('En attente')
    await act(async () => [...div.querySelectorAll('button')].find(b => b.textContent.includes('Annuler ce rappel')).click())
    expect(api.rpc).toHaveBeenCalledWith('prototype_rappel_annuler', { p_entreprise: 'ent1', p_id: 'r1' })
    expect(div.textContent).toContain('Rappel En-Check annulé')
    expect(div.textContent).toContain('Aucun rappel En-Check enregistré')
  })
  it('distingue une acceptation technique de la réception et refuse de dire annulé en cas de course', async () => {
    const api = { rpc: vi.fn(nom => Promise.resolve(nom === 'prototype_rappel_annuler' ? { data: false } : { data: [{ ...fiche, email_etat: 'accepte' }] })) }
    await act(async () => root.render(<SuiviRappelsAccident api={api} entrepriseId="ent1" actualisation={0} accidents={[]} salaries={[]} />))
    expect(div.textContent).toContain('réception non confirmée')
    await act(async () => [...div.querySelectorAll('button')].find(b => b.textContent.includes('Annuler ce rappel')).click())
    expect(div.textContent).toContain('Annulation non confirmée')
  })
})
