// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ access: { can_read: true, can_write: true, can_read_sensitive: true, can_write_sensitive: true, profile: null }, calls: [], updates: [], filters: [], selects: [], errors: [], successes: [], writeResult: true, legalWriteResult: true, emp: null, referenceRead: null, employeeReadError: null, enterpriseReadError: null, enterpriseRead: null, protectionError: null, docs: [], folders: [], docError: false, teams: [], teamError: null, horaire: null, horaireError: null, catalogError: null, inserted: [], profilPaie: null, profilPaieError: null, profilWriteResult: true }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false }) }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(msg => m.successes.push(msg)), error: vi.fn(msg => m.errors.push(msg)) } }))
vi.mock('../../lib/supabase', () => ({ supabase: {
  rpc: vi.fn((name, args) => {
    m.calls.push({ name, args })
    if (name === 'encheck_hr_profile_read') return Promise.resolve({ data: m.access, error: null })
    if (name === 'encheck_fiche_horaire_lire') return Promise.resolve({ data: m.horaire, error: m.horaireError })
    if (name === 'encheck_fiche_planning_catalogue') return Promise.resolve({ data: m.catalogError ? null : { models: m.horaire?.models || [], assignment: null, can_create: true, can_update: true }, error: m.catalogError })
    if (name === 'encheck_hr_vault_actor') return Promise.resolve({ data: 'admin-1', error: null })
    if (name === 'encheck_planning_protections_lire') return Promise.resolve({ data: m.protectionError ? null : {
      complet: true, verrous_periode_supportes: true, entreprise_id: args.p_enterprise,
      employee_id: args.p_employee, du: args.p_du, au: args.p_au,
      jours: [{ date: args.p_du, etat: 'libre', niveau: 'bleu', verrous_periode: [], peut_verrouiller: true, peut_deverrouiller: true, instantane: null }],
    }, error: m.protectionError })
    if (name === 'encheck_horaire_exception_datee_lire') return Promise.resolve({ data: {
      complet: true, du: args.p_du, au: args.p_au, nombre_exceptions: 0,
      jours: [{ date: args.p_du, statut: 'absent', revision: 0 }],
    }, error: null })
    if (name === 'encheck_planning_exception_historique_lire') return Promise.resolve({ data: {
      complet: true, du: args.p_du, au: args.p_au, historique: [],
    }, error: null })
    if (name === 'encheck_planning_exceptions_datees_v1_preparer') return Promise.resolve({ data: {
      protection_active: true, complet: true, entreprise_id: args.p_enterprise, employee_id: args.p_employee,
      aujourdhui: m.dateActuelle, delai_jours: '7',
      jours: [{ date: args.p_dates[0], autorise: true, motif_requis: false, bulletin_protege: false, raison: null }],
    }, error: null })
    if (name === 'encheck_planning_exceptions_datees_v1_enregistrer') return Promise.resolve({ data: {
      enregistre: true, jours: args.p_jours.map(jour => ({ date: jour.date, revision: jour.revision_attendue + 1 })),
    }, error: null })
    return Promise.resolve({ data: null, error: null })
  }),
  from: table => {
    let updated = false
    let legal = false
    let selection = ''
    const q = { select: value => { selection = value || ''; m.selects.push(selection); return q }, eq: (k, v) => { if (updated) m.filters.push([k, v]); return q }, is: (k, v) => { if (updated) m.filters.push([k, v]); return q }, order: () => q, lte: () => q, gte: () => q, insert: payload => { m.inserted.push(payload); return q }, single: () => Promise.resolve({ data: { id: 'p-new' }, error: null }), update: payload => { updated = true; legal = Object.hasOwn(payload, 'lieu_travail') && !Object.hasOwn(payload, 'first_name'); m.updates.push(payload); return q },
      maybeSingle: () => Promise.resolve({
        data: updated
          ? ((table === 'employee_payroll_profiles' ? m.profilWriteResult : legal ? m.legalWriteResult : m.writeResult) ? { id: 'p1' } : null)
          : table === 'enterprises' ? m.enterpriseRead
            : table === 'employee_payroll_profiles' ? m.profilPaie
            : selection === 'id, hire_date, date_depart_effectif, cnps_number' ? (m.referenceRead || m.emp) : m.emp,
        error: updated ? null : table === 'enterprises' ? m.enterpriseReadError : table === 'employee_payroll_profiles' ? m.profilPaieError : m.employeeReadError,
      }),
      then: resolve => Promise.resolve({ data: table === 'enterprises' && m.enterpriseRead ? [m.enterpriseRead] : [], error: null }).then(resolve) }
    return q
  },
} }))
vi.mock('../../services/teamService', () => ({ getEmployeeTeams: vi.fn(async () => ({ data: m.teams, error: m.teamError })), getTeams: vi.fn(async () => ({ data: [], error: null })), addTeamMembers: vi.fn(async () => ({ data: [], error: null })) }))
vi.mock('../../services/employeeHrDocuments', () => ({ listerDocumentsPourStatut: () => m.docError ? Promise.reject(new Error('forbidden')) : Promise.resolve(m.docs), listerDossiersRh: () => Promise.resolve(m.folders) }))
vi.mock('../equipes/EquipesVue', () => ({ default: function EquipesSimulees({ enterpriseId, employes }) {
  const [ouverte, ouvrir] = React.useState(false)
  return <div>ÉQUIPES {enterpriseId} {employes.length}<button onClick={() => ouvrir(true)}>Ouvrir équipe</button>{ouverte && <div className="eqm-voile"><button aria-label="Fermer" onClick={() => ouvrir(false)}>Fermer équipe</button></div>}</div>
} }))
vi.mock('../../pages/AccidentsTravail', () => ({ default: ({ entrepriseInitiale, salarieInitial, onClose }) => <div role="dialog" aria-label="Accident">Accident {entrepriseInitiale} {salarieInitial}<button onClick={onClose}>Fermer accident</button></div> }))
vi.mock('../BadgeEmploye', () => ({ default: () => null }))
vi.mock('../organigramme/RattachementPanneau', () => ({ default: () => null }))
vi.mock('../organigramme/OrganigrammeModal', () => ({ default: () => null }))
vi.mock('../VerificationContrat', () => ({ default: () => null }))
vi.mock('../EnterpriseHrVaultModal', () => ({ default: ({ adminId, employees, onClose }) => <div>COFFRE {adminId} {employees[0]?.id}<button onClick={onClose}>Fermer coffre</button></div> }))
import FicheEmployeModal from '../FicheEmployeModal'
import { getEmployeeTeams, getTeams, addTeamMembers } from '../../services/teamService'
import toast from 'react-hot-toast'

