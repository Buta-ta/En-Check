// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ modifications: [], filtres: [], absent: false, inactif: false, conflit: false, insertions: [], salaireValide: true, profilsCopie: [] }))
vi.mock('../../lib/supabase', () => ({ supabase: { from(table) {
  let update = false, insertion = false
  const q = { select() { return q }, insert(obj) { insertion = true; mock.insertions.push(obj); return q }, update(obj) { update = true; mock.modifications.push(obj); return q }, eq(k,v) { mock.filtres.push([k,v]); return q }, is(k,v) { mock.filtres.push([k,v]); return q }, maybeSingle() { return Promise.resolve({ data: insertion ? { id: 'p1' } : update ? (mock.conflit ? null : { id: 'p1' }) : table === 'employees' ? { id: 's1', salary_type: 'monthly', salaire_base: mock.salaireValide ? 200000 : null, hourly_rate: null, daily_rate: null } : mock.absent ? null : { id: 'p1', is_active: !mock.inactif, payment_method: 'especes', preferred_payment_day: 28, transport_allowance: 12000, overtime_eligible: null }, error: null }) } }
  q.then = (resolve, reject) => Promise.resolve({ data: mock.profilsCopie, error: null }).then(resolve, reject)
  return q
} } }))
import ReglagesPaieFiche from '../ReglagesPaieFiche'
let host, root, sauvegarde
beforeEach(() => { sauvegarde = React.createRef(); globalThis.IS_REACT_ACT_ENVIRONMENT = true; mock.modifications = []; mock.filtres = []; mock.insertions = []; mock.absent = false; mock.inactif = false; mock.conflit = false; mock.salaireValide = true; mock.profilsCopie = []; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
it('modifie seulement le champ demandé en contrôlant entreprise, salarié et valeur initiale', async () => {
  await act(async () => root.render(<ReglagesPaieFiche ref={sauvegarde} enterpriseId="e1" employeeId="s1" modeSalaire="monthly" modifiable />))
  await vi.waitFor(() => expect(host.textContent).toContain('Mode de paiement'))
  const select = [...host.querySelectorAll('select')].find(e => e.parentElement.textContent.includes('Mode de paiement'))
  await act(async () => { select.value = 'virement_bancaire'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => sauvegarde.current.sauvegarder())
  expect(mock.modifications).toEqual([{ payment_method: 'virement_bancaire' }])
  expect(mock.filtres).toContainEqual(['enterprise_id', 'e1'])
  expect(mock.filtres).toContainEqual(['employee_id', 's1'])
  expect(mock.filtres).toContainEqual(['payment_method', 'especes'])
})
it('ne crée pas un profil vide si aucun profil ne peut être lu', async () => {
  mock.absent = true
  await act(async () => root.render(<ReglagesPaieFiche ref={sauvegarde} enterpriseId="e1" employeeId="s1" modifiable />))
  await vi.waitFor(() => expect(host.textContent).toContain('Les réglages seront enregistrés'))
  expect(mock.modifications).toEqual([])
  expect(mock.insertions).toEqual([])
})
it('signale un conflit au lieu d’écraser une autre modification', async () => {
  mock.conflit = true
  await act(async () => root.render(<ReglagesPaieFiche ref={sauvegarde} enterpriseId="e1" employeeId="s1" modifiable />))
  await vi.waitFor(() => expect(host.textContent).toContain('Mode de paiement'))
  const select = [...host.querySelectorAll('select')].find(e => e.parentElement.textContent.includes('Mode de paiement'))
  await act(async () => { select.value = 'cheque'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => sauvegarde.current.sauvegarder())
  expect(host.textContent).toContain('Le profil a changé')
})

it('crée les réglages uniquement après action, depuis la rémunération enregistrée', async () => {
  mock.absent = true
  await act(async () => root.render(<ReglagesPaieFiche ref={sauvegarde} enterpriseId="e1" employeeId="s1" modeSalaire="monthly" modifiable />))
  await vi.waitFor(() => expect(host.textContent).toContain('Mode de paiement'))
  const mode = [...host.querySelectorAll('select')].find(e => e.parentElement.textContent.includes('Mode de paiement'))
  await act(async () => { mode.value = 'especes'; mode.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => sauvegarde.current.sauvegarder())
  expect(mock.insertions).toEqual([expect.objectContaining({ enterprise_id: 'e1', employee_id: 's1', salary_type: 'monthly', base_salary: 200000, hourly_rate: null, overtime_eligible: null, payment_frequency: null })])
})
it('refuse la création si la rémunération enregistrée manque', async () => {
  mock.absent = true; mock.salaireValide = false
  await act(async () => root.render(<ReglagesPaieFiche ref={sauvegarde} enterpriseId="e1" employeeId="s1" modeSalaire="monthly" modifiable />))
  await vi.waitFor(() => expect(host.textContent).toContain('Mode de paiement'))
  const mode = [...host.querySelectorAll('select')].find(e => e.parentElement.textContent.includes('Mode de paiement'))
  await act(async () => { mode.value = 'especes'; mode.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => sauvegarde.current.sauvegarder())
  expect(mock.insertions).toEqual([])
  expect(host.textContent).toContain('Enregistrez d’abord le mode et le montant')
})

it('signale un profil existant inactif sans tenter de le remplacer ni de le réactiver', async () => {
  mock.inactif = true
  await act(async () => root.render(<ReglagesPaieFiche ref={sauvegarde} enterpriseId="e1" employeeId="s1" modeSalaire="monthly" modifiable />))
  await vi.waitFor(() => expect(host.textContent).toContain('profil de paie inactif'))
  expect(host.textContent).not.toContain('Enregistrer les réglages de paie')
  expect(mock.insertions).toEqual([])
  expect(mock.modifications).toEqual([])
})

it('ne montre pas les anciennes mentions de mode et de date de paiement', async () => {
  await act(async () => root.render(<ReglagesPaieFiche ref={sauvegarde} enterpriseId="e1" employeeId="s1" modeSalaire="monthly" modeHistorique="virement" dateHistorique="2026-10-28" modifiable />))
  await vi.waitFor(() => expect(host.textContent).toContain('Mode de paiement'))
  expect(host.textContent).not.toContain('Ancienne mention de la fiche')
  expect(host.textContent).not.toContain('Ancienne date de paiement')
  expect(host.textContent).not.toContain('28/10/2026')
  expect(mock.modifications).toEqual([])
})
it('distingue le rythme de paiement de la base de rémunération sans réinterpréter la valeur historique', async () => {
  await act(async () => root.render(<ReglagesPaieFiche ref={sauvegarde} enterpriseId="e1" employeeId="s1" modeSalaire="hourly" modifiable />))
  await vi.waitFor(() => expect(host.textContent).toContain('Fréquence de paiement'))
  expect(host.textContent).toContain('distinct du salaire mensuel, horaire ou journalier')
  expect(host.textContent).toContain('Bimensuelle — sens à préciser')
  expect(host.querySelector('option[value="biweekly"]')).not.toBeNull()
  expect(mock.modifications).toEqual([])
})

it('copie seulement les réglages autorisés dans le brouillon, sans enregistrer ni copier les paiements', async () => {
  mock.profilsCopie = [{ employee_id: 's2', employees: { first_name: 'Awa', last_name: 'D', is_active: true }, transport_allowance: 5000, overtime_eligible: true, payment_method: 'cheque', base_salary: 999999 }]
  await act(async () => root.render(<ReglagesPaieFiche ref={sauvegarde} enterpriseId="e1" employeeId="s1" modifiable />))
  await vi.waitFor(() => expect(host.textContent).toContain('Mode de paiement'))
  await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Copier des réglages')).click())
  const source = [...host.querySelectorAll('select')].find(e => e.parentElement.textContent.includes('Salarié source'))
  await act(async () => { source.value = 's2'; source.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Copier dans le formulaire')).click())
  const mode = [...host.querySelectorAll('select')].find(e => e.parentElement.textContent.includes('Mode de paiement'))
  expect(mode.value).toBe('especes')
  expect(mock.modifications).toEqual([])
  await act(async () => sauvegarde.current.sauvegarder())
  expect(mock.modifications).toEqual([{ transport_allowance: 5000, overtime_eligible: true }])
})
