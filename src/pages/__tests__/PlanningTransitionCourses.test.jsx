// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'

const donnees = vi.hoisted(() => ({ entreprises: [], plannings: [], attendances: [], employees: [], entreprisesParDefaut: [], rafraichir: null, appels: 0 }))
vi.mock('../../lib/supabase', () => {
  const client = {
    from(table) {
      const query = {}
      for (const nom of ['select', 'eq', 'in', 'gte', 'lte', 'lt', 'order', 'range', 'is', 'not', 'or', 'abortSignal']) query[nom] = () => query
      query.then = (resolve, reject) => {
        if (table === 'enterprises') donnees.appels++
        const resultat = table === 'enterprises' && donnees.entreprises.length
          ? donnees.entreprises.shift()
          : table === 'work_schedules' && donnees.plannings.length
            ? donnees.plannings.shift()
            : table === 'attendances' && donnees.attendances.length
              ? donnees.attendances.shift()
              : Promise.resolve({ data: table === 'enterprises' ? donnees.entreprisesParDefaut : table === 'employees' ? donnees.employees : [], error: null, count: table === 'employees' ? donnees.employees.length : 0 })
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
import FeatureService from '../../services/featureService'
import HolidayService from '../../services/holidayService'
import MotifsAbsenceService from '../../services/motifsAbsenceService'

let root, node
const attente = () => { let resolve, reject; const promise = new Promise((r, j) => { resolve = r; reject = j }); return { promise, resolve, reject } }
async function vider() { await act(async () => { for (let i = 0; i < 35; i++) await Promise.resolve() }) }
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('admin', JSON.stringify({ id: 'admin-1', role: 'admin', enterprise_id: 'ent-1' }))
  donnees.entreprises = []; donnees.plannings = []; donnees.attendances = []; donnees.employees = []; donnees.entreprisesParDefaut = []; donnees.rafraichir = null; donnees.appels = 0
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

it('propose la nouvelle modale en aperçu sans activer la lecture versionnée ni sauvegarder', async () => {
  const { supabase } = await import('../../lib/supabase')
  supabase.rpc.mockClear()
  donnees.entreprisesParDefaut = [{ id: 'ent-1', name: 'Entreprise', is_active: true, module_planning: true }]
  await act(async () => root.render(<MemoryRouter><Planning /></MemoryRouter>))
  await vider()
  const ouvrir = [...node.querySelectorAll('button')].find(b => b.textContent === 'Voir la nouvelle modale')
  expect(ouvrir).toBeTruthy()
  const appelsAvant = supabase.rpc.mock.calls.length
  await act(async () => ouvrir.click())
  expect(node.querySelector('[role="dialog"]').textContent).toContain('Aperçu vierge')
  expect(node.querySelectorAll('.sem-jour')).toHaveLength(7)
  expect(node.querySelector('.sem-formulaire button[type="submit"]')).toBeNull()
  await act(async () => node.querySelector('.sem-formulaire').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(supabase.rpc).toHaveBeenCalledTimes(appelsAvant)
  await act(async () => node.querySelector('.sem-fermer').click())
  expect(node.querySelector('.sem-formulaire')).toBeNull()
})

it.each([false, null])('ne propose pas la modale quand l’option Planning vaut %s', async modulePlanning => {
  donnees.entreprisesParDefaut = [{ id: 'ent-1', name: 'Entreprise', is_active: true, module_planning: modulePlanning }]
  await act(async () => root.render(<MemoryRouter><Planning /></MemoryRouter>))
  await vider()
  expect(node.textContent).not.toContain('Voir la nouvelle modale')
  expect(node.querySelector('.sem-formulaire')).toBeNull()
})
