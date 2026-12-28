// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ lectures: 0, employes: [] }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => {
  const q = { select: () => q, eq: () => q, order: () => { m.lectures++; return Promise.resolve({ data: m.employes, error: null }) } }
  return q
} } }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false }) }))
vi.mock('../../lib/registrePersonnelPdf', () => ({ telechargerRegistrePdf: vi.fn() }))
vi.mock('../FicheEmployeModal', () => ({ default: ({ employee, champInitial, onClose, onSaved }) => <div role="dialog" aria-label="Fiche">{employee.id} : {champInitial}<button onClick={async () => { await onSaved(); onClose() }}>Enregistrer</button><button onClick={onClose}>Retour</button></div> }))
import ModaleRegistrePersonnel from '../ModaleRegistrePersonnel'

let host, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; m.lectures = 0; m.employes = [{ id: 'a', first_name: 'Awa', last_name: 'Diallo', matricule: 'M1', position: null, contract_type: null, cnps_number: null, hire_date: null, is_active: true }]; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

describe('registre depuis Employés', () => {
  it('ouvre le champ demandé puis relit le registre au retour', async () => {
    const saved = vi.fn(async () => { m.employes[0].cnps_number = '123' })
    await act(async () => root.render(<ModaleRegistrePersonnel entreprise={{ id: 'e', name: 'Entreprise A' }} entreprises={[]} employes={[]} onClose={vi.fn()} onSaved={saved} />))
    const registre = document.querySelector('[role="dialog"][aria-labelledby="registre-titre"]')
    expect(registre.textContent).toContain('Entreprise A')
    const lien = registre.querySelector('button[aria-label^="Numéro social non renseigné"]')
    await act(async () => lien.click())
    expect(document.querySelector('[aria-label="Fiche"]').textContent).toContain('a : cnps_number')
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent === 'Enregistrer').click())
    expect(saved).toHaveBeenCalledOnce()
    expect(m.lectures).toBe(2)
    expect(document.querySelector('.registre-table').textContent).toContain('123')
  })
  it('conserve le filtre des salariés partis après le retour de la fiche', async () => {
    m.employes[0].is_active = false
    await act(async () => root.render(<ModaleRegistrePersonnel entreprise={{ id: 'e' }} entreprises={[]} employes={[]} onClose={vi.fn()} onSaved={vi.fn()} />))
    await act(async () => document.querySelector('.registre-personnel input[type="checkbox"]').click())
    await act(async () => document.querySelector('button[aria-label^="Contrat non renseigné"]').click())
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent === 'Retour').click())
    expect(document.querySelector('.registre-personnel input[type="checkbox"]').checked).toBe(true)
    expect(document.querySelector('.registre-table').textContent).toContain('Diallo')
  })
  it('ferme au clavier sans enregistrer', async () => {
    const fermer = vi.fn()
    await act(async () => root.render(<ModaleRegistrePersonnel entreprise={{ id: 'e' }} entreprises={[]} employes={[]} onClose={fermer} onSaved={vi.fn()} />))
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(fermer).toHaveBeenCalledOnce()
  })
})
