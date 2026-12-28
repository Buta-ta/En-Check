// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import EmployeeConges from '../../pages/employee/EmployeeConges'
import { ThemeProvider } from '../../contexts/ThemeContext'

const mock = vi.hoisted(() => ({ employee: null, requests: [], absences: [], requestError: null, calls: [], balance: null, balanceError: false, holidays: [], holidayError: false, uploadError: null, toastError: vi.fn(), toastSuccess: vi.fn(), calculate: vi.fn() }))
vi.mock('../../services/employeeAuthService', () => ({ default: { getEmployee: () => mock.employee, logout: vi.fn() } }))
vi.mock('react-hot-toast', () => ({ default: { error: mock.toastError, success: mock.toastSuccess } }))
vi.mock('../../services/leaveBalanceService', () => ({ default: { calculateBalance: (...args) => mock.calculate(...args) } }))
vi.mock('../../services/holidayService', () => ({ default: {
  getHolidaysForEnterprise: vi.fn(async () => { if (mock.holidayError) throw new Error('Panne jours fériés'); return mock.holidays }),
  getHolidaysForRange: vi.fn(async () => { if (mock.holidayError) throw new Error('Panne jours fériés'); return mock.holidays }),
  buildHolidaySet: vi.fn(() => new Set()), countWorkingDays: vi.fn(() => 2),
} }))
vi.mock('../../lib/db', () => ({ db: () => ({
  rpc: async name => ({ data: name === 'encheck_mes_absences' ? mock.absences : [], error: null }),
  from: table => {
    let action = 'read'
    const q = {}
    q.select = () => q
    q.eq = (key, value) => { mock.calls.push([table, 'eq', key, value]); return q }
    q.order = async () => ({ data: mock.requests, error: mock.requestError })
    q.insert = data => { action = 'insert'; mock.calls.push([table, 'insert', data]); return q }
    q.delete = () => { action = 'delete'; mock.calls.push([table, 'delete']); return q }
    q.single = async () => ({ data: { id: 'new-request' }, error: null })
    q.then = (resolve, reject) => Promise.resolve({ data: null, error: null, action }).then(resolve, reject)
    return q
  },
  auth: { getSession: async () => ({ data: { session: { access_token: 'test' } }, error: null }) },
  storage: { from: bucket => ({
    upload: async (name, file, options) => { mock.calls.push([bucket, 'upload', file, options]); return { error: mock.uploadError } },
    createSignedUrl: async name => ({ data: { signedUrl: `https://example.org/signed/${name}` }, error: null }),
    getPublicUrl: name => ({ data: { publicUrl: `https://example.org/documents/${name}` } }),
    remove: async paths => { mock.calls.push([bucket, 'remove', paths]); return { error: null } },
  }) },
}) }))
let host, root, path
const recordPath = value => { path = value }
function Observer() { recordPath(useLocation().pathname); return null }
async function render() { await act(async () => root.render(<ThemeProvider><MemoryRouter initialEntries={['/employee/conges']}><Observer /><EmployeeConges /></MemoryRouter></ThemeProvider>)) }
const button = (label, area = host) => [...area.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const click = async b => act(async () => b.click())
function setInput(input, value) { const setter = Object.getOwnPropertyDescriptor(input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set; setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })) }
const request = (id, status, extra = {}) => ({ id, status, leave_type: 'conge_paye', start_date: '2027-02-10', end_date: '2027-02-12', reason: 'Repos prévu', created_at: '2027-01-01T12:00:00Z', ...extra })
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.clearAllMocks(); localStorage.clear()
  mock.employee = { id: 'e1', enterprise_id: 'ent1', first_name: 'Awa', last_name: 'Exemple', enterprise: { name: 'Entreprise' }, features: { conges: true } }
  mock.calculate.mockImplementation(async () => { if (mock.balanceError) throw new Error('Panne solde'); return mock.balance })
  mock.requests = []; mock.absences = []; mock.requestError = null; mock.balance = { total_acquired: 25, total_taken: 9, total_pending: 3, pending_calendar_days: 4, balance: 13, calculation_details: { leave_days_per_month: 2.5 } }; mock.balanceError = false; mock.holidays = []; mock.holidayError = false; mock.calls = []; mock.uploadError = null
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks() })