let node, root
const enterprise = { id: 'e1', name: 'Entreprise', country_code: 'BJ', timezone: 'Africa/Porto-Novo' }
const employee = { id: 'p1', enterprise_id: 'e1', first_name: 'Awa', last_name: 'TEST', gender: 'F', matricule: 'E001', contract_type: 'CDI', hire_date: '2020-01-01', date_depart_effectif: null, cnps_number: null, enterprises: enterprise }
const dateBureau = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Porto-Novo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const valeurs = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${valeurs.year}-${valeurs.month}-${valeurs.day}`
}
const button = (text) => [...node.querySelectorAll('button')].find(x => x.textContent.includes(text))
const click = async text => { const el = button(text); expect(el).toBeTruthy(); await act(async () => el.click()) }
const ouvrirPlanning = async () => { await click('Gérer le planning'); expect(node.querySelector('.sk-gestion-planning-feuille')).toBeTruthy(); await click('Ouvrir') }
function change(el, value) {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  m.emp = employee; m.profilWriteResult = true; m.profilPaie = { id: 'profil-inactif', is_active: false }; m.profilPaieError = null; m.referenceRead = null; m.employeeReadError = null; m.enterpriseReadError = null; m.enterpriseRead = enterprise; m.protectionError = null; m.dateActuelle = dateBureau(); m.calls = []; m.updates = []; m.inserted = []; m.filters = []; m.selects = []; m.errors = []; m.successes = []; m.writeResult = true; m.legalWriteResult = true; m.docs = []; m.folders = []; m.docError = false; m.teams = []; m.teamError = null; m.horaire = { enabled: true, assignments: [], models: [] }; m.horaireError = null; m.catalogError = null; m.access = { can_read: true, can_write: true, can_read_sensitive: true, can_write_sensitive: true, profile: null }
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); localStorage.removeItem('admin'); vi.restoreAllMocks(); vi.unstubAllGlobals() })
async function render() { await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={vi.fn()} onSaved={vi.fn()} />)) }

describe('accès ciblé depuis le registre', () => {
  it.each([['BJ', 'N° CNSS'], ['CG', 'N° CNPS / Sécurité sociale']])('ouvre le numéro social dans le bon onglet pour %s', async (pays, label) => {
    const ent = { ...enterprise, country_code: pays }
    m.enterpriseRead = ent
    m.emp = { ...employee, enterprises: ent }
    await act(async () => root.render(<FicheEmployeModal employee={m.emp} champInitial="cnps_number" entreprises={[ent]} onClose={vi.fn()} onSaved={vi.fn()} />))
    expect(node.textContent).toContain(label)
    expect(node.querySelector('[role="tab"][aria-selected="true"]').textContent).toContain(pays === 'BJ' ? 'Rémunération' : 'État civil')
  })
  it('ouvre le type de contrat dans Poste & Contrat', async () => {
    await act(async () => root.render(<FicheEmployeModal employee={employee} champInitial="contract_type" entreprises={[enterprise]} onClose={vi.fn()} onSaved={vi.fn()} />))
    expect(node.querySelector('[role="tab"][aria-selected="true"]').textContent).toContain('Poste & Contrat')
    expect(node.querySelector('#contrat-type-poste')).toBeTruthy()
  })
})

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
  it('ne présente pas un horaire supposé, limite le hub au collaborateur et ouvre son planning sans fermer la fiche', async () => {
    const onClose = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={onClose} onSaved={vi.fn()} />))
    await click('Poste & Contrat')
    const bloc = node.querySelector('.fiche-v2-planning-info')
    expect(bloc.textContent).toContain('Aucun horaire habituel confirmé')
    await click('Gérer le planning')
    const hub = node.querySelector('.sk-gestion-planning-feuille')
    expect(hub).toBeTruthy()
    expect(hub.querySelectorAll('[data-scope]')).toHaveLength(2)
    expect(hub.querySelector('[data-scope="collaborateur"]').getAttribute('aria-checked')).toBe('true')
    expect(hub.querySelector('[data-scope="date"]')).toBeTruthy()
    expect(hub.textContent).toContain('Collaborateur déjà sélectionné : Awa TEST')
    await act(async () => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(node.querySelector('.sk-gestion-planning-feuille')).toBeNull()
    expect(node.querySelector('.fiche-v2-modal')).toBeTruthy()
    await ouvrirPlanning()
    expect(node.querySelector('[aria-label="Ajuster le planning du collaborateur"]')).toBeTruthy()
    expect(node.querySelector('#fiche-mode-horaire').value).toBe('')
    expect(bloc.textContent).toContain('horaire habituel')
    expect(onClose).not.toHaveBeenCalled()
  })
  it('crée depuis la fiche une exception sur une date sans toucher à l’horaire récurrent', async () => {
    const onClose = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={onClose} onSaved={vi.fn()} />))
    await click('Poste & Contrat')
    await click('Gérer le planning')
    await act(async () => node.querySelector('[data-scope="date"]').click())
    const date = node.querySelector('#gestion-planning-date')
    expect(date).toBeTruthy()
    expect(button('Ouvrir').disabled).toBe(true)
    await act(async () => change(date, m.dateActuelle))
    expect(button('Ouvrir').disabled).toBe(false)
    await click('Ouvrir')

    await act(async () => { for (let index = 0; index < 20; index += 1) await Promise.resolve() })
    expect(node.querySelector('#exception-etat')).toBeTruthy()
    expect(node.querySelector('.sk-date-portee-option.is-active').textContent).toContain('Cette date uniquement')
    expect(node.querySelector('#exception-etat').disabled).toBe(false)
    await act(async () => change(node.querySelector('#exception-etat'), 'travail'))
    const heures = node.querySelectorAll('.sk-modal-box input[type="time"]')
    await act(async () => { change(heures[0], '09:00'); change(heures[1], '17:00') })
    await click('Enregistrer cette date')

    const ecriture = m.calls.find(call => call.name === 'encheck_planning_exceptions_datees_v1_enregistrer')
    expect(ecriture.args).toMatchObject({
      p_enterprise: 'e1', p_employee: 'p1', p_jours: [{ date: m.dateActuelle, revision_attendue: 0, etat: 'travail', horaire: { debut: '09:00', fin: '17:00', pause: false } }],
      p_motif: null, p_confirmation: false,
    })
    expect(m.calls.some(call => call.name === 'encheck_fiche_planning_affecter')).toBe(false)
    expect(onClose).not.toHaveBeenCalled()
    expect(node.querySelector('.fiche-v2-modal')).toBeTruthy()
  })
  it('bloque une exception datée quand la lecture des protections de paie échoue', async () => {
    m.protectionError = { code: 'XX000', message: 'Lecture des protections indisponible' }
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={vi.fn()} onSaved={vi.fn()} />))
    await click('Poste & Contrat')
    await click('Gérer le planning')
    await act(async () => node.querySelector('[data-scope="date"]').click())
    await act(async () => change(node.querySelector('#gestion-planning-date'), m.dateActuelle))
    await click('Ouvrir')
    await act(async () => { for (let index = 0; index < 20; index += 1) await Promise.resolve() })

    expect(node.textContent).toContain('Protection indisponible')
    expect(node.textContent).toContain('Les modifications restent bloquées')
    expect(button('Enregistrer cette date').disabled).toBe(true)
    expect(m.calls.some(call => call.name === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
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
    m.horaireError = new Error('refus'); m.catalogError = new Error('refus'); m.horaire = null
    await render(); await click('Poste & Contrat'); await ouvrirPlanning()
    const fenetre = node.querySelector('[aria-label="Planning de la personne"]')
    expect(fenetre.textContent).toContain('Planning indisponible avec ce compte')
    expect(fenetre.textContent).not.toContain('Aucun modèle visible')
  })
  it('ne propose pas la gestion des équipes en lecture seule', async () => {
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} canEdit={false} onClose={vi.fn()} />))
    await click('Poste & Contrat')
    expect(button('Gérer les équipes').disabled).toBe(true)
  })
  it('permet de préparer les horaires avant la création de la personne', async () => {
    await act(async () => root.render(<FicheEmployeModal mode="create" entreprises={[enterprise]} defaultEnterpriseId="e1" onClose={vi.fn()} onSaved={vi.fn()} />))
    await click('Poste & Contrat')
    const bloc = node.querySelector('.fiche-v2-planning-info')
    expect(bloc.textContent).toContain('Définissez les horaires maintenant')
    await click('Gérer le planning')
    expect(node.querySelector('#gestion-planning-employe')).toBeNull()
    expect(button('Ouvrir').disabled).toBe(false)
    await click('Ouvrir')
    await act(async () => change(node.querySelector('#fiche-mode-horaire'), 'personnel'))
    const inputs = node.querySelectorAll('[aria-label="Ajuster le planning du collaborateur"] input[type="time"]')
    await act(async () => { change(inputs[0], '09:00'); change(inputs[1], '17:00') })
    const modal = node.querySelector('[aria-label="Ajuster le planning du collaborateur"]')
    await act(async () => [...modal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Lun').click())
    await act(async () => [...modal.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer')).click())
    expect(node.textContent).toContain('Choix d’horaires prêt à être enregistré avec la fiche')
    expect(m.calls.some(c => c.name === 'encheck_fiche_planning_affecter')).toBe(false)
    await ouvrirPlanning()
    expect(node.querySelector('#fiche-mode-horaire').value).toBe('personnel')
    expect(node.querySelector('[aria-label="Ajuster le planning du collaborateur"] input[type="time"]').value).toBe('09:00')
  })
  it('attribue le modèle choisi sans fermer ni enregistrer la fiche', async () => {
    m.horaire.models = [{ id: 'm1', enterprise_id: 'e1', name: 'Matin', start_time: '08:00', end_time: '16:00', is_active: true }]
    const onClose = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={onClose} />))
    await click('Poste & Contrat'); await ouvrirPlanning()
    await act(async () => change(node.querySelector('#fiche-mode-horaire'), 'modele'))
    const modal = node.querySelector('[aria-label="Ajuster le planning du collaborateur"]')
    const choix = [...modal.querySelectorAll('select')].find(el => [...el.options].some(o => o.value === 'm1'))
    await act(async () => change(choix, 'm1'))
    await act(async () => [...modal.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer')).click())
    expect(m.calls.find(c => c.name === 'encheck_fiche_planning_affecter')?.args).toMatchObject({ p_enterprise: 'e1', p_employee: 'p1', p_mode: 'modele', p_modele: 'm1' })
    expect(onClose).not.toHaveBeenCalled()
  })
  it('applique les choix en attente à la personne créée, pas avant', async () => {
    vi.stubGlobal('crypto', { subtle: { digest: async () => new Uint8Array([1, 2]).buffer } })
    localStorage.setItem('admin', JSON.stringify({ role: 'super_admin' }))
    vi.mocked(getTeams).mockResolvedValue({ data: [{ id: 't1', name: 'Atelier' }], error: null })
    const close = vi.fn()
    m.horaire.models = [{ id: 'm1', enterprise_id: 'e1', name: 'Matin', start_time: '08:00', end_time: '16:00', is_active: true }]
    await act(async () => root.render(<FicheEmployeModal mode="create" entreprises={[enterprise]} defaultEnterpriseId="e1" onClose={close} />))
    await act(async () => { change(node.querySelector('[placeholder="Ex: Hippo"]'), 'Awa'); change(node.querySelector('[placeholder="Ex: BIYOKILA"]'), 'Test'); change(node.querySelector('input[type="password"]'), '1234') })
    await click('État civil & CNPS')
    const genre = [...node.querySelectorAll('select')].find(el => [...el.options].some(o => o.value === 'F'))
    await act(async () => change(genre, 'F'))
    await click('Poste & Contrat')
    await act(async () => change(node.querySelector('#contrat-type-poste'), 'CDI'))
    await ouvrirPlanning()
    await act(async () => change(node.querySelector('#fiche-mode-horaire'), 'modele'))
    let modal = node.querySelector('[aria-label="Ajuster le planning du collaborateur"]')
    await act(async () => change([...modal.querySelectorAll('select')].find(el => [...el.options].some(o => o.value === 'm1')), 'm1'))
    await act(async () => [...modal.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer')).click())
    await click('Gérer les équipes')
    const equipe = [...node.querySelectorAll('.fiche-equipes-brouillon label')].find(el => el.textContent.includes('Atelier')).querySelector('input')
    await act(async () => equipe.click())
    await act(async () => node.querySelector('[aria-label="Fermer la fenêtre"]').click())
    expect(m.calls.some(c => c.name === 'encheck_fiche_planning_affecter')).toBe(false)
    expect(addTeamMembers).not.toHaveBeenCalled()
    await click('Enregistrer')
    expect(m.inserted.length).toBe(1)
    expect(m.calls.find(c => c.name === 'encheck_fiche_planning_affecter')?.args).toMatchObject({ p_employee: 'p-new', p_modele: 'm1' })
    expect(addTeamMembers).toHaveBeenCalledWith('t1', ['p-new'])
    expect(close).toHaveBeenCalled()
  })
  it('signale une attribution d’équipe échouée sans recréer la personne', async () => {
    vi.stubGlobal('crypto', { subtle: { digest: async () => new Uint8Array([1, 2]).buffer } })
    localStorage.setItem('admin', JSON.stringify({ role: 'super_admin' }))
    vi.mocked(getTeams).mockResolvedValue({ data: [{ id: 't1', name: 'Atelier' }], error: null })
    vi.mocked(addTeamMembers).mockResolvedValueOnce({ data: null, error: new Error('refus') })
    const close = vi.fn()
    await act(async () => root.render(<FicheEmployeModal mode="create" entreprises={[enterprise]} defaultEnterpriseId="e1" onClose={close} />))
    await act(async () => { change(node.querySelector('[placeholder="Ex: Hippo"]'), 'Awa'); change(node.querySelector('[placeholder="Ex: BIYOKILA"]'), 'Test'); change(node.querySelector('input[type="password"]'), '1234') })
    await click('État civil & CNPS')
    await act(async () => change([...node.querySelectorAll('select')].find(el => [...el.options].some(o => o.value === 'F')), 'F'))
    await click('Poste & Contrat')
    await act(async () => change(node.querySelector('#contrat-type-poste'), 'CDI'))
    await click('Gérer les équipes')
    await act(async () => node.querySelector('.fiche-equipes-brouillon input').click())
    await act(async () => node.querySelector('[aria-label="Fermer la fenêtre"]').click())
    await click('Enregistrer')
    expect(m.inserted).toHaveLength(1)
    expect(addTeamMembers).toHaveBeenCalledWith('t1', ['p-new'])
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('La fiche est créée, mais une équipe'), expect.any(Object))
    expect(close).toHaveBeenCalled()
  })
  it('ne permet pas de modifier le planning depuis une fiche en lecture seule', async () => {
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} canEdit={false} onClose={vi.fn()} />))
    await click('Poste & Contrat'); await ouvrirPlanning()
    expect(node.querySelector('[aria-label="Planning de la personne"]').textContent).toContain('Vous ne disposez pas du droit')
    expect(node.querySelector('#fiche-mode-horaire')).toBeNull()
    expect(m.calls.some(c => c.name === 'encheck_fiche_planning_affecter')).toBe(false)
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
  it('conserve une seule saisie du contrat et synchronise le temps partiel BJ', async () => {
    await render(); await click('Poste & Contrat')
    const stage = [...node.querySelector('#contrat-type-poste').options].find(x => x.value === 'Stage')
    expect(stage.textContent).toBe('Convention de stage')
    await act(async () => change(node.querySelector('#contrat-type-poste'), 'Stage'))
    await act(async () => change(node.querySelector('#rh-modalite'), 'partiel'))
    await click('Légal BJ — Emploi & Contrat')
    expect(node.querySelector('#contrat-type-legal')).toBeNull()
    expect(node.textContent).toContain('Le type de contrat et la date d’embauche se renseignent une seule fois')
    expect(node.textContent).toContain('La modalité temps plein ou partiel se renseigne')
    await click('Poste & contrat')
    expect(node.querySelector('#contrat-type-poste').value).toBe('Stage')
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


describe('fiche salarié : départ effectif Bénin', () => {
  it('renseigne le départ réel sans modifier la fin contractuelle prévue', async () => {
    m.emp = { ...employee, contract_end_date: '2026-12-31' }
    await render(); await click('Légal BJ — Emploi')
    const date = node.querySelector('#bj-date-depart-effectif')
    expect(date).not.toBeNull()
    await act(async () => change(date, '2026-10-15'))
    await click('Enregistrer')
    expect(m.updates.some(x => x.date_depart_effectif === '2026-10-15')).toBe(true)
    expect(m.updates.some(x => x.contract_end_date === '2026-12-31')).toBe(true)
  })
  it('enregistre embauche et départ dans la même écriture avec comparaison de la valeur initiale', async () => {
    await render(); await click('Légal BJ — Emploi')
    await act(async () => change(node.querySelector('#bj-date-depart-effectif'), '2026-10-15'))
    await click('Enregistrer')
    expect(m.updates[0]).toMatchObject({ hire_date: '2020-01-01', date_depart_effectif: '2026-10-15' })
    expect(m.filters).toContainEqual(['date_depart_effectif', null])
    expect(m.filters).toContainEqual(['hire_date', '2020-01-01'])
    expect(m.filters).toContainEqual(['cnps_number', null])
    expect(m.updates).toHaveLength(1)
    expect(m.updates[0]).toHaveProperty('lieu_travail')
  })
  it('attend la lecture Supabase du pays avant d’activer la sauvegarde d’une fiche existante', async () => {
    const personneSansRelation = { ...employee }
    delete personneSansRelation.enterprises
    m.emp = { ...employee }
    delete m.emp.hire_date
    delete m.emp.date_depart_effectif
    delete m.emp.cnps_number
    m.enterpriseRead = null
    m.referenceRead = { id: 'p1', hire_date: '2020-01-01', date_depart_effectif: null, cnps_number: 'CNSS-TEST' }

    await act(async () => root.render(<FicheEmployeModal employee={personneSansRelation} entreprises={[]} onClose={vi.fn()} onSaved={vi.fn()} />))
    expect(button('Enregistrer').disabled).toBe(true)
    expect(node.querySelector('.fiche-v2-read-warning').textContent).toContain('pays de l’entreprise')

    m.enterpriseRead = enterprise
    await click('Réessayer la lecture')
    await act(async () => { for (let index = 0; index < 20; index += 1) await Promise.resolve() })
    expect(m.selects).toContain('id, hire_date, date_depart_effectif, cnps_number')
    expect(button('Enregistrer').disabled).toBe(false)
    await click('Enregistrer')
    expect(m.updates).toHaveLength(1)
    expect(m.updates[0]).toMatchObject({ hire_date: '2020-01-01', cnps_number: 'CNSS-TEST' })
  })
  it.each(['admin', 'super_admin'])('relit explicitement dates et CNSS avant l’enregistrement pour %s', async role => {
    localStorage.setItem('admin', JSON.stringify({ role }))
    m.emp = { ...employee }
    delete m.emp.hire_date
    delete m.emp.date_depart_effectif
    delete m.emp.cnps_number
    m.referenceRead = { id: 'p1', hire_date: '2020-01-01', date_depart_effectif: null, cnps_number: 'CNSS-TEST' }

    await render()
    expect(m.selects).toContain('id, hire_date, date_depart_effectif, cnps_number')
    await click('Légal BJ — Emploi')
    expect(node.querySelector('#bj-date-depart-effectif').value).toBe('')
    await act(async () => change(node.querySelector('#bj-date-depart-effectif'), '2026-10-15'))
    await click('Enregistrer')

    expect(m.updates).toHaveLength(1)
    expect(m.updates[0]).toMatchObject({ hire_date: '2020-01-01', date_depart_effectif: '2026-10-15', cnps_number: 'CNSS-TEST' })
    expect(m.filters).toContainEqual(['hire_date', '2020-01-01'])
    expect(m.filters).toContainEqual(['date_depart_effectif', null])
    expect(m.filters).toContainEqual(['cnps_number', 'CNSS-TEST'])
  })
  it('refuse une fiche modifiée entre la lecture et l’enregistrement', async () => {
    m.writeResult = false
    await render(); await click('Légal BJ — Emploi')
    await act(async () => change(node.querySelector('#bj-date-depart-effectif'), '2026-10-15'))
    await click('Enregistrer')
    expect(m.updates).toHaveLength(1)
    expect(m.calls.some(c => c.name === 'encheck_hr_profile_save')).toBe(false)
  })
  it('ne valide aucun changement BJ si l’écriture unique échoue', async () => {
    m.writeResult = false
    const fermer = vi.fn(), actualiser = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={fermer} onSaved={actualiser} />))
    await click('Enregistrer')
    expect(m.updates).toHaveLength(1)
    expect(m.updates[0]).toHaveProperty('lieu_travail')
    expect(m.updates[0]).toHaveProperty('date_depart_effectif')
    expect(m.successes).toHaveLength(0)
    expect(fermer).not.toHaveBeenCalled()
    expect(actualiser).not.toHaveBeenCalled()
  })
  it('bloque une sauvegarde si la lecture ciblée des dates n’a pas renvoyé la colonne de départ', async () => {
    m.emp = { ...employee }; delete m.emp.date_depart_effectif
    m.referenceRead = { id: 'p1', hire_date: employee.hire_date, cnps_number: employee.cnps_number }
    await render()
    expect(node.querySelector('.fiche-v2-read-warning')).toBeTruthy()
    expect(button('Enregistrer').disabled).toBe(true)
    expect(m.updates).toHaveLength(0)
  })
  it('bloque une fiche si le numéro CNSS initial n’a été renvoyé par aucune lecture', async () => {
    m.emp = { ...employee }; delete m.emp.cnps_number
    m.referenceRead = { id: 'p1', hire_date: employee.hire_date, date_depart_effectif: null }
    await render()
    expect(node.querySelector('.fiche-v2-read-warning')).toBeTruthy()
    expect(button('Enregistrer').disabled).toBe(true)
    expect(m.updates).toHaveLength(0)
  })
  it('journalise la réponse de lecture Supabase sans qualifier à tort sa cause', async () => {
    const diagnostic = vi.spyOn(console, 'error').mockImplementation(() => {})
    m.employeeReadError = { code: 'XX000', message: 'Erreur de requête simulée' }
    await render()

    expect(diagnostic).toHaveBeenCalledWith('[fiche] Lecture complète du dossier employé impossible', expect.objectContaining({
      employeeId: 'p1', code: 'XX000', message: 'Erreur de requête simulée',
    }))
    expect(node.querySelector('.fiche-v2-read-warning').textContent).toContain('lecture Supabase')
    expect(button('Enregistrer').disabled).toBe(true)
    expect(m.updates).toHaveLength(0)
  })
  it('propose une nouvelle lecture de la fiche après une réponse Supabase vide', async () => {
    m.emp = null
    await render()
    expect(node.querySelector('.fiche-v2-read-warning').textContent).toContain('Réessayer la lecture')
    expect(button('Enregistrer').disabled).toBe(true)

    m.emp = employee
    await click('Réessayer la lecture')
    expect(node.querySelector('.fiche-v2-read-warning')).toBeNull()
    expect(button('Enregistrer').disabled).toBe(false)
    await click('Enregistrer')
    expect(m.updates).toHaveLength(1)
  })
  it('compare le numéro CNSS existant avant toute mise à jour béninoise', async () => {
    m.emp = { ...employee, cnps_number: 'OLD' }
    await act(async () => root.render(<FicheEmployeModal employee={m.emp} entreprises={[enterprise]} onClose={vi.fn()} onSaved={vi.fn()} />))
    await click('Enregistrer')
    expect(m.filters).toContainEqual(['cnps_number', 'OLD'])
  })
  it('regroupe les identifiants béninois dans la section légale', async () => {
    await render(); await click('État civil & CNPS')
    expect(node.textContent).toContain('Les numéros CNSS et fiscaux se renseignent')
    expect(node.textContent).not.toContain('N° CNPS / Sécurité sociale')
    await click('Légal BJ — Rémunération')
    expect(node.textContent).toContain('N° CNSS')
    expect(node.textContent).toContain('N° identifiant')
  })
  it('refuse une date de départ antérieure à l’embauche', async () => {
    await render(); await click('Légal BJ — Emploi')
    await act(async () => change(node.querySelector('#bj-date-depart-effectif'), '2019-12-31'))
    await click('Enregistrer')
    expect(m.updates).toHaveLength(0)
  })
  it('ne montre pas la section Bénin à une entreprise congolaise', async () => {
    const cg = { ...enterprise, country_code: 'CG' }
    m.emp = { ...employee, enterprises: cg }
    await act(async () => root.render(<FicheEmployeModal employee={m.emp} entreprises={[cg]} onClose={vi.fn()} onSaved={vi.fn()} />))
    expect(node.textContent).not.toContain('Légal BJ')
    expect(node.querySelector('#bj-date-depart-effectif')).toBeNull()
  })
})

describe('fiche salarié : rémunération de référence', () => {
  const ficheComplete = { ...employee, salary_type: 'monthly', salaire_base: 200000, hourly_rate: null, daily_rate: 9000 }
  it('enregistre un taux horaire sans convertir ni effacer les autres montants, avec comparaison atomique', async () => {
    m.emp = ficheComplete
    await render(); await click('Paie & Paiement')
    const choix = [...node.querySelectorAll('select')].find(el => [...el.options].some(option => option.value === 'hourly'))
    expect(choix.disabled).toBe(false)
    await act(async () => change(choix, 'hourly'))
    const taux = node.querySelector('input[placeholder="Ex. 1500"]')
    await act(async () => change(taux, '1500'))
    await click('Enregistrer')
    expect(m.updates[0]).toMatchObject({ salary_type: 'hourly', salaire_base: 200000, hourly_rate: 1500, daily_rate: 9000 })
    expect(m.filters).toEqual(expect.arrayContaining([['salary_type', 'monthly'], ['salaire_base', 200000], ['hourly_rate', null], ['daily_rate', 9000]]))
  })
  it('ne réécrit pas la rémunération si elle n’a pas été modifiée', async () => {
    m.emp = ficheComplete
    await render(); await click('Enregistrer')
    expect(m.updates[0]).not.toHaveProperty('salaire_base')
    expect(m.updates[0]).not.toHaveProperty('salary_type')
    expect(m.updates[0]).not.toHaveProperty('mode_paiement')
    expect(m.updates[0]).not.toHaveProperty('date_paiement')
  })
  it('signale le conflit sans confirmer un enregistrement si la fiche a changé', async () => {
    m.emp = ficheComplete; m.writeResult = false
    await render(); await click('Paie & Paiement')
    const choix = [...node.querySelectorAll('select')].find(el => [...el.options].some(option => option.value === 'hourly'))
    await act(async () => change(choix, 'hourly'))
    await click('Enregistrer')
    expect(m.errors.some(x => x.includes('fiche ont changé'))).toBe(true)
    expect(m.successes).toHaveLength(0)
  })
})


describe('préparation de la paie dans la fiche', () => {
  const complete = { ...employee, date_of_birth: '1990-01-01', nationality: 'BJ', cnps_number: '123', salary_type: 'monthly', salaire_base: 200000, hourly_rate: null, daily_rate: null }
  const profil = { id: 'pp1', is_active: true, payment_method: 'especes', payment_frequency: 'monthly', overtime_eligible: true }
  it('montre les points contrôlés mais ne promet jamais un bulletin prêt', async () => {
    m.emp = complete; m.profilPaie = profil
    await render(); await click('Complétude & Pré-paie')
    expect(node.textContent).toContain('100%')
    expect(node.textContent).toContain('Les points de la fiche contrôlés ici sont renseignés')
    expect(node.textContent).toContain('ni les paramètres de l’entreprise')
    expect(node.textContent).not.toContain('le bulletin de paie peut être généré')
  })
  it('repère un montant absent même si le salaire mensuel historique existe', async () => {
    m.emp = { ...complete, salary_type: 'hourly' }; m.profilPaie = { ...profil, overtime_eligible: null, payment_frequency: 'biweekly' }
    await render(); await click('Complétude & Pré-paie')
    expect(node.textContent).not.toContain('100%')
    expect(node.textContent).toContain('Mode et montant de rémunération')
    expect(node.textContent).toContain('Éligibilité aux heures supplémentaires')
    expect(node.textContent).toContain('Fréquence de paiement')
    await click('Ouvrir')
    expect(node.querySelector('[role="tab"][aria-selected="true"]').textContent).toContain('Paie & Paiement')
  })
  it('ne transforme pas une lecture de profil inaccessible ou absent en 100 %', async () => {
    m.emp = complete; m.profilPaieError = new Error('interdit')
    await render(); await click('Complétude & Pré-paie')
    expect(node.textContent).toContain('Lecture des réglages de paie impossible')
    expect(node.textContent).not.toContain('100%')
  })
  it('ne présente pas les contrôles béninois comme des règles pour un autre pays', async () => {
    const ent = { ...enterprise, country_code: 'CG' }; m.enterpriseRead = ent; m.emp = { ...complete, enterprises: ent }; m.profilPaie = profil
    await act(async () => root.render(<FicheEmployeModal employee={m.emp} entreprises={[ent]} onClose={vi.fn()} />)); await click('Complétude & Pré-paie')
    expect(node.textContent).toContain('Les contrôles propres à ce pays ne sont pas encore disponibles')
    expect(node.textContent).not.toContain('100%')
  })
})


describe('enregistrement commun et accès accident', () => {
  it('conserve les réglages en changeant d’onglet et les enregistre avec la fiche', async () => {
    m.profilPaie = { id: 'profil-1', is_active: true, payment_method: 'especes' }
    const fermer = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={fermer} />))
    await click('Paie & Paiement')
    await vi.waitFor(() => expect(node.textContent).toContain('Mode de paiement'))
    expect(node.textContent).not.toContain('Enregistrer les réglages de paie')
    const select = [...node.querySelectorAll('select')].find(e => e.parentElement.textContent.includes('Mode de paiement'))
    await act(async () => change(select, 'cheque'))
    await click('Identité')
    expect(m.updates.some(p => p.payment_method === 'cheque')).toBe(false)
    await click('Enregistrer l’employé')
    expect(m.updates.some(p => p.payment_method === 'cheque')).toBe(true)
    expect(m.updates.some(p => p.first_name === 'Awa')).toBe(true)
    expect(fermer).toHaveBeenCalled()
  })
  it('ne touche pas aux réglages si la fiche principale est refusée', async () => {
    m.profilPaie = { id: 'profil-1', is_active: true, payment_method: 'especes' }
    m.writeResult = false
    const fermer = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={fermer} />))
    await click('Paie & Paiement')
    await vi.waitFor(() => expect(node.textContent).toContain('Mode de paiement'))
    const select = [...node.querySelectorAll('select')].find(e => e.parentElement.textContent.includes('Mode de paiement'))
    await act(async () => change(select, 'cheque'))
    await click('Enregistrer l’employé')
    expect(m.updates.some(p => p.payment_method === 'cheque')).toBe(false)
    expect(select.value).toBe('cheque')
    expect(fermer).not.toHaveBeenCalled()
  })
  it('garde la fiche ouverte et signale une sauvegarde partielle si le profil change', async () => {
    m.profilPaie = { id: 'profil-1', is_active: true, payment_method: 'especes' }
    m.profilWriteResult = false
    const fermer = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={fermer} />))
    await click('Paie & Paiement')
    await vi.waitFor(() => expect(node.textContent).toContain('Mode de paiement'))
    const select = [...node.querySelectorAll('select')].find(e => e.parentElement.textContent.includes('Mode de paiement'))
    await act(async () => change(select, 'cheque'))
    await click('Enregistrer l’employé')
    expect(m.updates.some(p => p.first_name === 'Awa')).toBe(true)
    expect(m.errors.join(' ')).toContain('fiche principale est enregistrée')
    expect(node.textContent).toContain('Le profil a changé')
    expect(fermer).not.toHaveBeenCalled()
    expect(select.value).toBe('cheque')
  })
  it('ouvre le registre pour le salarié sans fermer ni effacer sa fiche', async () => {
    const fermer = vi.fn()
    await act(async () => root.render(<FicheEmployeModal employee={employee} entreprises={[enterprise]} onClose={fermer} />))
    const bouton = node.querySelector('button[aria-label="Déclarer un accident du travail"]')
    expect(bouton.textContent).toBe('')
    expect(bouton.closest('footer')).toBeTruthy()
    await act(async () => bouton.click())
    await vi.waitFor(() => expect(node.textContent).toContain('Accident e1 p1'))
    expect(fermer).not.toHaveBeenCalled()
    await click('Fermer accident')
    expect(node.querySelector('button[aria-label="Déclarer un accident du travail"]')).toBeTruthy()
  })
})
