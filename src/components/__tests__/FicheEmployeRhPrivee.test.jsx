// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ access: { can_read: true, can_write: true, can_read_sensitive: true, can_write_sensitive: true, profile: null }, calls: [], updates: [], emp: null, docs: [], folders: [], docError: false, teams: [] , teamError: null, horaire: null, horaireError: null }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false }) }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../../lib/supabase', () => ({ supabase: {
  rpc: vi.fn((name, args) => {
    m.calls.push({ name, args })
    if (name === 'encheck_hr_profile_read') return Promise.resolve({ data: m.access, error: null })
    if (name === 'encheck_fiche_horaire_lire') return Promise.resolve({ data: m.horaire, error: m.horaireError })
    if (name === 'encheck_hr_vault_actor') return Promise.resolve({ data: 'admin-1', error: null })
    return Promise.resolve({ data: null, error: null })
  }),
  from: () => {
    const q = { select: () => q, eq: () => q, order: () => q, update: (payload) => { m.updates.push(payload); return q },
      maybeSingle: () => Promise.resolve({ data: m.emp, error: null }),
      then: resolve => Promise.resolve({ data: [], error: null }).then(resolve) }
    return q
  },
} }))
vi.mock('../../services/teamService', () => ({ getEmployeeTeams: vi.fn(async () => ({ data: m.teams, error: m.teamError })) }))
vi.mock('../../services/employeeHrDocuments', () => ({ listerDocumentsPourStatut: () => m.docError ? Promise.reject(new Error('forbidden')) : Promise.resolve(m.docs), listerDossiersRh: () => Promise.resolve(m.folders) }))
vi.mock('../equipes/EquipesVue', () => ({ default: function EquipesSimulees({ enterpriseId, employes }) {
  const [ouverte, ouvrir] = React.useState(false)
  return <div>ÉQUIPES {enterpriseId} {employes.length}<button onClick={() => ouvrir(true)}>Ouvrir équipe</button>{ouverte && <div className="eqm-voile"><button aria-label="Fermer" onClick={() => ouvrir(false)}>Fermer équipe</button></div>}</div>
} }))
vi.mock('../BadgeEmploye', () => ({ default: () => null }))
vi.mock('../organigramme/RattachementPanneau', () => ({ default: () => null }))
vi.mock('../organigramme/OrganigrammeModal', () => ({ default: () => null }))
vi.mock('../VerificationContrat', () => ({ default: () => null }))
vi.mock('../EnterpriseHrVaultModal', () => ({ default: ({ adminId, employees, onClose }) => <div>COFFRE {adminId} {employees[0]?.id}<button onClick={onClose}>Fermer coffre</button></div> }))
import FicheEmployeModal from '../FicheEmployeModal'
import { getEmployeeTeams } from '../../services/teamService'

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
  m.emp = employee; m.calls = []; m.updates = []; m.docs = []; m.folders = []; m.docError = false; m.teams = []; m.teamError = null; m.horaire = { enabled: true, assignments: [], models: [] }; m.horaireError = null; m.access = { can_read: true, can_write: true, can_read_sensitive: true, can_write_sensitive: true, profile: null }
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
  it('affiche les équipes officielles visibles sans déduire des horaires', async () => {
    m.teams = [{ team: { name: 'Atelier' } }, { team: { name: 'Soir' } }]
    await render(); await click('Poste & Contrat')
    expect(node.textContent).toContain('Atelier · Soir')
    expect(node.textContent).toContain('ne définit pas automatiquement les horaires')
    expect(button('Gérer les équipes')).toBeTruthy()
  })
  it('ignore la réponse tardive des équipes d’une fiche précédente', async () => {
    let terminerAncienneLecture
    vi.mocked(getEmployeeTeams).mockImplementationOnce(() => new Promise(resolve => { terminerAncienneLecture = resolve }))
      .mockImplementationOnce(async () => ({ data: [{ team: { name: 'Nouvelle équipe' } }], error: null }))
    const second = { ...employee, id: 'p2', first_name: 'Autre' }
    await render(); await click('Poste & Contrat')
    m.emp = second
    await act(async () => root.render(<FicheEmployeModal employee={second} entreprises={[enterprise]} onClose={vi.fn()} onSaved={vi.fn()} />))
    expect(node.textContent).toContain('Nouvelle équipe')
    await act(async () => terminerAncienneLecture({ data: [{ team: { name: 'Ancienne équipe' } }], error: null }))
    expect(node.textContent).not.toContain('Ancienne équipe')
    expect(node.textContent).toContain('Nouvelle équipe')
  })
  it('ne prétend pas que la personne est sans équipe en cas d’erreur', async () => {
    m.teamError = new Error('refus')
    await render(); await click('Poste & Contrat')
    expect(node.textContent).toContain('Les équipes ne sont pas disponibles')
    expect(node.textContent).not.toContain('Aucune équipe visible')
  })
  it('présente uniquement le résumé horaire chargé pour la personne et l’entreprise', async () => {
    m.horaire = { enabled: true, assignments: [{ is_active: true, use_custom_hours: true, custom_start_time: '09:00', custom_end_time: '18:00', custom_work_days: [1, 2], custom_has_break: false }], models: [] }
    await render(); await click('Poste & Contrat')
    expect(node.querySelector('.fiche-v2-planning-info').textContent).toContain('Horaire personnel habituel : Lun., Mar., 09:00–18:00')
    expect(m.calls.find(c => c.name === 'encheck_fiche_horaire_lire').args).toEqual({ p_enterprise: 'e1', p_employee: 'p1' })
  })
  it('distingue l’erreur de lecture d’une absence d’horaire', async () => {
    m.horaireError = new Error('refus'); m.horaire = null
    await render(); await click('Poste & Contrat')
    expect(node.querySelector('.fiche-v2-planning-info').textContent).toContain('Horaire habituel indisponible')
    expect(node.querySelector('.fiche-v2-planning-info').textContent).not.toContain('Aucun horaire')
  })
  it('ne présente pas un horaire supposé et ouvre le planning sans fermer la fiche', async () => {
    const onClose = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={onClose} onSaved={vi.fn()} />))
    await click('Poste & Contrat')
    const bloc = node.querySelector('.fiche-v2-planning-info')
    expect(bloc.textContent).toContain('Aucun horaire habituel confirmé')
    await click('Consulter le planning')
    expect(node.querySelector('[aria-label="Planning de la personne"]')).toBeTruthy()
    expect(node.querySelector('[aria-label="Planning de la personne"]').textContent).toContain('Aucun horaire habituel confirmé')
    expect(bloc.textContent).toContain('horaire habituel')
    expect(onClose).not.toHaveBeenCalled()
  })
  it('garde la saisie et recharge les résumés après fermeture des fenêtres', async () => {
    const onClose = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={onClose} />))
    await click('Poste & Contrat')
    const champ = node.querySelector('#contrat-type-poste')
    await act(async () => change(champ, 'CDD'))
    const lecturesAvant = m.calls.filter(c => c.name === 'encheck_fiche_horaire_lire').length
    await click('Gérer les équipes')
    expect(node.querySelector('[aria-label="Gestion des équipes officielles"]').textContent).toContain('ÉQUIPES e1')
    m.teams = [{ team: { name: 'Nouvelle équipe' } }]
    const fermer = node.querySelector('[aria-label="Fermer la fenêtre"]')
    await act(async () => fermer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(onClose).not.toHaveBeenCalled()
    expect(node.querySelector('[aria-label="Gestion des équipes officielles"]')).toBeNull()
    expect(champ.value).toBe('CDD')
    expect(node.textContent).toContain('Nouvelle équipe')
    expect(m.calls.filter(c => c.name === 'encheck_fiche_horaire_lire').length).toBeGreaterThan(lecturesAvant)
  })
  it('Échap ferme une fenêtre d’équipe avant sa fenêtre parente', async () => {
    const onClose = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={onClose} />))
    await click('Poste & Contrat'); await click('Gérer les équipes'); await click('Ouvrir équipe')
    const cible = node.querySelector('.eqm-voile button')
    await act(async () => cible.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(node.querySelector('.eqm-voile')).toBeNull()
    expect(node.querySelector('[aria-label="Gestion des équipes officielles"]')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })
  it('respecte un refus serveur de lecture du planning dans la fenêtre', async () => {
    m.horaireError = new Error('refus'); m.horaire = null
    await render(); await click('Poste & Contrat'); await click('Consulter le planning')
    const fenetre = node.querySelector('[aria-label="Planning de la personne"]')
    expect(fenetre.textContent).toContain('Planning indisponible avec ce compte')
    expect(fenetre.textContent).not.toContain('Aucun modèle visible')
  })
  it('ne propose pas la gestion des équipes en lecture seule', async () => {
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} canEdit={false} onClose={vi.fn()} />))
    await click('Poste & Contrat')
    expect(button('Gérer les équipes')).toBeFalsy()
  })
  it('demande d’abord l’enregistrement de la personne avant de consulter le planning', async () => {
    await act(async () => root.render(<FicheEmployeModal mode="create" entreprises={[enterprise]} defaultEnterpriseId="e1" onClose={vi.fn()} onSaved={vi.fn()} />))
    await click('Poste & Contrat')
    const bloc = node.querySelector('.fiche-v2-planning-info')
    expect(bloc.textContent).toContain('Enregistrez d’abord la personne')
    expect(bloc.querySelector('a')).toBeNull()
  })
  it('ne choisit pas de CDI par défaut lors de la création', async () => {
    await act(async () => root.render(<FicheEmployeModal mode="create" entreprises={[enterprise]} defaultEnterpriseId="e1" onClose={vi.fn()} onSaved={vi.fn()} />))
    await click('Poste & Contrat')
    expect(node.querySelector('#contrat-type-poste').value).toBe('')
  })
  it('ne présélectionne aucune situation et permet de cocher et décocher indépendamment', async () => {
    await act(async () => root.render(<FicheEmployeModal mode="create" entreprises={[enterprise]} defaultEnterpriseId="e1" onClose={vi.fn()} onSaved={vi.fn()} />))
    await click('Poste & Contrat')
    const cases = [...node.querySelectorAll('.fiche-v2-situations-liste input[type="checkbox"]')]
    expect(cases).toHaveLength(6)
    expect(cases.every(caseSituation => !caseSituation.checked)).toBe(true)
    await act(async () => { cases[0].click(); cases[3].click() })
    expect(cases[0].checked).toBe(true)
    expect(cases[3].checked).toBe(true)
    expect(cases[0].closest('label').classList.contains('is-selected')).toBe(true)
    await act(async () => cases[0].click())
    expect(cases[0].checked).toBe(false)
    expect(cases[3].checked).toBe(true)
    expect(cases[0].closest('label').classList.contains('is-selected')).toBe(false)
    expect(node.querySelector('#rh-situation-autre')).toBeNull()
    await act(async () => cases[5].click())
    expect(node.querySelector('#rh-situation-autre')).not.toBeNull()
    await act(async () => cases[5].click())
    expect(node.querySelector('#rh-situation-autre')).toBeNull()
  })
  it('enregistre les situations multiples et les précisions, sans confondre classification et contrat', async () => {
    await render(); await click('Poste & Contrat')
    const situation = text => [...node.querySelectorAll('.fiche-v2-situations label')].find(x => x.textContent.trim() === text).querySelector('input')
    await act(async () => { situation('Étudiant').click(); situation('Salarié').click(); situation('Autre').click() })
    await act(async () => change(node.querySelector('#rh-situation-autre'), 'Volontaire'))
    await act(async () => change(node.querySelector('#rh-modalite'), 'autre'))
    await act(async () => change(node.querySelector('#rh-modalite-autre'), 'Horaires variables'))
    await act(async () => change(node.querySelector('#contrat-type-poste'), 'Autre'))
    await act(async () => change(node.querySelector('#contrat-precision-poste'), 'Convention de mission'))
    await click('Enregistrer')
    const profile = m.calls.find(c => c.name === 'encheck_hr_profile_save').args.p_profile
    expect(m.updates.some(payload => payload.contract_type === 'Autre')).toBe(true)
    expect(profile).toMatchObject({ situations_professionnelles: ['etudiant', 'salarie', 'autre'], situation_professionnelle_autre: 'Volontaire', modalite_travail: 'autre', modalite_travail_autre: 'Horaires variables', contrat_autre_precision: 'Convention de mission' })
  })
  it('recharge situations et modalité et garde les valeurs historiques du contrat', async () => {
    m.emp = { ...employee, contract_type: 'Convention ancienne', classification: 'stagiaire' }
    m.access.profile = { situations_professionnelles: ['etudiant', 'salarie'], modalite_travail: 'partiel' }
    await act(async () => root.render(<FicheEmployeModal employee={m.emp} entreprises={[enterprise]} onClose={vi.fn()} onSaved={vi.fn()} />))
    await click('Poste & Contrat')
    expect(node.querySelector('#contrat-type-poste').value).toBe('Convention ancienne')
    expect(node.querySelector('#rh-modalite').value).toBe('partiel')
    expect([...node.querySelectorAll('.fiche-v2-situations label')].find(x => x.textContent.trim() === 'Étudiant').querySelector('input').checked).toBe(true)
    expect([...node.querySelectorAll('select')].some(el => el.value === 'stagiaire')).toBe(true)
  })
  it('synchronise les deux présentations du contrat et le temps partiel BJ', async () => {
    await render(); await click('Poste & Contrat')
    const stage = [...node.querySelector('#contrat-type-poste').options].find(x => x.value === 'Stage')
    expect(stage.textContent).toBe('Convention de stage')
    await act(async () => change(node.querySelector('#contrat-type-poste'), 'Stage'))
    await act(async () => change(node.querySelector('#rh-modalite'), 'partiel'))
    await click('Légal BJ — Emploi & Contrat')
    expect(node.querySelector('#contrat-type-legal').value).toBe('Stage')
    const tempsPartiel = [...node.querySelectorAll('select')].find(el => [...el.options].some(o => o.textContent === 'Temps partiel'))
    expect(tempsPartiel.value).toBe('oui')
  })
  it('ne sauvegarde pas un contrat autre sans précision', async () => {
    await render(); await click('Poste & Contrat')
    await act(async () => change(node.querySelector('#contrat-type-poste'), 'Autre'))
    await click('Enregistrer')
    expect(m.updates).toHaveLength(0)
    expect(m.calls.some(c => c.name === 'encheck_hr_profile_save')).toBe(false)
  })
  it('interdit la saisie des nouvelles informations sans écriture RH', async () => {
    m.access = { can_read: true, can_write: false, profile: { situations_professionnelles: ['etudiant'], modalite_travail: 'partiel' } }
    await render(); await click('Poste & Contrat')
    expect(node.querySelector('#rh-modalite').disabled).toBe(true)
    expect(node.querySelector('.fiche-v2-situations').disabled).toBe(true)
    expect([...node.querySelector('#contrat-type-poste').options].find(o => o.value === 'Autre').disabled).toBe(true)
  })
  it('recharge les informations et langues déjà enregistrées', async () => {
    m.access = { can_read: true, can_write: true, can_read_sensitive: true, can_write_sensitive: true, profile: { handicap: 'non', langues: [{ nom: 'Yoruba', niveau: 'avance' }], competences: ['Gestion de projet'] } }
    await render(); await click('État civil & CNPS')
    expect(node.querySelector('#rh-handicap').value).toBe('non')
    await click('Compétences & Carrière')
    expect(node.querySelector('[aria-label="Langue 1"]').value).toBe('Yoruba')
    expect(node.querySelector('[aria-label="Niveau de la langue 1"]').value).toBe('avance')
    expect(node.textContent).toContain('Gestion de projet')
  })
  it('maintient la complétude visible sans accès au profil RH', async () => {
    m.access = { can_read: false, can_write: false }
    await render(); await click('Complétude & Pré-paie')
    expect(node.textContent).toContain('Taux de complétude du dossier')
    expect(node.textContent).toContain('Champs à compléter')
    await click('Compétences & Carrière')
    expect(node.textContent).toContain('Langues parlées')
    expect(node.querySelector('input[placeholder="Information indisponible"]').disabled).toBe(true)
  })
  it('affiche les champs autorisés mais protège le handicap pour un manager', async () => {
    m.access = { can_read: true, can_write: true, can_read_sensitive: false, can_write_sensitive: false, profile: { langues: [{ nom: 'Fon', niveau: 'courant' }] } }
    await render(); await click('État civil & CNPS')
    expect(node.querySelector('#rh-handicap').disabled).toBe(true)
    expect(node.querySelector('#rh-passeport').disabled).toBe(false)
    expect(node.querySelector('#rh-visa')).not.toBeNull()
    expect(node.querySelector('#rh-permis-travail')).not.toBeNull()
    await act(async () => change(node.querySelector('#rh-resident'), 'oui'))
    await act(async () => change(node.querySelector('#rh-passeport'), 'PASS123'))
    await act(async () => change(node.querySelector('#rh-visa'), 'VISA123'))
    await act(async () => change(node.querySelector('#rh-permis-travail'), 'PERMIS123'))
    await click('Poste & Contrat')
    expect(node.querySelector('#rh-distance')).not.toBeNull()
    expect(node.querySelector('#rh-depart')).not.toBeNull()
    await act(async () => change(node.querySelector('#rh-distance'), '12.5'))
    await act(async () => change(node.querySelector('#rh-depart'), 'Mobilité'))
    await click('Compétences & Carrière')
    expect(node.querySelector('[aria-label="Langue 1"]').value).toBe('Fon')
    await act(async () => change(node.querySelector('[aria-label="Langue 1"]'), 'Yoruba'))
    await click('Enregistrer')
    const profile = m.calls.find(c => c.name === 'encheck_hr_profile_save').args.p_profile
    expect(profile).not.toHaveProperty('handicap')
    expect(profile).toMatchObject({ non_resident: 'oui', passport_number: 'PASS123', visa_number: 'VISA123', work_permit_number: 'PERMIS123', distance_travail: '12.5', raison_depart: 'Mobilité' })
  })
  it('met à jour les statuts depuis le coffre existant sans boutons de dépôt en double', async () => {
    m.folders = [{ id: 'visa', enterprise_id: 'e1', name: 'Visa' }]
    m.docs = [{ id: 'd', enterprise_id: 'e1', employee_id: 'p1', folder_id: 'visa', category: 'identity', file_path: 'private/d', is_archived: false }]
    await render(); await click('Documents')
    const card = text => [...node.querySelectorAll('.fiche-v2-doc-section')].find(el => el.textContent.includes(text))
    expect(card('Visa').textContent).toContain('Document classé dans le coffre')
    expect(card('Permis de conduire').textContent).toContain('Aucun document classé')
    expect(button('Déposer :')).toBeUndefined()
    await click('Ouvrir le coffre-fort')
    expect(node.textContent).toContain('COFFRE admin-1 p1')
    m.docs = []
    await click('Fermer coffre')
    expect(card('Visa').textContent).toContain('Aucun document classé')
  })
  it('ne prétend pas qu’un document est absent quand le coffre est inaccessible', async () => {
    m.docError = true
    await render(); await click('Documents')
    expect(node.textContent).toContain('Vérification indisponible')
    expect(node.textContent).not.toContain('Aucun document classé')
  })
})
