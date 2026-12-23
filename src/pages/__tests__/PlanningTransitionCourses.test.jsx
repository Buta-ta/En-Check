// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'

const donnees = vi.hoisted(() => ({ entreprises: [], plannings: [], attendances: [], employees: [], employeeSchedules: [], employeeScheduleUpdates: [], employeeScheduleUpserts: [], entreprisesParDefaut: [], rafraichir: null, appels: 0 }))
vi.mock('../../lib/supabase', () => {
  const client = {
    from(table) {
      const query = {}
      const filtres = {}
      let payloadUpdate = null
      query.select = () => query
      query.eq = (cle, valeur) => { filtres[cle] = valeur; return query }
      for (const nom of ['in', 'gte', 'lte', 'lt', 'order', 'range', 'is', 'not', 'or', 'abortSignal']) query[nom] = () => query
      query.update = (payload) => { payloadUpdate = payload; donnees.employeeScheduleUpdates.push(payload); return query }
      query.upsert = (payload) => { if (table === 'employee_schedules') donnees.employeeScheduleUpserts.push(payload); return query }
      query.maybeSingle = async () => {
        const ligne = donnees.employeeSchedules.find(row => row.employee_id === filtres.employee_id && (filtres.is_active === undefined || row.is_active === filtres.is_active))
        if (!ligne) return { data: null, error: null }
        return { data: payloadUpdate ? { employee_id: ligne.employee_id } : { employee_id: ligne.employee_id, custom_day_colors: ligne.custom_day_colors ?? null }, error: null }
      }
      query.then = (resolve, reject) => {
        if (table === 'enterprises') donnees.appels++
        const resultat = table === 'enterprises' && donnees.entreprises.length
          ? donnees.entreprises.shift()
          : table === 'work_schedules' && donnees.plannings.length
            ? donnees.plannings.shift()
            : table === 'attendances' && donnees.attendances.length
              ? donnees.attendances.shift()
              : Promise.resolve({ data: table === 'enterprises' ? donnees.entreprisesParDefaut : table === 'employees' ? donnees.employees : table === 'employee_schedules' ? donnees.employeeSchedules : [], error: null, count: table === 'employees' ? donnees.employees.length : 0 })
        return resultat.then(resolve, reject)
      }
      query.catch = reject => query.then(x => x, reject)
      return query
    },
    rpc: vi.fn(async () => ({ data: [], error: null })),
    channel: vi.fn(() => ({ on() { return this }, subscribe() { return this } })),
    removeChannel: vi.fn(),
  }
  return { supabase: client, supabaseEmployee: client, default: client }
})
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false, toggleTheme: vi.fn() }) }))
vi.mock('../../hooks/useVoyantCloche', () => ({ default: () => ({}) }))
vi.mock('../../hooks/useDirectPointages', () => ({ default: ({ onChangement }) => { donnees.rafraichir = onChangement; return { etat: 'desactive' } } }))
vi.mock('../../hooks/useLoadingMinimum', () => ({ default: () => ({ minLoadingDone: true, skipLoading: vi.fn() }) }))
vi.mock('../../hooks/usePlanningPayslips', () => ({ default: () => ({ index: new Map(), loading: false, refresh: vi.fn() }), payslipsForDay: () => [] }))
vi.mock('../../components/PlanningLoadingScreen', () => ({ default: ({ onSkip }) => <button onClick={onSkip}>Passer le chargement</button> }))

import Planning from '../Planning'
import { supabase } from '../../lib/supabase'
import toast from 'react-hot-toast'
import FeatureService from '../../services/featureService'
import HolidayService, { EVENEMENT_JOURS_FERIES_MODIFIES } from '../../services/holidayService'
import MotifsAbsenceService from '../../services/motifsAbsenceService'

let root, node
const attente = () => { let resolve, reject; const promise = new Promise((r, j) => { resolve = r; reject = j }); return { promise, resolve, reject } }
async function vider() { await act(async () => { for (let i = 0; i < 35; i++) await Promise.resolve() }) }
async function changerChamp(element, valeur) {
  await act(async () => {
    const prototype = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, valeur)
    element.dispatchEvent(new Event('input', { bubbles: true }))
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('admin', JSON.stringify({ id: 'admin-1', role: 'admin', enterprise_id: 'ent-1' }))
  donnees.entreprises = []; donnees.plannings = []; donnees.attendances = []; donnees.employees = []; donnees.employeeSchedules = []; donnees.employeeScheduleUpdates = []; donnees.employeeScheduleUpserts = []; donnees.entreprisesParDefaut = []; donnees.rafraichir = null; donnees.appels = 0
  supabase.rpc.mockReset().mockResolvedValue({ data: [], error: null })
  vi.spyOn(FeatureService, 'loadSchedules').mockResolvedValue([])
  vi.spyOn(HolidayService, 'getHolidaysForRange').mockResolvedValue([])
  vi.spyOn(MotifsAbsenceService, 'listerTout').mockResolvedValue([])
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); localStorage.clear(); vi.restoreAllMocks() })

it('ne rend pas les badges disponibles pendant un chargement complet puis permet une reprise vide', async () => {
  const premiere = attente()
  donnees.entreprises.push(premiere.promise)
  await act(async () => root.render(<MemoryRouter><Planning semaineVersionneeInterne /></MemoryRouter>))
  expect(node.textContent).toContain('Passer le chargement')
  await act(async () => node.querySelector('button').click())
  expect(node.textContent).toContain('Lecture des pointages')
  await act(async () => donnees.rafraichir())
  expect(node.textContent).toContain('Lecture des pointages')
  await act(async () => premiere.resolve({ data: [], error: null }))
  await vider()
  expect(node.textContent).toContain('Recette interne')
})

it('ne remplace pas un échec du chargement complet par une journée vide au rafraîchissement', async () => {
  const premiere = attente()
  donnees.entreprises.push(premiere.promise)
  const consoleErreur = vi.spyOn(console, 'error').mockImplementation(() => {})
  await act(async () => root.render(<MemoryRouter><Planning semaineVersionneeInterne /></MemoryRouter>))
  await act(async () => premiere.resolve({ data: null, error: new Error('indisponible') }))
  await vider()
  expect(node.textContent).toContain('Pointages incomplets ou indisponibles')
  await act(async () => donnees.rafraichir())
  await vider()
  expect(node.textContent).toContain('Pointages incomplets ou indisponibles')
  expect(consoleErreur).toHaveBeenCalled()
})

it('ignore un ancien chargement complet après un changement de périmètre', async () => {
  const ancienne = attente()
  const consoleErreur = vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.setItem('admin', JSON.stringify({ id: 'admin-1', role: 'super_admin', selectedEnterprise: { id: 'ent-1' } }))
  donnees.entreprisesParDefaut = [{ id: 'ent-1', name: 'Entreprise 1', is_active: true }]
  donnees.plannings.push(ancienne.promise)
  await act(async () => root.render(<MemoryRouter><Planning semaineVersionneeInterne /></MemoryRouter>))
  await vider()
  expect(donnees.appels).toBeGreaterThanOrEqual(2)
  expect(node.textContent).toContain('Recette interne')
  await act(async () => ancienne.reject(new Error('ancienne erreur de périmètre')))
  await vider()
  expect(node.textContent).toContain('Recette interne')
  expect(consoleErreur).not.toHaveBeenCalledWith('Erreur chargement:', expect.anything())
})

