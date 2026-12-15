// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ access: { can_read: true, can_write: true, profile: null }, calls: [], emp: null }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false }) }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../../lib/supabase', () => ({ supabase: {
  rpc: vi.fn((name, args) => {
    m.calls.push({ name, args })
    if (name === 'encheck_hr_profile_read') return Promise.resolve({ data: m.access, error: null })
    if (name === 'encheck_hr_vault_actor') return Promise.resolve({ data: 'admin-1', error: null })
    return Promise.resolve({ data: null, error: null })
  }),
  from: () => {
    const q = { select: () => q, eq: () => q, order: () => q, update: () => q,
      maybeSingle: () => Promise.resolve({ data: m.emp, error: null }),
      then: resolve => Promise.resolve({ data: [], error: null }).then(resolve) }
    return q
  },
} }))
vi.mock('../BadgeEmploye', () => ({ default: () => null }))
vi.mock('../organigramme/RattachementPanneau', () => ({ default: () => null }))
vi.mock('../organigramme/OrganigrammeModal', () => ({ default: () => null }))
vi.mock('../VerificationContrat', () => ({ default: () => null }))
vi.mock('../EnterpriseHrVaultModal', () => ({ default: ({ initialFolderName, adminId, employees }) => <div>COFFRE {initialFolderName} {adminId} {employees[0]?.id}</div> }))
import FicheEmployeModal from '../FicheEmployeModal'

let node, root
const enterprise = { id: 'e1', name: 'Entreprise', country_code: 'BJ' }
const employee = { id: 'p1', enterprise_id: 'e1', first_name: 'Awa', last_name: 'TEST', gender: 'F', matricule: 'E001', contract_type: 'CDI', hire_date: '2020-01-01', enterprises: enterprise }
const button = (text) => [...node.querySelectorAll('button')].find(x => x.textContent.includes(text))
const click = async text => { const el = button(text); expect(el).toBeTruthy(); await act(async () => el.click()) }
function change(el, value) {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  m.emp = employee; m.calls = []; m.access = { can_read: true, can_write: true, profile: null }
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove() })
async function render() { await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={vi.fn()} onSaved={vi.fn()} />)) }

describe('fiche salarié : données RH confidentielles', () => {
  it('enregistre les langues, les compétences et le handicap dans le profil privé', async () => {
    await render()
    await click('État civil & CNPS')
    await act(async () => change(node.querySelector('#rh-handicap'), 'oui'))
    await click('Compétences & Carrière')
    await click('Ajouter une langue')
    await act(async () => change(node.querySelector('[aria-label="Langue 1"]'), 'Fon'))
    await act(async () => change(node.querySelector('[aria-label="Niveau de la langue 1"]'), 'courant'))
    await click('Gestion de projet') // bouton de compétence ou de formation
    await click('Enregistrer')
    const save = m.calls.find(c => c.name === 'encheck_hr_profile_save')
    expect(save?.args.p_employee).toBe('p1')
    expect(save.args.p_profile.handicap).toBe('oui')
    expect(save.args.p_profile.competences).toContain('Gestion de projet')
    expect(save.args.p_profile.langues).toEqual([{ nom: 'Fon', niveau: 'courant' }])
  })
  it('recharge les informations et langues déjà enregistrées', async () => {
    m.access = { can_read: true, can_write: true, profile: { handicap: 'non', langues: [{ nom: 'Yoruba', niveau: 'avance' }], competences: ['Gestion de projet'] } }
    await render(); await click('État civil & CNPS')
    expect(node.querySelector('#rh-handicap').value).toBe('non')
    await click('Compétences & Carrière')
    expect(node.querySelector('[aria-label="Langue 1"]').value).toBe('Yoruba')
    expect(node.querySelector('[aria-label="Niveau de la langue 1"]').value).toBe('avance')
    expect(node.textContent).toContain('Gestion de projet')
  })
  it('ne montre pas les données sensibles sans autorisation', async () => {
    m.access = { can_read: false, can_write: false }
    await render(); await click('État civil & CNPS')
    expect(node.querySelector('#rh-handicap')).toBeNull()
    expect(node.textContent).toContain('réservées aux administrateurs autorisés')
  })
  it('ouvre le coffre du salarié avec la bonne identité administrateur et le bon dossier', async () => {
    await render(); await click('Documents'); await click('Déposer : Permis de conduire')
    expect(node.textContent).toContain('COFFRE Permis de conduire admin-1 p1')
  })
})