describe('Mes congés — refonte employé', () => {
  it('affiche soldes et données authentiques, navigation conditionnelle, filtres et pièces', async () => {
    mock.requests = [request('a', 'en_attente', { document_url: 'https://example.org/storage/v1/object/public/documents/leave_requests/e1/proof.pdf' }), request('b', 'approuve', { review_comment: 'Bon congé' }), request('c', 'refuse', { review_comment: 'À revoir' })]
    await render()
    expect(mock.calculate).toHaveBeenCalledWith('e1', new Date().getFullYear(), { employeeReadOnly: true })
    expect(host.querySelector('[aria-current="page"]').textContent).toContain('Mes congés')
    expect(host.textContent).not.toContain('Mes tâches')
    for (const word of ['25 j', '9 j', '3 j', '13 j', '4 j calendaires', '2.5 jour(s) acquis', 'Repos prévu', 'Bon congé', 'À revoir', '3 jours calendaires']) expect(host.textContent).toContain(word)
    expect(host.querySelectorAll('.ec-carte')).toHaveLength(3)
    expect(host.querySelectorAll('.ec-actions button')).toHaveLength(2)
    await click(button('Approuvées 1'))
    expect(host.querySelectorAll('.ec-carte')).toHaveLength(1)
    expect(host.textContent).toContain('Bon congé'); expect(host.textContent).not.toContain('À revoir')
    await click(button('Refusées 1')); expect(host.textContent).toContain('À revoir')
  })
  it('affiche les absences enregistrées pour le salarié', async () => {
    mock.absences = [{id:'absence-1',start_date:'2026-12-01',end_date:'2026-12-03',reason:'maladie',status:'approuve'}]
    await render()
    expect(host.textContent).toContain('Mes absences')
    expect(host.textContent).toContain('Maladie ou arrêt de travail')
    expect(host.textContent).toContain('1 déc.')
  })
  it('gère jours fériés et absence de demandes', async () => {
    mock.holidays = [{ id:'h', name:'Fête', date:'2099-01-01', is_worked:false }, { id:'w', name:'Travaillé', date:'2099-01-02', is_worked:true }]
    await render(); await click(button('Jours fériés (1)'))
    expect(host.textContent).toContain('Fête'); expect(host.textContent).not.toContain('Travaillé')
    expect(host.textContent).toContain('Vous n’avez pas encore soumis')
  })
  it('distingue les erreurs des listes et soldes vides', async () => {
    mock.requestError = new Error('Panne'); mock.balanceError = true; mock.holidayError = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await render(); expect(host.textContent).toContain('Impossible de charger vos demandes'); expect(host.textContent).not.toContain('Aucune demande'); expect(host.textContent).toContain('Indisponible')
    await click(button('Jours fériés')); expect(host.textContent).toContain('Impossible de charger les jours fériés')
    mock.requestError = null; await click(button('Réessayer')); expect(host.textContent).toContain('Aucune demande')
  })
  it('formulaire préserve le décompte, le fichier et la création de demande et notification', async () => {
    mock.holidays = [{ id:'h', name:'Fête', date:'2099-01-02', is_worked:false }]
    await render(); await click(button('Nouvelle demande'))
    const dialog = host.querySelector('[role="dialog"]')
    const dates = dialog.querySelectorAll('input[type="date"]')
    await act(async () => { setInput(dates[0], '2099-01-01'); setInput(dates[1], '2099-01-03') })
    expect(dialog.textContent).toContain('Durée calendaire : 3 jours')
    expect(dialog.textContent).toContain('2 jours ouvrés décomptés')
    expect(dialog.textContent).toContain('Fête')
    const file = new File(['preuve'], 'preuve.pdf', { type:'application/pdf' })
    const fileInput = dialog.querySelector('input[type="file"]')
    Object.defineProperty(fileInput, 'files', { configurable:true, value:[file] })
    await act(async () => fileInput.dispatchEvent(new Event('change', { bubbles:true })))
    expect(dialog.textContent).toContain('preuve.pdf')
    await act(async () => dialog.querySelector('form').dispatchEvent(new Event('submit', { bubbles:true, cancelable:true })))
    const insert = mock.calls.find(c => c[0] === 'leave_requests' && c[1] === 'insert')
    expect(insert[2]).toMatchObject({ employee_id:'e1', enterprise_id:'ent1', start_date:'2099-01-01', end_date:'2099-01-03', status:'en_attente' })
    expect(insert[2].document_url).toContain('leave_requests/e1/')
    expect(mock.calls.find(c => c[0] === 'documents' && c[1] === 'upload')[2]).toBe(file)
    expect(mock.calls.find(c => c[0] === 'notifications' && c[1] === 'insert')[2]).toMatchObject({ related_id:'new-request', type:'leave_request' })
    expect(host.querySelector('[role="dialog"]')).toBeNull()
    expect(mock.calculate).toHaveBeenCalledTimes(2)
    expect(mock.calculate).toHaveBeenLastCalledWith('e1', new Date().getFullYear(), { employeeReadOnly: true })
  })
  it('refuse fichier invalide et ferme la modale avec Échap', async () => {
    await render(); await click(button('Nouvelle demande'))
    const input = host.querySelector('input[type="file"]')
    Object.defineProperty(input, 'files', { configurable:true, value:[new File(['x'], 'mauvais.txt', {type:'text/plain'})] })
    await act(async () => input.dispatchEvent(new Event('change', {bubbles:true})))
    expect(mock.toastError).toHaveBeenCalledWith('Format non supporté. JPG, PNG, WebP ou PDF uniquement.')
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true})))
    expect(host.querySelector('[role="dialog"]')).toBeNull()
  })
  it('visualise les justificatifs et confirme seulement les annulations en attente', async () => {
    mock.requests = [request('a', 'en_attente', {document_url:'https://example.org/storage/v1/object/public/documents/leave_requests/e1/proof.pdf'}),request('b','approuve')]
    await render(); await click(button('Voir le justificatif'))
    expect(host.querySelector('iframe').title).toBe('Justificatif PDF')
    expect(host.querySelector('[role="dialog"] a[download]').href).toContain('proof.pdf')
    await click(host.querySelector('[aria-label="Fermer"]'))
    await click(button('Annuler la demande'))
    const dialog = host.querySelector('[role="dialog"]'); expect(dialog.textContent).toContain('définitivement supprimée'); expect(dialog.textContent).toContain('justificatif joint')
    await click(button('Annuler la demande', dialog))
    expect(mock.calls).toContainEqual(['leave_requests', 'delete'])
    expect(mock.calls).toContainEqual(['leave_requests', 'eq', 'employee_id', 'e1'])
    expect(mock.calls.some(c => c[0] === 'documents' && c[1] === 'remove')).toBe(true)
    expect(mock.calculate).toHaveBeenCalledTimes(2)
    expect(mock.calculate).toHaveBeenLastCalledWith('e1', new Date().getFullYear(), { employeeReadOnly: true })
  })
  it('respecte le verrou de fonctionnalité et le thème', async () => {
    await render(); await click(host.querySelector('[aria-label="Passer en mode sombre"]')); expect(document.documentElement.dataset.theme).toBe('dark')
    mock.employee.features.conges = false
    await act(async () => root.unmount()); root = createRoot(host); await render(); expect(path).toBe('/employee/dashboard')
  })
})