it('attend la reprise déclenchée pendant un chargement complet avant de montrer la grille', async () => {
  const premiere = attente(), reprise = attente()
  donnees.entreprises.push(premiere.promise)
  donnees.employees = [{ id: 'emp-1', enterprise_id: 'ent-1', first_name: 'Ada', last_name: 'Test', is_active: true, enterprises: { module_planning: false } }]
  donnees.attendances.push(Promise.resolve({ data: [], error: null, count: 0 }), reprise.promise)
  await act(async () => root.render(<MemoryRouter><Planning semaineVersionneeInterne /></MemoryRouter>))
  await act(async () => node.querySelector('button').click())
  await act(async () => donnees.rafraichir())
  await act(async () => premiere.resolve({ data: [{ id: 'ent-1', name: 'Entreprise', timezone: 'UTC' }], error: null }))
  await act(async () => new Promise(resolve => setTimeout(resolve, 10)))
  await vider()
  expect(node.textContent).toContain('Lecture des pointages')
  expect(node.textContent).not.toContain('Recette interne :')
  await act(async () => reprise.resolve({ data: [], error: null, count: 0 }))
  await vider()
  expect(node.textContent).toContain('Recette interne :')
})

it('ne montre ni le bandeau ni la modale de démonstration de la semaine personnalisable', async () => {
  await act(async () => root.render(<MemoryRouter><Planning /></MemoryRouter>))
  await vider()
  expect(node.textContent).not.toContain('Découvrez la nouvelle semaine personnalisable')
  expect(node.textContent).not.toContain('Voir la nouvelle modale')
  expect(node.querySelector('.sem-formulaire')).toBeNull()
})

