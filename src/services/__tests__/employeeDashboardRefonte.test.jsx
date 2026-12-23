// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EmployeeDashboard from '../../pages/employee/EmployeeDashboard'
import { ThemeProvider } from '../../contexts/ThemeContext'

const mock = vi.hoisted(() => ({ employee: null, responses: {}, calls: [], filters: [], logout: vi.fn() }))
vi.mock('../../services/employeeAuthService', () => ({ default: {
  getEmployee: () => mock.employee,
  refreshFeatures: async () => mock.employee,
  logout: (...args) => mock.logout(...args),
} }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: (table) => {
  mock.calls.push(table)
  const response = () => {
    const value = mock.responses[table]
    return typeof value === 'function' ? value() : value || { data: [], error: null }
  }
  const query = {}
  for (const method of ['select', 'eq', 'gte', 'lte', 'lt', 'order', 'or', 'is']) query[method] = (...args) => { mock.filters.push({ table, method, args }); return query }
  query.maybeSingle = async () => response()
  query.then = (resolve, reject) => Promise.resolve(response()).then(resolve, reject)
  return query
} }) }))
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }))

let host, root
function LocationObserver() {
  return <span data-testid="location-observer" data-path={useLocation().pathname} hidden />
}
const chemin = () => host.querySelector('[data-testid="location-observer"]')?.dataset.path
async function render() {
  await act(async () => root.render(<ThemeProvider><MemoryRouter initialEntries={['/employee/dashboard']}><LocationObserver /><EmployeeDashboard /></MemoryRouter></ThemeProvider>))
}
const button = (label) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-09T12:00:00Z'))
  mock.employee = { id: 'emp-1', enterprise_id: 'ent-1', first_name: 'Awa', last_name: 'Dosso', enterprise: { name: 'Entreprise A' }, features: { planning: true, conges: true, gestion_taches: true, fiches_paie: true, heures_supplementaires: true } }
  mock.calls = []
  mock.filters = []
  mock.logout.mockClear()
  mock.responses = {
    attendances: { data: [{ check_type: 'in', check_time: '2026-11-09T08:00:00Z' }, { check_type: 'out', check_time: '2026-11-09T10:00:00Z' }], error: null },
    employee_schedules: { data: { use_custom_hours: false, work_schedules: { name: 'Standard', start_time: '08:00:00', end_time: '17:00:00', has_break: true, break_start: '12:30:00', break_end: '13:30:00', work_days: [1, 2, 3, 4, 5], late_tolerance_minutes: 10 } }, error: null },
    leave_requests: { count: 2, error: null },
    employee_payslips: { data: [{ id: 'p1', period_start: '2026-10-01', period_end: '2026-10-31' }], error: null },
    tasks: { data: [{ id: 't1', status: 'assigned', assigned_employee_id: 'emp-1' }, { id: 't2', status: 'assigned', assigned_employee_id: 'other' }], error: null },
    team_members: { data: [], error: null },
  }
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('Tableau de bord de l’espace employé', () => {
  it('présente les données réelles, le planning et les modules actifs', async () => {
    await render()
    expect(host.querySelector('.edb-entete > .edb-entete-papier h1').textContent).toContain('Awa')
    expect(host.querySelector('.ed-marque')).toBeNull()
    expect(host.querySelector('.ed-entreprise')).not.toBeNull()
    expect(host.textContent).toContain('Entreprise A')
    expect(host.textContent).toContain('Départ enregistré')
    expect(host.textContent).toContain('08:00 – 17:00')
    expect(host.textContent).toContain('Pause prévue : 12:30 – 13:30')
    expect(host.textContent).toContain('2h00')
    expect(host.textContent).toContain('1 bulletin(s) disponible(s)')
    expect(host.querySelector('[aria-current="page"]').textContent).toContain('Tableau de bord')
    expect(host.textContent).not.toContain('Porto-Novo')
    expect(host.textContent).not.toContain('Signaler une absence')
  })

  it('ne compte pas une rectification établie non remise', async () => {
    mock.responses.employee_payslips.data.unshift({ id: 'r1', period_start: '2026-11-01', period_end: '2026-11-30', is_rectification: true, status: 'established' })
    await render()
    expect(host.textContent).toContain('1 bulletin(s) disponible(s)')
    expect(host.textContent).not.toContain('2 bulletin(s) disponible(s)')
  })

  it('conserve les données réelles de l’entreprise sans la marque En-Check', async () => {
    mock.employee.enterprise = { name: 'Une entreprise au nom très long et sans troncature', logo_url: '/logo-entreprise.png' }
    await render()
    const entreprise = host.querySelector('.ed-entreprise')
    expect(host.querySelector('.ed-marque')).toBeNull()
    expect(entreprise.querySelector('img').getAttribute('src')).toBe('/logo-entreprise.png')
    expect(entreprise.querySelector('strong').textContent).toBe(mock.employee.enterprise.name)
    expect(entreprise.textContent).toContain('Mon entreprise')
  })

  it('conserve le repli si l’entreprise ou son logo sont absents', async () => {
    mock.employee.enterprise = null
    await render()
    const entreprise = host.querySelector('.ed-entreprise')
    expect(entreprise.querySelector('img')).toBeNull()
    expect(entreprise.querySelector('strong').textContent).toBe('Mon espace')
  })

  it('masque les options désactivées et ne lit pas leurs données', async () => {
    mock.employee.features = {}
    await render()
    for (const libelle of ['Mes tâches', 'Mes congés', 'Mes horaires', 'Fiches de paie', 'Heures supplémentaires']) expect(host.textContent).not.toContain(libelle)
    expect(host.textContent).toContain('Mes informations')
    expect(mock.calls).not.toContain('employee_schedules')
    expect(mock.calls).not.toContain('employee_payslips')
    expect(mock.calls).not.toContain('tasks')
    expect(mock.calls).not.toContain('leave_requests')
  })

  it('utilise le jour et les heures de l’entreprise, même autour de minuit', async () => {
    vi.setSystemTime(new Date('2026-11-09T23:30:00Z'))
    mock.employee.enterprise_timezone = 'Africa/Porto-Novo'
    mock.responses.attendances = { data: [{ check_type: 'in', check_time: '2026-11-09T23:15:00Z' }], error: null }
    await render()
    expect(host.textContent).toContain('00:15')
    expect(host.textContent).toContain('Présent aujourd’hui')
    expect(mock.filters).toContainEqual({ table: 'attendances', method: 'gte', args: ['check_time', '2026-11-09T23:00:00.000Z'] })
    expect(mock.filters).toContainEqual({ table: 'attendances', method: 'lt', args: ['check_time', '2026-11-10T23:00:00.000Z'] })
  })

  it('garde le pointage lisible si une autre rubrique échoue', async () => {
    mock.responses.leave_requests = { count: null, error: { message: 'Erreur congés' } }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await render()
    expect(host.textContent).toContain('Départ enregistré')
    expect(host.textContent).toContain('08:00')
    expect(host.querySelector('[role="alert"]').textContent).toContain('pas pu être chargées')
  })

  it('distingue absence de pointage, jour de repos et planning absent', async () => {
    mock.responses.attendances = { data: [], error: null }
    mock.responses.employee_schedules.data.work_schedules.work_days = [2, 3]
    await render()
    expect(host.textContent).toContain('Pas encore pointé')
    expect(host.textContent).toContain('Non enregistrée')
    expect(host.textContent).toContain('Jour de repos')
    expect(host.textContent).toContain('Prochain jour travaillé : Mardi')
  })

  it('distingue un planning absent d’une erreur de lecture', async () => {
    mock.responses.employee_schedules = { data: null, error: null }
    await render()
    expect(host.textContent).toContain('Aucun planning défini')
    expect(host.textContent).not.toContain('Planning indisponible')
  })

  it('ne présente pas des zéros inventés quand la lecture échoue', async () => {
    mock.responses.attendances = { data: null, error: { message: 'Accès refusé' } }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await render()
    expect(host.querySelector('[role="alert"]').textContent).toContain('pas pu être chargées')
    expect(host.textContent).toContain('Indisponible')
    expect(host.textContent).not.toContain('Pas encore pointé')
  })

  it('navigue et permet de se déconnecter', async () => {
    await render()
    await act(async () => button('Mes informations').click())
    expect(chemin()).toBe('/employee/informations')
    await act(async () => button('Déconnexion').click())
    expect(mock.logout).toHaveBeenCalledOnce()
    expect(chemin()).toBe('/employee/login')
  })

  it('bascule le thème et affiche la navigation mobile', async () => {
    await render()
    await act(async () => host.querySelector('[aria-label="Passer en mode sombre"]').click())
    expect(document.documentElement.dataset.theme).toBe('dark')
    const ouvrir = host.querySelector('[aria-label="Ouvrir la navigation"]')
    await act(async () => ouvrir.click())
    expect(ouvrir.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelector('.ed-navigation').classList.contains('est-ouverte')).toBe(true)
    await act(async () => host.querySelector('.ed-fermer').click())
    expect(ouvrir.getAttribute('aria-expanded')).toBe('false')
  })
})
