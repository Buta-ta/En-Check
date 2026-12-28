// @vitest-environment jsdom
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({ erreur: false, appels: [], donnees: {
  allowance_types: [{ id: 't1', name: 'Transport' }, { id: 't2', name: 'Logement' }],
  employee_allowances: [{ id: 'a1', custom_name: 'Transport', amount: 25000, calculation_type: 'fixed', start_date: '2026-01-01', end_date: null }],
  employee_deductions: [{ id: 'd1', name: 'Prêt', monthly_amount: 10000, calculation_type: 'remaining', remaining_balance: 0, status: 'completed', is_active: false, start_date: '2026-01-01' }, { id: 'd2', name: 'Avance', monthly_amount: 5000, calculation_type: 'remaining', remaining_balance: 10000, status: 'active', is_active: true, start_date: '2026-01-01' }],
  payroll_bonuses: [{ id: 'b1', name: 'Exceptionnelle', amount: 5000, period_start: '2026-10-01', period_end: '2026-10-31' }],
  payroll_deductions: [], enterprises: { currency: 'XOF' },
} }))
vi.mock('../../lib/supabase', () => ({ supabase: { from(table) {
  const q = { select() { return q }, eq(k, v) { fixture.appels.push([table, k, v]); return q }, order() { return q }, lte() { return q }, gte() { return q }, single() { return q }, then(ok, ko) { return Promise.resolve({ data: fixture.donnees[table], error: fixture.erreur && table === 'payroll_deductions' ? { message: 'refusé' } : null }).then(ok, ko) } }
  return q
} } }))
vi.mock('../ModificationRecurrenteFiche', () => ({ default: ({ action, element }) => <div role="dialog">{action} {element.custom_name || element.name}</div> }))
vi.mock('../ModificationPonctuelleFiche', () => ({ default: ({ action, element, onSaved }) => <div role="dialog">{action} {element.name}<button onClick={onSaved}>Actualiser</button></div> }))
import { ChoixTypesPrimes, ResumePrimesRetenues } from '../FichePrimesRetenues'
let host, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; fixture.erreur = false; fixture.appels = []; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
function Choix() { const [v, setV] = useState('Mention conservée'); return <ChoixTypesPrimes enterpriseId="ent1" valeur={v} onChange={setV} /> }
describe('Fiche : primes et retenues', () => {
  it('propose les types de paie sans effacer la mention existante ni créer de prime', async () => {
    await act(async () => root.render(<Choix />))
    await vi.waitFor(() => expect(host.textContent).toContain('Transport'))
    const panneau = host.querySelector('details')
    expect(panneau.open).toBe(false)
    expect(panneau.querySelector('summary').textContent).toContain('Mention ou précision complémentaire')
    await act(async () => panneau.querySelector('summary').click())
    expect(panneau.open).toBe(true)
    for (const nom of ['Indemnité de transport', 'Prime de risque', '13ème mois', 'Indemnité télétravail', 'Transport']) expect(panneau.textContent).toContain(nom)
    const option = [...panneau.querySelectorAll('label')].find(e => e.textContent === 'Indemnité de transport')
    await act(async () => option.querySelector('input').click())
    expect(host.querySelector('#fiche-primes-mention').value).toBe('Mention conservée; Indemnité de transport')
    await act(async () => option.querySelector('input').click())
    expect(host.querySelector('#fiche-primes-mention').value).toBe('Mention conservée')
    expect(host.textContent).toContain('ne crée pas de prime en paie')
    expect(fixture.appels).toContainEqual(['allowance_types', 'enterprise_id', 'ent1'])
  })
  it('lit les éléments du salarié et de son entreprise depuis les tables de paie', async () => {
    await act(async () => root.render(<ResumePrimesRetenues enterpriseId="ent1" employeeId="s1" revision={0} />))
    await vi.waitFor(() => expect(host.textContent).toContain('Transport'))
    expect(host.textContent).toContain('Prêt')
    expect(host.textContent).toContain('Soldée')
    expect(host.textContent).toContain('Solde enregistré : 0 XOF')
    expect(host.textContent).toContain('Le calcul ne change pas le solde. La retenue est enregistrée à l’établissement')
    expect(fixture.appels).not.toContainEqual(['employee_deductions', 'is_active', true])
    for (const t of ['employee_allowances', 'employee_deductions', 'payroll_bonuses', 'payroll_deductions']) {
      expect(fixture.appels).toContainEqual([t, 'enterprise_id', 'ent1'])
      expect(fixture.appels).toContainEqual([t, 'employee_id', 's1'])
    }
  })
  it('ouvre les actions ponctuelles depuis la fiche et actualise après enregistrement', async () => {
    const onChanged = vi.fn()
    await act(async () => root.render(<ResumePrimesRetenues enterpriseId="ent1" employeeId="s1" revision={0} moisInitial="2026-10" modifiable onChanged={onChanged} />))
    await vi.waitFor(() => expect(host.textContent).toContain('Exceptionnelle'))
    await act(async () => host.querySelector('[aria-label="Modifier Exceptionnelle"]').click())
    expect(host.querySelector('[role=dialog]').textContent).toContain('modifier Exceptionnelle')
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent === 'Actualiser').click())
    expect(onChanged).toHaveBeenCalledOnce()
  })
  it('donne accès aux règles depuis la fiche sans proposer de supprimer un prêt', async () => {
    await act(async () => root.render(<ResumePrimesRetenues enterpriseId="ent1" employeeId="s1" revision={0} modifiable />))
    await vi.waitFor(() => expect(host.textContent).toContain('Transport'))
    expect(host.querySelector('[aria-label="Modifier la retenue Prêt"]')).toBeNull()
    expect(host.querySelector('[aria-label="Modifier la retenue Avance"]')).toBeTruthy()
    expect(host.querySelector('[aria-label="Désactiver la retenue Prêt"]')).toBeNull()
    await act(async () => host.querySelector('[aria-label="Modifier la prime Transport"]').click())
    expect(host.querySelector('[role=dialog]').textContent).toContain('modifier Transport')
  })
  it('masque les actions en lecture seule', async () => {
    await act(async () => root.render(<ResumePrimesRetenues enterpriseId="ent1" employeeId="s1" revision={0} moisInitial="2026-10" />))
    await vi.waitFor(() => expect(host.textContent).toContain('Exceptionnelle'))
    expect(host.querySelector('[aria-label="Modifier Exceptionnelle"]')).toBeNull()
    expect(host.querySelector('[aria-label="Supprimer Exceptionnelle"]')).toBeNull()
  })
  it('signale une erreur de lecture au lieu de prétendre que la liste est vide', async () => {
    fixture.erreur = true
    await act(async () => root.render(<ResumePrimesRetenues enterpriseId="ent1" employeeId="s1" revision={0} />))
    await vi.waitFor(() => expect(host.querySelector('[role=alert]')).toBeTruthy())
    expect(host.textContent).not.toContain('Aucune prime récurrente')
  })
})