it('garde la navigation dans la fenêtre locale et lit une nouvelle période en arrière-plan', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire'
    ? reponseExceptions(params, null)
    : { data: [], error: null })
  await act(async () => root.render(<MemoryRouter><Planning /></MemoryRouter>))
  await vider()
  await act(async () => node.querySelector('[data-testid="sk-period-label"]').click())
  await act(async () => {
    const champ = node.querySelector('[data-testid="choix-periode-date"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(champ, '2026-03-15')
    champ.dispatchEvent(new Event('input', { bubbles: true }))
    champ.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await vider()
  expect(node.querySelector('.sk-workspace')).not.toBeNull()
  const lecturesInitiales = donnees.appels

  await act(async () => node.querySelector('[aria-label="Période suivante"]').click())
  await vider()
  expect(donnees.appels).toBe(lecturesInitiales)

  await act(async () => [...node.querySelectorAll('[role="tab"]')].find(b => b.textContent.includes('Mois')).click())
  const nouvelleLecture = attente()
  donnees.entreprises.push(nouvelleLecture.promise)
  await act(async () => node.querySelector('[aria-label="Période suivante"]').click())

  expect(node.querySelector('.sk-workspace')).not.toBeNull()
  expect(node.querySelector('[data-reprise="oui"]')).not.toBeNull()
  expect(node.textContent).not.toContain('Passer le chargement')
  expect(donnees.appels).toBe(lecturesInitiales + 1)

  await act(async () => nouvelleLecture.resolve({
    data: [{ id: 'ent-1', name: 'Entreprise fixture', is_active: true, module_planning: true, timezone: 'UTC' }],
    error: null,
  }))
  await vider()
  expect(node.querySelector('.sk-workspace')).not.toBeNull()
})


// Régression en mode de production : le vrai écran et le vrai lecteur strict,
// seules les entrées/sorties réseau sont simulées. Aucun enregistrement.
function preparerPlanning() {
  donnees.entreprisesParDefaut = [{ id: 'ent-1', name: 'Entreprise fixture', is_active: true, module_planning: true, timezone: 'UTC' }]
  donnees.employees = [{ id: 'emp-1', enterprise_id: 'ent-1', first_name: 'Test', last_name: 'PLANNING', is_active: true, enterprises: { module_planning: true } }]
  donnees.employeeSchedules = [{ employee_id: 'emp-1', is_active: true, use_custom_hours: true,
    custom_start_time: '08:00:00', custom_end_time: '17:00:00', custom_has_break: false,
    custom_work_days: [1, 2, 3, 4, 5, 6, 7], custom_color: '#7C3AED', custom_day_colors: {},
  }]
}
function reponseExceptions(params, exception = null, revision = 1) {
  const jours = []
  for (let date = new Date(`${params.p_du}T00:00:00Z`); date.toISOString().slice(0, 10) <= params.p_au; date.setUTCDate(date.getUTCDate() + 1)) {
    jours.push({ date: date.toISOString().slice(0, 10), statut: exception ? 'present' : 'absent', revision: exception ? revision : 0, exception })
  }
  return { data: { complet: true, du: params.p_du, au: params.p_au, jours, nombre_exceptions: exception ? jours.length : 0 }, error: null }
}
const carteOrdinaire = () => node.querySelector('.sk-matrix-table tbody .sk-shift-card')
const modaleHoraire = () => node.querySelector('[role="dialog"][aria-label="Ajuster le planning du collaborateur"]')
const modaleExceptionDatee = () => node.querySelector('[role="dialog"][aria-labelledby="exception-date-titre"]')
const modaleGestion = () => node.querySelector('[role="dialog"][aria-labelledby="gestion-planning-titre"]')
async function continuerGestion(scope = null) {
  const hub = modaleGestion()
  if (scope) await act(async () => hub.querySelector(`[data-scope="${scope}"]`).click())
  await act(async () => [...hub.querySelectorAll('button')].find(button => button.textContent.trim() === 'Ouvrir').click())
  await vider()
}
async function ouvrirHoraireRecurrent(modal = modaleExceptionDatee()) {
  await act(async () => modal.querySelector('.sk-date-portee-option.is-recurring').click())
  await vider()
}
const lecturesExceptions = () => supabase.rpc.mock.calls.filter(([nom]) => nom === 'encheck_horaire_exception_datee_lire')
function reponseProtections(params, etat = 'libre') {
  const niveaux = { libre: 'bleu', confirmee: 'bleu', verrouillee: 'vert', etablie: 'rouge', historique_a_verifier: 'gris' }
  const jours = []
  for (let date = new Date(`${params.p_du}T00:00:00Z`); date.toISOString().slice(0, 10) <= params.p_au; date.setUTCDate(date.getUTCDate() + 1)) {
    const jour = date.toISOString().slice(0, 10)
    jours.push({
      date: jour, etat, niveau: niveaux[etat] || 'gris', verrous_periode: [],
      instantane: null, peut_verrouiller: ['libre', 'confirmee'].includes(etat), peut_deverrouiller: etat === 'verrouillee',
    })
  }
  return { data: {
    complet: true, verrous_periode_supportes: true,
    entreprise_id: params.p_enterprise, employee_id: params.p_employee,
    du: params.p_du, au: params.p_au, jours,
  }, error: null }
}
function reponsePreparationException(params, options = {}) {
  const aujourdHui = new Date().toISOString().slice(0, 10)
  const date = params.p_dates?.[0]
  const bulletinProtege = options.bulletin_protege === true
  const result = { data: {
    entreprise_id: params.p_enterprise, employee_id: params.p_employee,
    aujourdhui: aujourdHui, delai_jours: 7, protection_active: true, complet: true,
    jours: [{ date, autorise: options.autorise ?? true,
      motif_requis: options.motif_requis ?? (date < aujourdHui || bulletinProtege),
      bulletin_protege: bulletinProtege, raison: null }],
  }, error: null }
  return result
}
async function monterPlanning(protectionEtat = 'libre', preparationOptions = {}) {
  const implementation = supabase.rpc.getMockImplementation()
  supabase.rpc.mockImplementation((nom, params) => nom === 'encheck_planning_protections_lire'
    ? Promise.resolve(reponseProtections(params, protectionEtat))
    : nom === 'encheck_planning_exceptions_datees_v1_preparer'
      ? Promise.resolve(reponsePreparationException(params, preparationOptions))
      : implementation?.(nom, params) || Promise.resolve({ data: [], error: null }))
  await act(async () => root.render(<MemoryRouter><Planning /></MemoryRouter>))
  await vider()
}

it('publie en une RPC les sept journées résolues avec leurs horaires et pauses propres', async () => {
  preparerPlanning()
  const horairesParJour = [
    { debut: '07:00', fin: '15:00', pause: false },
    { debut: '08:00', fin: '16:00', pause: true, pause_debut: '12:00', pause_fin: '12:30' },
    { debut: '09:00', fin: '17:00', pause: true, pause_debut: '13:00', pause_fin: '14:00' },
    { debut: '10:00', fin: '18:00', pause: false },
    { debut: '06:00', fin: '14:00', pause: true, pause_debut: '10:00', pause_fin: '10:30' },
    { debut: '11:00', fin: '19:00', pause: false },
    { debut: '12:00', fin: '20:00', pause: true, pause_debut: '16:00', pause_fin: '16:15' },
  ]
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') {
      const jours = []
      for (let date = new Date(`${params.p_du}T00:00:00Z`); date.toISOString().slice(0, 10) <= params.p_au; date.setUTCDate(date.getUTCDate() + 1)) {
        const dateStr = date.toISOString().slice(0, 10)
        const planningDay = date.getUTCDay() || 7
        const horaire = horairesParJour[planningDay - 1]
        jours.push({
          date: dateStr, statut: 'present', revision: 1,
          exception: { etat: 'travail', horaire },
        })
      }
      return { data: { complet: true, du: params.p_du, au: params.p_au, jours, nombre_exceptions: jours.length }, error: null }
    }
    if (nom === 'encheck_planning_semaine_publier_v1') {
      return { data: {
        enregistre: true, complet: true, du: params.p_du, au: params.p_au,
        nombre_employes: params.p_plannings.length,
        publications: params.p_plannings.map(({ enterprise_id, employee_id }) => ({ enterprise_id, employee_id })),
      }, error: null }
    }
    return { data: [], error: null }
  })

  await monterPlanning()
  const boutonPublier = [...node.querySelectorAll('button')].find(button => button.textContent.trim() === 'Publier le planning')
  expect(boutonPublier).not.toBeNull()
  await act(async () => boutonPublier.click())
  await vider()

  const publication = supabase.rpc.mock.calls.find(([nom]) => nom === 'encheck_planning_semaine_publier_v1')
  expect(publication).toBeDefined()
  const { p_du, p_au, p_plannings } = publication[1]
  expect(p_plannings).toHaveLength(1)
  expect(p_plannings[0]).toMatchObject({ enterprise_id: 'ent-1', employee_id: 'emp-1' })
  expect(p_plannings[0].jours).toHaveLength(7)
  expect(p_plannings[0].jours.map(({ debut, fin }) => [debut, fin])).toEqual(
    horairesParJour.map(({ debut, fin }) => [debut, fin]),
  )
  expect(p_plannings[0].jours.map(({ pause }) => pause)).toEqual(horairesParJour.map(({ pause }) => pause))
  expect(p_plannings[0].jours[1]).toMatchObject({ pause_debut: '12:00', pause_fin: '12:30' })
  expect(p_plannings[0].jours[6]).toMatchObject({ pause_debut: '16:00', pause_fin: '16:15' })
  expect(p_plannings[0].jours.map(({ date }) => date)).toEqual(Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${p_du}T00:00:00Z`)
    date.setUTCDate(date.getUTCDate() + index)
    return date.toISOString().slice(0, 10)
  }))
  expect(p_au).toBe(p_plannings[0].jours[6].date)
  expect(donnees.employeeScheduleUpdates).toHaveLength(0)
  expect(donnees.employeeScheduleUpserts).toHaveLength(0)
})

it('ouvre directement l’éditeur de date avec les heures réellement appliquées puis conserve le contexte vers le récurrent', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire' ? reponseExceptions(params) : { data: [], error: null })
  await monterPlanning()
  expect(lecturesExceptions()).toHaveLength(1)
  expect(node.textContent).not.toContain('Planning indisponible')
  expect(carteOrdinaire().style.getPropertyValue('--shift-teinte')).toBe('#7C3AED')
  expect(carteOrdinaire().textContent).toContain('08:00')
  expect(node.querySelector('.sk-bottom-tampon').textContent).toContain('63h')
  await act(async () => carteOrdinaire().closest('td').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
  await act(async () => carteOrdinaire().click())
  await vider()
  expect(modaleGestion()).toBeNull()
  const date = modaleExceptionDatee()
  expect(date).not.toBeNull()
  expect(date.textContent).toContain('08:00–17:00')
  expect(date.textContent).toContain('Horaire habituel personnalisé du collaborateur')
  expect(lecturesExceptions()).toHaveLength(2)
  await ouvrirHoraireRecurrent(date)
  expect(modaleHoraire()).not.toBeNull()
  expect(modaleHoraire().textContent).toContain('Horaire habituel récurrent · depuis la case du')
  expect([...modaleHoraire().querySelectorAll('input')].some(i => i.value === '08:00')).toBe(true)
  expect(lecturesExceptions()).toHaveLength(2)
  await act(async () => modaleHoraire().querySelector('[aria-label="Fermer"]').click())
  await act(async () => donnees.rafraichir())
  await vider()
  expect(lecturesExceptions()).toHaveLength(2)
  expect(carteOrdinaire().style.getPropertyValue('--shift-teinte')).toBe('#7C3AED')
})

it('permet d’ouvrir une exception Suivre l’entreprise quand la lecture confirme un horaire indéfini', async () => {
  preparerPlanning()
  const toastErreur = vi.spyOn(toast, 'error')
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseExceptions(params, { etat: 'entreprise', horaire: null })
    if (nom === 'encheck_semaine_entreprise_version_lire') return { data: { revision_historique: '1', version: null }, error: null }
    if (nom === 'encheck_planning_exception_historique_lire') return { data: { complet: true, du: params.p_du, au: params.p_au, historique: [] }, error: null }
    return { data: [], error: null }
  })

  await monterPlanning()
  expect(carteOrdinaire().textContent).toContain('À définir')
  expect(carteOrdinaire().textContent).not.toContain('Planning indisponible')
  expect([...node.querySelectorAll('.sk-bottom-jour-chiffre')].every(el => Number.parseInt(el.textContent, 10) === 0)).toBe(true)
  await act(async () => carteOrdinaire().click())
  await vider()

  const editeur = modaleExceptionDatee()
  expect(editeur).not.toBeNull()
  expect(editeur.querySelector('#exception-etat').value).toBe('entreprise')
  expect(editeur.textContent).toContain('Suivre l’entreprise · aucun horaire défini pour cette date')
  expect(toastErreur).not.toHaveBeenCalledWith(expect.stringContaining('n’a pas pu être vérifié'))
})

it('continue de bloquer l’édition si la lecture de la version entreprise échoue', async () => {
  preparerPlanning()
  const toastErreur = vi.spyOn(toast, 'error')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseExceptions(params, { etat: 'entreprise', horaire: null })
    if (nom === 'encheck_semaine_entreprise_version_lire') return { data: null, error: { code: '42501' } }
    return { data: [], error: null }
  })

  await monterPlanning()
  expect(carteOrdinaire().textContent).toContain('Planning indisponible')
  expect(carteOrdinaire().textContent).toContain('À vérifier')
  await act(async () => carteOrdinaire().click())
  expect(modaleExceptionDatee()).toBeNull()
  expect(toastErreur).toHaveBeenCalledWith(expect.stringContaining('n’a pas pu être vérifié'))
})

it('affiche les heures du modèle partagé réellement appliquées sans éditer le modèle lui-même', async () => {
  preparerPlanning()
  donnees.employeeSchedules = [{
    employee_id: 'emp-1', is_active: true, use_custom_hours: false, schedule_id: 'modele-1', custom_day_colors: {},
    work_schedules: {
      id: 'modele-1', enterprise_id: 'ent-1', name: 'Standard partagé', is_active: true,
      start_time: '09:30:00', end_time: '16:30:00', work_days: [1, 2, 3, 4, 5, 6, 7],
      has_break: true, break_start: '12:00:00', break_end: '12:30:00',
    },
  }]
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire' ? reponseExceptions(params) : { data: [], error: null })
  await monterPlanning()
  expect(carteOrdinaire().textContent).toContain('09:30')
  await act(async () => carteOrdinaire().click())
  await vider()
  const editeur = modaleExceptionDatee()
  expect(editeur.textContent).toContain('Horaire repris du modèle « Standard partagé »')
  expect(editeur.textContent).toContain('09:30–16:30')
  expect([...editeur.querySelectorAll('input[type="time"]')].map(input => input.value)).toEqual(['09:30', '16:30', '12:00', '12:30'])
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'work_schedules' || nom === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
})

it('colore une case sans masquer son horaire ni repeindre les autres dates', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire' ? reponseExceptions(params) : { data: [], error: null })
  await monterPlanning()
  const aujourdhui = new Date()
  const lundi = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate())
  lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7))
  const dateVisee = `${lundi.getFullYear()}-${String(lundi.getMonth() + 1).padStart(2, '0')}-${String(lundi.getDate()).padStart(2, '0')}`
  await act(async () => carteOrdinaire().click())
  await vider()
  const modaleDate = modaleExceptionDatee()
  expect(modaleDate).not.toBeNull()
  await act(async () => modaleDate.querySelector('[aria-label="Choisir Ambre pour cette date"]').click())
  await act(async () => [...modaleDate.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer la couleur de cette date')).click())
  await vider()

  const cases = [...node.querySelectorAll('.sk-matrix-table tbody .sk-shift-card')]
  expect(cases[0].style.getPropertyValue('--shift-teinte')).toBe('#D97706')
  expect(cases[0].textContent).toContain('08:00')
  expect(cases[1].style.getPropertyValue('--shift-teinte')).toBe('#7C3AED')
  expect(cases[1].textContent).toContain('08:00')
  expect(donnees.employeeScheduleUpdates[0]).toMatchObject({ custom_day_colors: { [dateVisee]: '#D97706' } })
  expect(Object.keys(donnees.employeeScheduleUpdates[0]).sort()).toEqual(['custom_day_colors', 'updated_at'])
  expect(supabase.rpc.mock.calls.some(c => c[0] === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
})

it('affiche sur un repos daté la couleur que la fenêtre vient de confirmer', async () => {
  preparerPlanning()
  const aujourdhui = new Date()
  const lundi = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate())
  lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7))
  const dateVisee = `${lundi.getFullYear()}-${String(lundi.getMonth() + 1).padStart(2, '0')}-${String(lundi.getDate()).padStart(2, '0')}`
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire'
    ? reponseExceptions(params, { etat: 'repos' })
    : { data: [], error: null })

  await monterPlanning()
  expect(carteOrdinaire().textContent).toContain('Jour de repos daté')
  await act(async () => carteOrdinaire().click())
  await vider()
  const modaleDate = modaleExceptionDatee()
  expect(modaleDate).not.toBeNull()
  await act(async () => modaleDate.querySelector('[aria-label="Choisir Ambre pour cette date"]').click())
  await act(async () => [...modaleDate.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer la couleur de cette date')).click())
  await vider()

  expect(carteOrdinaire().textContent).toContain('Jour de repos daté')
  expect(carteOrdinaire().style.getPropertyValue('--shift-teinte')).toBe('#D97706')
  expect(donnees.employeeScheduleUpdates[0]).toMatchObject({ custom_day_colors: { [dateVisee]: '#D97706' } })
  expect(supabase.rpc.mock.calls.some(c => c[0] === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
})

it('distingue l’exception d’une seule date de la sauvegarde récurrente', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseExceptions(params)
    if (nom === 'encheck_planning_exception_historique_lire') return { data: { complet: true, du: params.p_du, au: params.p_au, historique: [] }, error: null }
    return { data: null, error: { code: 'PGRST202' } }
  })
  await monterPlanning()
  await act(async () => carteOrdinaire().click())
  await vider()
  const modaleDate = modaleExceptionDatee()
  expect(modaleDate).not.toBeNull()
  expect(modaleDate.textContent).toContain('Cette date uniquement')
  expect([...modaleDate.querySelectorAll('input[type="time"]')].map(i => i.value)).toEqual(['08:00', '17:00'])
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
  await ouvrirHoraireRecurrent(modaleDate)
  expect(modaleHoraire().textContent).toContain('Horaire habituel')
  expect(donnees.employeeScheduleUpdates).toHaveLength(0)
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
})

it('affiche une erreur individuelle et permet de réessayer avant de rouvrir la case', async () => {
  preparerPlanning()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const toastErreur = vi.spyOn(toast, 'error')
  let echec = true
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom !== 'encheck_horaire_exception_datee_lire') return { data: [], error: null }
    return echec ? { data: null, error: { code: '42501', message: 'Refus fixture' } } : reponseExceptions(params)
  })
  await monterPlanning()
  expect(node.textContent).toContain('Les horaires datés n’ont pas pu être vérifiés.')
  expect(carteOrdinaire().textContent).toContain('Planning indisponible')
  expect(node.querySelector('.sk-bottom-tampon').textContent).not.toContain('63h')
  await act(async () => carteOrdinaire().click())
  expect(modaleHoraire()).toBeNull()
  expect(toastErreur).toHaveBeenCalledWith(expect.stringContaining('n’a pas pu être vérifié'))
  echec = false
  const retry = [...node.querySelectorAll('button')].find(b => b.textContent === 'Réessayer la lecture')
  await act(async () => retry.click())
  await vider()
  expect(lecturesExceptions()).toHaveLength(2)
  expect(node.textContent).not.toContain('Les horaires datés n’ont pas pu être vérifiés.')
  expect(node.textContent).not.toContain('Planning indisponible')
  expect(node.querySelector('.sk-bottom-tampon').textContent).toContain('63h')
  await act(async () => carteOrdinaire().click())
  await vider()
  expect(modaleExceptionDatee()).not.toBeNull()
  expect(modaleGestion()).toBeNull()
})

it('ne compte pas les cases en chargement et actualise les totaux à réception de la lecture', async () => {
  preparerPlanning()
  const lecture = attente()
  let params
  supabase.rpc.mockImplementation((nom, p) => {
    if (nom !== 'encheck_horaire_exception_datee_lire') return Promise.resolve({ data: [], error: null })
    params = p
    return lecture.promise
  })
  await monterPlanning()
  expect(carteOrdinaire().textContent).toContain('Planning indisponible')
  expect([...node.querySelectorAll('.sk-bottom-jour-chiffre')].every(el => Number.parseInt(el.textContent, 10) === 0)).toBe(true)
  await act(async () => lecture.resolve(reponseExceptions(params)))
  await vider()
  expect(carteOrdinaire().textContent).not.toContain('Planning indisponible')
  expect(node.querySelector('.sk-bottom-tampon').textContent).toContain('63h')
})

it('ouvre la vraie exception dans une fenêtre limitée à cette date, sans écriture historique', async () => {
  preparerPlanning()
  const exception = { etat: 'travail', horaire: { debut: '11:00', fin: '17:00', pause: false } }
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire' ? reponseExceptions(params, exception) : { data: [], error: null })
  await monterPlanning()
  expect(carteOrdinaire().textContent).toContain('Horaire')
  await act(async () => carteOrdinaire().click())
  await vider()
  expect(modaleExceptionDatee()).not.toBeNull()
  expect(modaleExceptionDatee().textContent).toContain('Ajuster cette date')
  expect([...modaleExceptionDatee().querySelectorAll('input[type="time"]')].map(i => i.value)).toEqual(['11:00', '17:00'])
  expect(lecturesExceptions()).toHaveLength(2)
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
})

it('bloque l’ouverture si une exception datée disparaît depuis la lecture de la grille', async () => {
  preparerPlanning()
  const exception = { etat: 'travail', horaire: { debut: '11:00', fin: '17:00', pause: false } }
  let lectures = 0
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') {
      lectures += 1
      return lectures === 1 ? reponseExceptions(params, exception, 1) : reponseExceptions(params, null)
    }
    if (nom === 'encheck_planning_exception_historique_lire') return { data: { complet: true, du: params.p_du, au: params.p_au, historique: [] }, error: null }
    return { data: [], error: null }
  })
  await monterPlanning()
  await act(async () => carteOrdinaire().click())
  await vider()
  expect(modaleExceptionDatee().textContent).toContain('Impossible de relire cette exception')
  expect(modaleExceptionDatee().querySelector('button.sk-btn-publish').disabled).toBe(true)
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
})

it('charge successivement les périodes semaine, jour, mois et la période suivante sans boucle', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire' ? reponseExceptions(params) : { data: [], error: null })
  await monterPlanning()
  const onglet = texte => [...node.querySelectorAll('[role="tablist"] button')].find(b => b.textContent.trim() === texte)
  await act(async () => onglet('Jour').click())
  await vider()
  expect(lecturesExceptions()).toHaveLength(2)
  let p = lecturesExceptions().at(-1)[1]
  expect(p.p_du).toBe(p.p_au)
  await act(async () => onglet('Mois').click())
  await vider()
  expect(lecturesExceptions()).toHaveLength(3)
  p = lecturesExceptions().at(-1)[1]
  expect(p.p_du.endsWith('-01')).toBe(true)
  expect(Number(p.p_au.slice(-2))).toBeGreaterThanOrEqual(28)
  await act(async () => node.querySelector('[aria-label="Période suivante"]').click())
  await vider()
  expect(lecturesExceptions()).toHaveLength(4)
  expect(lecturesExceptions().at(-1)[1].p_du).not.toBe(p.p_du)
  expect(node.textContent).not.toContain('Planning indisponible')
})

it('conserve la couleur propre à une date sans la propager aux autres cases', async () => {
  preparerPlanning()
  const lundi = new Date()
  lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7))
  const premiereDate = `${lundi.getFullYear()}-${String(lundi.getMonth() + 1).padStart(2, '0')}-${String(lundi.getDate()).padStart(2, '0')}`
  donnees.employeeSchedules[0].custom_day_colors = { [premiereDate]: '#BE123C' }
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire' ? reponseExceptions(params) : { data: [], error: null })
  await monterPlanning()
  const cartes = [...node.querySelectorAll('.sk-matrix-table tbody .sk-shift-card')]
  expect(cartes).toHaveLength(7)
  expect(cartes[0].style.getPropertyValue('--shift-teinte')).toBe('#BE123C')
  expect(cartes.slice(1).every(c => c.style.getPropertyValue('--shift-teinte') === '#7C3AED')).toBe(true)
  await act(async () => cartes[0].click())
  await vider()
  expect(modaleExceptionDatee()).not.toBeNull()
  expect([...modaleExceptionDatee().querySelectorAll('input')].some(i => i.value.toLowerCase() === '#be123c')).toBe(true)
})

it('ne verrouille que le salarié en échec, pas celui dont les dates sont vérifiées', async () => {
  preparerPlanning()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  donnees.employees.push({ ...donnees.employees[0], id: 'emp-2', first_name: 'Autre' })
  donnees.employeeSchedules.push({ ...donnees.employeeSchedules[0], employee_id: 'emp-2' })
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom !== 'encheck_horaire_exception_datee_lire') return { data: [], error: null }
    return params.p_employee === 'emp-1' ? { data: null, error: { code: '42501', message: 'Refus fixture' } } : reponseExceptions(params)
  })
  await monterPlanning()
  const lignes = [...node.querySelectorAll('.sk-matrix-table tbody tr')].filter(tr => tr.querySelector('.sk-emp-name'))
  const bloquee = lignes.find(tr => tr.textContent.includes('Test PLANNING'))
  const disponible = lignes.find(tr => tr.textContent.includes('Autre PLANNING'))
  expect(bloquee.textContent).toContain('Planning indisponible')
  expect(disponible.textContent).not.toContain('Planning indisponible')
  expect(node.textContent).toContain('Les cases concernées restent verrouillées')
  expect(node.querySelector('.sk-bottom-tampon').textContent).toContain('63h')
  await act(async () => disponible.querySelector('.sk-td-emp').click())
  expect(modaleGestion().querySelector('[data-scope="collaborateur"]').getAttribute('aria-checked')).toBe('true')
  await continuerGestion()
  expect(modaleHoraire()).not.toBeNull()
  expect(lecturesExceptions()).toHaveLength(2)
})

it('cache le libellé de verrouillage dans la grille et le montre au survol de la case horaire', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire'
    ? reponseExceptions(params)
    : { data: [], error: null })
  await monterPlanning('verrouillee')

  const carte = carteOrdinaire()
  const cellule = carte.closest('.sk-td-cell')
  const badge = cellule.querySelector('.sk-protection-badge')
  expect(badge).not.toBeNull()
  expect(badge.classList.contains('is-compact')).toBe(true)
  expect(badge.textContent.trim()).toBe('')
  expect(cellule.title).toContain('Verrouillée pour la paie')
  expect(carte.title).toContain('Verrouillée pour la paie')
  expect(node.textContent).not.toContain('Verrouillée pour la paie')
})

it('masque les règles au responsable dans les commandes de visibilité et le hub sans appeler la RPC des règles', async () => {
  preparerPlanning()
  localStorage.setItem('admin', JSON.stringify({ id: 'admin-1', role: 'manager', enterprise_id: 'ent-1' }))
  supabase.rpc.mockImplementation(async (nom, p) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseExceptions(p)
    return { data: null, error: { code: 'PGRST202' } }
  })
  await monterPlanning()
  expect(node.querySelector('.sk-planning-reglages')).toBeNull()
  await act(async () => node.querySelector('[aria-label="Gérer le planning"]').click())
  expect(modaleGestion().querySelector('[data-scope="regles"]')).toBeNull()
  expect(supabase.rpc.mock.calls.some(([nom]) => nom.startsWith('encheck_planning_regles_v1_'))).toBe(false)
})

it('ouvre les règles depuis le rang des contrôles de visibilité et lit la configuration de l’entreprise active', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, p) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseExceptions(p)
    if (nom === 'encheck_planning_regles_v1_lire') return { data: {
      entreprise_id: p.p_enterprise, protection_active: true, delai_jours: 30, revision: 2, peut_modifier: true,
    }, error: null }
    return { data: null, error: { code: 'PGRST202' } }
  })
  await monterPlanning()
  const bouton = node.querySelector('.sk-planning-reglages')
  expect(bouton).not.toBeNull()
  expect(bouton.textContent).toContain('Règles de modification')
  expect(bouton.closest('.sk-topbar')).toBeNull()
  expect(bouton.closest('.sk-plan-encadrement')).toBeNull()
  const barre = bouton.closest('.sk-planning-workspace-toolbar')
  expect(barre).not.toBeNull()
  expect(barre.firstElementChild.classList.contains('sk-visibility-controls')).toBe(true)
  const actions = barre.querySelector('.sk-planning-workspace-actions')
  expect(actions).not.toBeNull()
  const dupliquer = [...actions.querySelectorAll('button')]
    .find(action => action.textContent.includes('Dupliquer la semaine'))
  expect(dupliquer).toBeDefined()
  expect(dupliquer.closest('.sk-topbar')).toBeNull()
  expect(dupliquer.closest('.sk-plan-encadrement')).toBeNull()
  expect(bouton.classList.contains('sk-planning-action')).toBe(true)
  expect(dupliquer.classList.contains('sk-planning-action')).toBe(true)
  await act(async () => bouton.click())
  await vider()
  expect(modaleGestion()).toBeNull()
  const dialog = node.querySelector('[role="dialog"][aria-labelledby="regles-planning-titre"]')
  expect(dialog).not.toBeNull()
  expect(dialog.textContent).toContain('Règles vérifiées.')
  expect(dialog.textContent).toContain('Délai actif : 30 jours.')
  expect(dialog.textContent).not.toMatch(/serveur|révision/i)
  expect(supabase.rpc).toHaveBeenCalledWith('encheck_planning_regles_v1_lire', { p_enterprise: 'ent-1' })
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_regles_v1_enregistrer')).toBe(false)
})

it('route le planning général vers l’horaire appliqué par défaut de la bonne entreprise', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, p) => nom === 'encheck_horaire_exception_datee_lire' ? reponseExceptions(p) : { data: [], error: null })
  await monterPlanning()
  await act(async () => node.querySelector('[aria-label="Gérer le planning"]').click())
  await continuerGestion('entreprise')
  const dialog = node.querySelector('[role="dialog"][aria-label="Modèle de planning"]')
  expect(dialog).not.toBeNull()
  expect(dialog.textContent).toContain('Nouveau modèle glissable')
  expect(dialog.querySelectorAll('input[type="checkbox"]')[1].checked).toBe(true)
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_semaine_entreprise_lire')).toBe(false)
})

it('ouvre la semaine type entreprise depuis le hub, sans bouton séparé dans le dock', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, p) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseExceptions(p)
    if (nom === 'encheck_semaine_entreprise_lire') return { data: { revision: 0, jours: null }, error: null }
    if (nom === 'encheck_semaine_entreprise_version_lire') return { data: { revision_historique: '0', version: null }, error: null }
    return { data: [], error: null }
  })
  await monterPlanning()
  expect([...node.querySelectorAll('.sk-dock-add-btn')].map(button => button.textContent.trim())).toEqual(['Gérer les équipes', 'Gérer le planning'])
  await act(async () => node.querySelector('[aria-label="Gérer le planning"]').click())
  await continuerGestion('semaine-entreprise')
  const dialog = node.querySelector('[role="dialog"][aria-labelledby="semaine-entreprise-titre"]')
  expect(dialog).not.toBeNull()
  expect(dialog.textContent).toContain('Entreprise fixture')
  expect(dialog.textContent).toContain('Configuration séparée')
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_semaine_entreprise_lire')).toBe(true)
})

it('route les modèles vers le dock et leurs formulaires de création depuis le hub', async () => {
  preparerPlanning()
  supabase.rpc.mockImplementation(async (nom, p) => nom === 'encheck_horaire_exception_datee_lire' ? reponseExceptions(p) : { data: [], error: null })
  await monterPlanning()

  const masquer = node.querySelector('[aria-label="Masquer les modèles"]')
  await act(async () => masquer.click())
  expect(node.querySelector('#sk-planning-modeles').hidden).toBe(true)
  await act(async () => node.querySelector('[aria-label="Gérer le planning"]').click())
  await continuerGestion('modeles')
  expect(node.querySelector('#sk-planning-modeles').hidden).toBe(false)

  await act(async () => node.querySelector('[aria-label="Gérer le planning"]').click())
  await continuerGestion('horaire-entreprise')
  const horaireEntreprise = node.querySelector('[role="dialog"][aria-label="Modèle de planning"]')
  expect(horaireEntreprise).not.toBeNull()
  expect(horaireEntreprise.querySelectorAll('input[type="checkbox"]')[1].checked).toBe(false)

  await act(async () => node.querySelector('[aria-label="Fermer"]')?.click())
  await act(async () => node.querySelector('[aria-label="Gérer le planning"]').click())
  await continuerGestion('modele-personnalise')
  expect(node.textContent).toContain('Nouveau modèle En-Check')
})

it('affiche et sauvegarde un titre uniquement sur la case visée sans modifier le modèle ni les heures', async () => {
  const enterpriseId = '10000000-0000-4000-8000-000000000001'
  const employeeId = '30000000-0000-4000-8000-000000000001'
  const titreInitial = 'Garde de nuit'
  const titreFinal = 'Relève exceptionnelle'
  const workDays = [1, 2, 3, 4, 5, 6, 7]
  donnees.entreprisesParDefaut = [{ id: enterpriseId, name: 'Entreprise fixture', is_active: true, module_planning: true, timezone: 'UTC' }]
  donnees.employees = [{ id: employeeId, enterprise_id: enterpriseId, first_name: 'Test', last_name: 'PLANNING', is_active: true, enterprises: { module_planning: true } }]
  donnees.employeeSchedules = [{
    employee_id: employeeId, is_active: true, use_custom_hours: false, schedule_id: '40000000-0000-4000-8000-000000000001', custom_day_colors: {},
    work_schedules: {
      id: '40000000-0000-4000-8000-000000000001', enterprise_id: enterpriseId, name: 'Modèle partagé', is_active: true,
      start_time: '08:00:00', end_time: '17:00:00', work_days: workDays,
      has_break: false, break_start: null, break_end: null,
    },
  }]
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseExceptions(params)
    if (nom === 'encheck_planning_titres_cartes_lire') return {
      data: {
        entreprise_id: params.p_enterprise,
        employees: params.p_employees,
        du: params.p_du,
        au: params.p_au,
        complet: true,
        titres: [{ employee_id: employeeId, date: params.p_du, titre: titreInitial }],
      },
      error: null,
    }
    if (nom === 'encheck_planning_titre_carte_enregistrer') return {
      data: {
        enregistre: true, entreprise_id: params.p_enterprise, employee_id: params.p_employee,
        jour: params.p_jour, titre: params.p_titre,
      },
      error: null,
    }
    if (nom === 'encheck_planning_exception_historique_lire') return { data: { complet: true, du: params.p_du, au: params.p_au, historique: [] }, error: null }
    return { data: [], error: null }
  })

  await monterPlanning()
  const cartes = [...node.querySelectorAll('.sk-matrix-table tbody .sk-shift-card')]
  expect(cartes).toHaveLength(7)
  expect(cartes[0].querySelector('[data-titre-carte]').textContent).toBe(titreInitial)
  expect(cartes.slice(1).every(carte => carte.querySelector('[data-titre-carte]') === null)).toBe(true)
  expect(cartes.slice(1).every(carte => carte.textContent.includes('Modèle partagé'))).toBe(true)
  const totalAvant = node.querySelector('.sk-bottom-tampon').textContent

  await act(async () => cartes[0].click())
  await vider()
  const champ = modaleExceptionDatee().querySelector('#exception-titre-carte')
  expect(champ.value).toBe(titreInitial)
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(champ, titreFinal)
    champ.dispatchEvent(new Event('change', { bubbles: true }))
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => [...modaleExceptionDatee().querySelectorAll('button')].find(button => button.textContent.includes('Enregistrer le titre')).click())
  await vider()

  const ecritureTitre = supabase.rpc.mock.calls.find(([nom]) => nom === 'encheck_planning_titre_carte_enregistrer')
  expect(ecritureTitre?.[1]).toEqual({ p_enterprise: enterpriseId, p_employee: employeeId, p_jour: ecritureTitre?.[1].p_jour, p_titre: titreFinal })
  expect(ecritureTitre?.[1].p_jour).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_horaire_exception_datee_enregistrer' || nom === 'encheck_planning_exception_corriger_v1')).toBe(false)
  expect(donnees.employeeScheduleUpdates).toHaveLength(0)
  expect(node.querySelector('.sk-bottom-tampon').textContent).toBe(totalAvant)
  const cartesApres = [...node.querySelectorAll('.sk-matrix-table tbody .sk-shift-card')]
  expect(cartesApres[0].querySelector('[data-titre-carte]').textContent).toBe(titreFinal)
  expect(cartesApres.slice(1).every(carte => carte.querySelector('[data-titre-carte]') === null)).toBe(true)
  expect(cartesApres.slice(1).every(carte => carte.textContent.includes('Modèle partagé'))).toBe(true)

  await act(async () => [...node.querySelectorAll('[role="tablist"] button')].find(button => button.textContent.trim() === 'Mois').click())
  await vider()
  const titreMois = [...node.querySelectorAll('.sk-mois-titre-carte')].find(element => element.getAttribute('data-titre-carte') === titreFinal)
  expect(titreMois).not.toBeNull()
  await act(async () => titreMois.closest('.sk-mois-case').querySelector('.sk-mois-ouvrir').click())
  await vider()
  expect(node.querySelector('.sk-day-block-label [data-titre-carte]')?.textContent).toBe(titreFinal)
})

function dateLundiCourant() {
  const lundi = new Date()
  lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7))
  return `${lundi.getFullYear()}-${String(lundi.getMonth() + 1).padStart(2, '0')}-${String(lundi.getDate()).padStart(2, '0')}`
}

it('affiche un férié travaillé avec les horaires conservés et permet leur édition', async () => {
  preparerPlanning()
  const holiday = { id: 'holiday-pays', date: dateLundiCourant(), name: 'Fête nationale', is_worked: true, overtime_rate: 100 }
  HolidayService.getHolidaysForRange.mockResolvedValue([holiday])
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire'
    ? reponseExceptions(params)
    : { data: [], error: null })

  await monterPlanning()

  const carte = carteOrdinaire()
  expect(carte.textContent).toContain('Fête nationale')
  expect(carte.textContent).toContain('Travaillé')
  expect(carte.textContent).toContain('08:00')
  expect(carte.getAttribute('draggable')).toBe('true')
  expect(node.querySelector('.sk-bottom-tampon').textContent).toContain('63h')

  await act(async () => carte.click())
  await vider()
  expect(modaleExceptionDatee()).not.toBeNull()
  expect(modaleGestion()).toBeNull()
})

it('laisse choisir un horaire sur une date fériée encore vide', async () => {
  preparerPlanning()
  donnees.employeeSchedules[0].custom_work_days = [2, 3, 4, 5, 6, 7]
  const holiday = { id: 'holiday-entreprise', date: dateLundiCourant(), name: 'Jour de l’entreprise', is_worked: false }
  HolidayService.getHolidaysForRange.mockResolvedValue([holiday])
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire'
    ? reponseExceptions(params)
    : { data: [], error: null })

  await monterPlanning()

  const carte = carteOrdinaire()
  expect(carte.textContent).toContain('Jour de l’entreprise')
  expect(carte.textContent).not.toContain('08:00')
  await act(async () => carte.click())
  await vider()

  const modal = modaleExceptionDatee()
  const select = modal?.querySelector('#exception-etat')
  expect(select).not.toBeNull()
  expect(select.disabled).toBe(false)
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'travail')
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await vider()
  expect([...modal.querySelectorAll('input[type="time"]')]).toHaveLength(2)
})

it('préremplit une case vide avec un modèle via l’exception datée puis permet de la corriger', async () => {
  preparerPlanning()
  donnees.employeeSchedules[0].custom_work_days = [2, 3, 4, 5, 6, 7]
  const dateCible = dateLundiCourant()
  let exceptionEnregistree = null
  let revisionEnregistree = 0
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') {
      const jours = []
      for (let date = new Date(`${params.p_du}T00:00:00Z`); date.toISOString().slice(0, 10) <= params.p_au; date.setUTCDate(date.getUTCDate() + 1)) {
        const iso = date.toISOString().slice(0, 10)
        const exception = iso === dateCible ? exceptionEnregistree : null
        jours.push({ date: iso, statut: exception ? 'present' : 'absent', revision: exception ? revisionEnregistree : 0, exception })
      }
      return { data: {
        complet: true, du: params.p_du, au: params.p_au, jours,
        nombre_exceptions: jours.filter(jour => jour.statut === 'present').length,
      }, error: null }
    }
    if (nom === 'encheck_planning_exception_historique_lire') {
      return { data: { complet: true, du: params.p_du, au: params.p_au, historique: [] }, error: null }
    }
    if (nom === 'encheck_planning_exceptions_datees_v1_enregistrer') {
      const jour = params.p_jours[0]
      exceptionEnregistree = { etat: jour.etat, horaire: jour.horaire }
      revisionEnregistree = jour.revision_attendue + 1
      return { data: { enregistre: true, jours: [{ date: jour.date, revision: revisionEnregistree }] }, error: null }
    }
    return { data: [], error: null }
  })

  await monterPlanning()
  const ligne = [...node.querySelectorAll('.sk-matrix-table tbody tr')].find(tr => tr.querySelector('.sk-emp-name'))
  const celluleCible = ligne.querySelector('.sk-td-cell')
  expect(celluleCible.querySelector('.sk-empty-cell')).not.toBeNull()
  await act(async () => celluleCible.querySelector('.sk-empty-cell').click())
  await vider()
  expect(node.querySelector('.sk-choix-modeles')).not.toBeNull()
  await act(async () => node.querySelector('.sk-brick--choix').click())
  await vider()

  let modal = modaleExceptionDatee()
  expect(modal).not.toBeNull()
  expect(modal.textContent).toContain('Modèle « Matin » sélectionné')
  expect([...modal.querySelectorAll('input[type="time"]')].map(input => input.value)).toEqual(['08:00', '17:00', '12:00', '13:00'])
  expect(donnees.employeeScheduleUpserts).toHaveLength(0)

  await changerChamp(modal.querySelectorAll('input[type="time"]')[1], '18:00')
  const motif = modal.querySelector('#exception-motif')
  if (motif) await changerChamp(motif, 'Horaire vérifié et corrigé')
  const enregistrer = [...modal.querySelectorAll('button')].find(button => button.textContent.includes('Enregistrer cette date'))
  expect(enregistrer.disabled).toBe(false)
  await act(async () => enregistrer.click())
  await vider()

  const premiereEcriture = supabase.rpc.mock.calls.find(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')
  expect(premiereEcriture?.[1].p_jours[0]).toMatchObject({
    date: dateCible, revision_attendue: 0, etat: 'travail',
    horaire: { debut: '08:00', fin: '18:00', pause: true, pause_debut: '12:00', pause_fin: '13:00' },
  })
  expect(donnees.employeeScheduleUpserts).toHaveLength(0)
  const carteEnregistree = celluleCible.querySelector('.sk-shift-card')
  expect(carteEnregistree?.textContent).toContain('Horaire')
  expect(carteEnregistree?.textContent).not.toContain('Exception datée')
  expect(carteEnregistree?.textContent).toContain('18:00')

  await act(async () => carteEnregistree.click())
  await vider()
  modal = modaleExceptionDatee()
  expect([...modal.querySelectorAll('input[type="time"]')].map(input => input.value)).toEqual(['08:00', '18:00', '12:00', '13:00'])
  await changerChamp(modal.querySelectorAll('input[type="time"]')[1], '19:00')
  const motifCorrection = modal.querySelector('#exception-motif')
  if (motifCorrection) await changerChamp(motifCorrection, 'Correction après vérification')
  await act(async () => [...modal.querySelectorAll('button')].find(button => button.textContent.includes('Enregistrer cette date')).click())
  await vider()

  const ecritures = supabase.rpc.mock.calls.filter(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')
  expect(ecritures).toHaveLength(2)
  expect(ecritures[1][1].p_jours[0]).toMatchObject({ date: dateCible, revision_attendue: 1, horaire: { fin: '19:00' } })
  expect(donnees.employeeScheduleUpserts).toHaveLength(0)
})

it('exige motif et confirmation paie avant d’enregistrer un modèle prérempli sur une date établie', async () => {
  preparerPlanning()
  donnees.employeeSchedules[0].custom_work_days = [2, 3, 4, 5, 6, 7]
  supabase.rpc.mockImplementation(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseExceptions(params)
    if (nom === 'encheck_planning_exception_historique_lire') {
      return { data: { complet: true, du: params.p_du, au: params.p_au, historique: [] }, error: null }
    }
    if (nom === 'encheck_planning_exceptions_datees_v1_enregistrer') {
      const jour = params.p_jours[0]
      return { data: { enregistre: true, jours: [{ date: jour.date, revision: jour.revision_attendue + 1 }] }, error: null }
    }
    return { data: [], error: null }
  })

  await monterPlanning('etablie', { bulletin_protege: true })
  const celluleVide = node.querySelector('.sk-matrix-table tbody .sk-empty-cell')
  await act(async () => celluleVide.click())
  await vider()
  await act(async () => node.querySelector('.sk-brick--choix').click())
  await vider()

  const modal = modaleExceptionDatee()
  const motif = modal.querySelector('#exception-motif')
  const confirmation = modal.querySelector('.sk-date-correction-reason input[type="checkbox"]')
  const enregistrer = [...modal.querySelectorAll('button')].find(button => button.textContent.includes('Enregistrer cette date'))
  expect(modal.textContent).toContain('Un bulletin est établi')
  expect(motif).not.toBeNull()
  expect(confirmation).not.toBeNull()

  await act(async () => enregistrer.click())
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
  await changerChamp(motif, 'Correction paie vérifiée')
  await act(async () => enregistrer.click())
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)

  await act(async () => confirmation.click())
  expect(confirmation.checked).toBe(true)
  await act(async () => [...modal.querySelectorAll('button')].find(button => button.textContent.includes('Enregistrer cette date')).click())
  await vider()
  const ecriture = supabase.rpc.mock.calls.find(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')
  expect(ecriture?.[1]).toMatchObject({ p_motif: 'Correction paie vérifiée', p_confirmation: true })
  expect(donnees.employeeScheduleUpserts).toHaveLength(0)
})

it('déplace un horaire depuis une autre case vers le jour férié sans perdre son repère', async () => {
  preparerPlanning()
  const holiday = { id: 'holiday-dnd', date: dateLundiCourant(), name: 'Fête déplacée', is_worked: false }
  HolidayService.getHolidaysForRange.mockResolvedValue([holiday])
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire'
    ? reponseExceptions(params)
    : { data: [], error: null })

  await monterPlanning()
  const ligne = [...node.querySelectorAll('.sk-matrix-table tbody tr')].find(tr => tr.querySelector('.sk-emp-name'))
  const cellules = [...ligne.querySelectorAll('.sk-td-cell')]
  const cibleFeriee = cellules[0]
  const sourceOrdinaire = cellules[1]
  const carteSource = sourceOrdinaire.querySelector('.sk-shift-card')
  expect(carteOrdinaire().textContent).toContain('Fête déplacée')
  expect(carteSource.getAttribute('draggable')).toBe('true')

  await act(async () => carteSource.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true })))
  await act(async () => cibleFeriee.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true })))
  await vider()

  expect(cibleFeriee.querySelector('.sk-shift-card')?.textContent).toContain('Fête déplacée')
  expect(cibleFeriee.querySelector('.sk-shift-card')?.textContent).toContain('08:00')
  expect(sourceOrdinaire.querySelector('.sk-shift-card')).toBeNull()
})

it('relit le registre après une modification signalée depuis Jours fériés, sans recharger tout le Planning', async () => {
  preparerPlanning()
  HolidayService.getHolidaysForRange.mockResolvedValue([])
  supabase.rpc.mockImplementation(async (nom, params) => nom === 'encheck_horaire_exception_datee_lire'
    ? reponseExceptions(params)
    : { data: [], error: null })

  await monterPlanning()
  const appelsEntreprises = donnees.appels
  const appelsFeries = HolidayService.getHolidaysForRange.mock.calls.length
  expect(carteOrdinaire().textContent).not.toContain('Fête du registre')

  HolidayService.getHolidaysForRange.mockResolvedValue([{
    id: 'holiday-refresh', date: dateLundiCourant(), name: 'Fête du registre', is_worked: true,
  }])
  await act(async () => window.dispatchEvent(new CustomEvent(EVENEMENT_JOURS_FERIES_MODIFIES, {
    detail: { enterpriseId: 'ent-1', revision: 'test' },
  })))
  await vider()

  expect(HolidayService.getHolidaysForRange).toHaveBeenCalledTimes(appelsFeries + 1)
  expect(HolidayService.getHolidaysForRange).toHaveBeenLastCalledWith('ent-1', expect.any(String), expect.any(String), { strict: true })
  expect(donnees.appels).toBe(appelsEntreprises)
  expect(carteOrdinaire().textContent).toContain('Fête du registre')
})
