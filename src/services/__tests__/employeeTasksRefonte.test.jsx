// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EmployeeTasks from '../../pages/employee/EmployeeTasks'
import { ThemeProvider } from '../../contexts/ThemeContext'

const mock = vi.hoisted(() => ({ employee: null, tasks: [], error: null, seen: vi.fn(), start: vi.fn(), pause: vi.fn(), resume: vi.fn(), complete: vi.fn(), upload: vi.fn(), attach: vi.fn(), get: vi.fn(), toastError: vi.fn() }))
vi.mock('../../services/employeeAuthService', () => ({ default: { getEmployee: () => mock.employee, logout: vi.fn() } }))
vi.mock('react-hot-toast', () => ({ default: { error: mock.toastError, success: vi.fn() } }))
vi.mock('../../services/taskService', () => ({
  getEmployeeTasks: (...args) => mock.get(...args), markTaskAsSeen: (...args) => mock.seen(...args),
  startTask: (...args) => mock.start(...args), pauseTask: (...args) => mock.pause(...args), resumeTask: (...args) => mock.resume(...args),
  completeTask: (...args) => mock.complete(...args), uploadTaskAttachmentFile: (...args) => mock.upload(...args), addTaskAttachment: (...args) => mock.attach(...args),
  formatDuration: (seconds) => `${Math.floor(seconds / 60)}min ${String(seconds % 60).padStart(2, '0')}s`,
  getDeadlineStatus: () => ({ overdue: false, text: '' }),
  getPriorityLabel: (priority) => priority === 'high' ? 'Haute' : priority,
  getStatusLabel: (status) => ({ validated: 'Validée', rejected: 'Rejetée', completed: 'Terminée' }[status] || status),
}))
let host, root, path
const recordPath = value => { path = value }
function Observer() { recordPath(useLocation().pathname); return null }
async function render() { await act(async () => root.render(<ThemeProvider><MemoryRouter initialEntries={['/employee/taches']}><Observer /><EmployeeTasks /></MemoryRouter></ThemeProvider>)) }
const button = (label, container = host) => [...container.querySelectorAll('button')].find(el => el.textContent.trim() === label)
const makeTask = (id, status, extra = {}) => ({ id, status, title: `Tâche ${id}`, priority: 'high', task_type: 'individual', actual_duration_seconds: 60, ...extra })

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  mock.employee = { id: 'e1', first_name: 'Awa', enterprise: { name: 'Entreprise A' }, features: { gestion_taches: true } }
  mock.tasks = []; mock.error = null
  vi.clearAllMocks()
  mock.get.mockImplementation(async () => ({ data: mock.tasks, error: mock.error }))
  for (const fn of [mock.seen, mock.start, mock.pause, mock.resume, mock.complete, mock.attach]) fn.mockResolvedValue({ error: null })
  mock.upload.mockResolvedValue({ data: { file_url: 'https://example.org/proof' }, error: null })
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks() })

describe('Mes tâches — espace employé', () => {
  it('affiche les données et la navigation conditionnelle, puis filtre tous les statuts', async () => {
    mock.tasks = [makeTask('a', 'assigned', { task_type: 'team', team: { name: 'Terrain' }, description: 'Contrôle réel', requires_proof: true, comments: [{ id: 'c', author_type: 'admin', comment: 'À vérifier', created_at: '2026-11-01T09:00:00Z' }, { id: 'own', author_type: 'employee', author_id: 'e1', comment: 'Mon commentaire', created_at: '2026-11-01T09:00:00Z' }, { id: 'other', author_type: 'employee', author_id: 'other', comment: 'Commentaire autre', created_at: '2026-11-01T09:00:00Z' }], attachments: [{ id: 'f', file_url: 'https://example.org/p', file_name: 'preuve.pdf', uploaded_at: '2026-11-01T09:00:00Z' }] }), makeTask('b', 'cancelled')]
    await render()
    expect(mock.get).toHaveBeenCalledWith('e1', { includeTeamTasks: true, limit: 100 })
    expect(host.querySelector('.et-entete-papier h1').textContent).toBe('Mes tâches')
    expect(host.querySelector('[aria-current="page"]').textContent).toContain('Mes tâches')
    expect(host.textContent).not.toContain('Mes congés')
    for (const text of ['Équipe : Terrain', 'Contrôle réel', 'Preuve requise', 'À vérifier', 'Mon commentaire', 'preuve.pdf', 'Temps : 1min 00s']) expect(host.textContent).toContain(text)
    expect(host.textContent).not.toContain('Commentaire autre')
    expect(host.querySelector('.et-pieces a').href).toBe('https://example.org/p')
    const select = host.querySelector('#et-filtre')
    await act(async () => { select.value = 'cancelled'; select.dispatchEvent(new Event('change', { bubbles: true })) })
    expect([...host.querySelectorAll('.et-carte h2')].map(el => el.textContent)).toEqual(['Tâche b'])
    await act(async () => { select.value = 'paused'; select.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(host.textContent).toContain('Aucune tâche ne correspond')
  })
  it('conserve les actions contextuelles et leurs appels', async () => {
    mock.tasks = [makeTask('a', 'assigned'), makeTask('b', 'seen', { seen_at: 'yes' }), makeTask('c', 'in_progress'), makeTask('d', 'paused'), makeTask('e', 'completed'), makeTask('f', 'validated'), makeTask('g', 'rejected')]
    await render()
    const cards = host.querySelectorAll('.et-carte')
    await act(async () => button('Marquer vue', cards[0]).click())
    expect(mock.seen).toHaveBeenCalledWith('a', 'e1')
    await act(async () => button('Démarrer', cards[1]).click())
    expect(mock.start).toHaveBeenCalledWith('b', 'e1')
    await act(async () => button('Pause', cards[2]).click())
    expect(mock.pause).toHaveBeenCalledWith('c', 'e1')
    await act(async () => button('Reprendre', cards[3]).click())
    expect(mock.resume).toHaveBeenCalledWith('d', 'e1')
    expect(cards[4].textContent).toContain('En attente de validation admin')
    expect(cards[5].textContent).toContain('Tâche validée')
    expect(cards[6].textContent).toContain('Tâche rejetée')
  })
  it('soumet commentaire et preuves autorisées, puis respecte la réponse du service', async () => {
    mock.tasks = [makeTask('a', 'in_progress', { requires_proof: true, requires_comment: true, allow_document: true, allow_image: true, allow_camera_photo: true })]
    await render()
    await act(async () => button('Terminer').click())
    expect(host.querySelector('[role="dialog"]')).not.toBeNull()
    const dialog = host.querySelector('[role="dialog"]')
    expect(dialog.textContent).toContain('Une preuve est requise')
    const input = dialog.querySelector('[aria-label="Choisir un document"]')
    const file = new File(['données'], 'rapport.pdf', { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    expect(dialog.textContent).toContain('rapport.pdf')
    await act(async () => dialog.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mock.upload).toHaveBeenCalledWith(file, 'a', 'e1', 'document')
    expect(mock.attach).toHaveBeenCalledWith('a', 'e1', { file_url: 'https://example.org/proof' })
    expect(mock.complete).toHaveBeenCalledWith('a', 'e1', { comment: null })
    expect(host.querySelector('[role="dialog"]')).toBeNull()
  })
  it('garde la modale ouverte si la validation métier échoue et permet Échap', async () => {
    mock.tasks = [makeTask('a', 'in_progress', { requires_comment: true })]
    mock.complete.mockResolvedValue({ error: new Error('Commentaire requis') })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await render(); await act(async () => button('Terminer').click())
    await act(async () => host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mock.toastError).toHaveBeenCalledWith('Commentaire requis')
    expect(host.querySelector('[role="dialog"]')).not.toBeNull()
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(host.querySelector('[role="dialog"]')).toBeNull()
  })
  it('distingue erreur de chargement et liste vide, puis rafraîchit', async () => {
    mock.error = new Error('Panne')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await render()
    expect(host.querySelector('[role="alert"]').textContent).toContain('Impossible de charger')
    expect(host.textContent).not.toContain('Aucune tâche')
    mock.error = null
    await act(async () => button('Rafraîchir').click())
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(host.textContent).toContain('Vous n’avez aucune tâche')
  })
  it('redirige sans session et gère le thème', async () => {
    await render()
    await act(async () => host.querySelector('[aria-label="Passer en mode sombre"]').click())
    expect(document.documentElement.dataset.theme).toBe('dark')
    mock.employee = null
    await act(async () => root.unmount()); root = createRoot(host)
    await render()
    expect(path).toBe('/employee/login')
  })
})
