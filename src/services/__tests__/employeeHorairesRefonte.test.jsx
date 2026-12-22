// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EmployeeHoraires from '../../pages/employee/EmployeeHoraires'
import { ThemeProvider } from '../../contexts/ThemeContext'

const mock = vi.hoisted(() => ({ employee: null, schedule: null, schedules: [], requests: [], holidays: [], publishedDays: [], rpc: vi.fn(), inserted: [], insertError: null, success: vi.fn(), error: vi.fn(), logout: vi.fn() }))
vi.mock('../../services/employeeAuthService', () => ({ default: { getEmployee: () => mock.employee, logout: mock.logout } }))
vi.mock('react-hot-toast', () => ({ default: { success: mock.success, error: mock.error } }))
vi.mock('../../lib/db', () => ({ db: () => ({ rpc: (...args) => mock.rpc(...args), from: table => {
  const q = {
    select: () => q, eq: () => q,
    maybeSingle: async () => ({ data: mock.schedule, error: null }),
    order: async () => ({ data: table === 'work_schedules' ? mock.schedules : mock.requests, error: null }),
    insert: async payload => { mock.inserted.push(payload); return { error: mock.insertError } },
  }
  return q
} }) }))
vi.mock('../../services/holidayService', () => ({ default: {
  getHolidaysForEnterprise: async () => mock.holidays,
  buildHolidaySet: hs => new Set(hs.map(h => h.date)),
  buildHolidayMap: hs => new Map(hs.map(h => [h.date, h])),
} }))
let host, root
function Observer() {
  return <span data-testid="location-observer" data-path={useLocation().pathname} hidden />
}
const currentPath = () => host.querySelector('[data-testid="location-observer"]')?.dataset.path
async function render() { await act(async () => root.render(<ThemeProvider><MemoryRouter initialEntries={['/employee/horaires']}><Observer /><EmployeeHoraires /></MemoryRouter></ThemeProvider>)) }
const click = async el => { expect(el).toBeTruthy(); await act(async () => el.click()) }
const byText = text => [...host.querySelectorAll('button')].find(el => el.textContent.trim() === text)
const inputValue = async (el, value) => { await act(async () => { const setter = Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set; setter.call(el, value); el.dispatchEvent(new Event('input', { bubbles:true })) }) }
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear(); mock.logout.mockClear()
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-09T12:00:00Z'))
  mock.employee = { id:'e1', enterprise_id:'ent1', method:'supabase', features:{ planning:true } }
  const work = { id:'s1', name:'Standard', start_time:'08:00:00', end_time:'17:00:00', has_break:true, break_start:'12:00:00', break_end:'13:00:00', work_days:[1,2,3,4,5], late_tolerance_minutes:15 }
  mock.schedule = { schedule_id:'s1', use_custom_hours:false, work_schedules:work }
  mock.schedules = [work]; mock.requests = [{id:'r1',created_at:'2026-11-03T10:00:00Z',status:'pending',use_custom_hours:true}]
  mock.holidays = [{id:'h1',date:'2026-11-11',name:'Férié test',is_worked:false}]
  mock.publishedDays = []
  mock.rpc.mockReset().mockImplementation(async (_name, { p_du, p_au }) => ({
    data: { complet: true, du: p_du, au: p_au, jours: mock.publishedDays }, error: null,
  }))
  mock.inserted = []; mock.insertError = null; mock.success.mockClear(); mock.error.mockClear()
  host=document.createElement('div'); document.body.append(host); root=createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.restoreAllMocks() })
describe('Mes horaires : présentation et fonctions existantes', () => {
  it('conserve les horaires, calendrier, demande en attente, fériés et détail du jour', async () => {
    await render()
    expect(host.querySelector('h1').textContent).toBe('Mes horaires')
    expect(host.querySelector('.hor-header-frame .hor-header')).not.toBeNull()
    expect(host.textContent).toContain('08:00 - 17:00'); expect(host.textContent).toContain('12:00 - 13:00')
    expect(host.textContent).toContain('Demande de modification en attente'); expect(host.textContent).toContain('Férié test')
    await click(host.querySelector('[aria-label*="11 novembre 2026"]'))
    expect(host.textContent).toContain('Détail du jour'); expect(host.textContent).toContain('Jour férié entreprise')
    await click(host.querySelector('[aria-label="Mois précédent"]')); expect(host.textContent).toContain('octobre 2026'); expect(host.textContent).not.toContain('Détail du jour')
    await click(host.querySelector('[aria-label="Mois suivant"]')); expect(host.textContent).toContain('novembre 2026')
  })
  it('utilise la navigation employé harmonisée, respecte les accès et permet le changement de thème', async () => {
    await render()
    const active = host.querySelector('.ed-navigation [aria-current="page"]')
    expect(active?.textContent).toContain('Mes horaires')
    expect(host.querySelector('.emp-sidebar')).toBeNull()
    expect(host.querySelector('.ed-navigation').textContent).toContain('Mes informations')
    expect(host.querySelector('.ed-navigation').textContent).not.toContain('Heures supplémentaires')
    expect(host.querySelector('.ed-navigation').textContent).not.toContain('Mes congés')
    expect(document.documentElement.dataset.theme).toBe('light')
    await click(host.querySelector('[aria-label="Passer en mode sombre"]'))
    expect(document.documentElement.dataset.theme).toBe('dark')
    await click(host.querySelector('[aria-label="Passer en mode clair"]'))
    expect(document.documentElement.dataset.theme).toBe('light')
    await click(host.querySelector('[aria-label="Ouvrir la navigation"]'))
    expect(host.querySelector('.ed-navigation').classList.contains('est-ouverte')).toBe(true)
    await click(host.querySelector('[aria-label="Fermer la navigation"]'))
    expect(host.querySelector('.ed-navigation').classList.contains('est-ouverte')).toBe(false)
  })
  it('conserve la déconnexion de la coque partagée', async () => {
    await render(); await click(byText('Déconnexion'))
    expect(mock.logout).toHaveBeenCalledOnce(); expect(currentPath()).toBe('/employee/login')
  })
  it('bascule en vue semaine sans perdre les horaires', async () => {
    await render(); await click(byText('Semaine'))
    expect(host.textContent).toContain('Vue hebdomadaire'); expect(host.textContent).toContain('Jour de repos')
    expect(byText('Semaine').getAttribute('aria-pressed')).toBe('true')
    await click(byText('Calendrier')); expect(host.querySelector('.hor-calendarGrid')).not.toBeNull()
  })
  it('affiche dans les deux vues les horaires et pauses propres à chaque date publiée', async () => {
    mock.publishedDays = [
      { date: '2026-11-09', etat: 'travail', debut: '08:00', fin: '16:00', pause: false, titre: 'Lundi', revision: 1 },
      { date: '2026-11-10', etat: 'travail', debut: '09:00', fin: '17:00', pause: true, pause_debut: '12:00', pause_fin: '13:00', titre: 'Mardi', revision: 1 },
      { date: '2026-11-11', etat: 'travail', debut: '07:00', fin: '15:00', pause: true, pause_debut: '11:30', pause_fin: '12:00', titre: 'Mercredi', revision: 1 },
      { date: '2026-11-12', etat: 'repos', titre: 'Repos', revision: 1 },
      { date: '2026-11-13', etat: 'absence', titre: 'Maladie', revision: 1 },
      { date: '2026-11-14', etat: 'conge', titre: 'Congé annuel', revision: 1 },
      { date: '2026-11-15', etat: 'sans_horaire', titre: 'Aucun horaire publié', revision: 1 },
    ]
    await render()

    expect(mock.rpc).toHaveBeenCalledWith('encheck_employee_planning_publications_lire', expect.objectContaining({ p_du: expect.any(String), p_au: expect.any(String) }))
    const tuesday = host.querySelector('[aria-label*="10 novembre 2026"]')
    expect(tuesday?.textContent).toContain('09:00 – 17:00')
    await click(tuesday)
    expect(host.querySelector('.hor-dayHighlightSub')?.textContent).toContain('Pause 12:00 - 13:00')

    await click(byText('Semaine'))
    const cards = [...host.querySelectorAll('.hor-weekCard')]
    expect(cards).toHaveLength(7)
    expect(cards[0].textContent).toContain('08:00 → 16:00')
    expect(cards[1].textContent).toContain('09:00 → 17:00')
    expect(cards[1].textContent).toContain('Pause 12:00 - 13:00')
    expect(cards[2].textContent).toContain('07:00 → 15:00')
    expect(cards[2].textContent).toContain('Pause 11:30 - 12:00')
    expect(cards[3].textContent).toContain('Jour de repos')
    expect(cards[4].textContent).toContain('Absence : Maladie')
    expect(cards[5].textContent).toContain('Congé : Congé annuel')
    expect(cards[6].textContent).toContain('Aucun horaire publié')
    expect(cards.filter(card => card.textContent.includes('Publié'))).toHaveLength(7)
  })
  it('affiche la publication même sans affectation récurrente', async () => {
    mock.schedule = null
    mock.publishedDays = [
      { date: '2026-11-09', etat: 'travail', debut: '08:30', fin: '16:30', pause: true, pause_debut: '12:30', pause_fin: '13:00', revision: 1 },
    ]
    await render()
    expect(host.textContent).not.toContain('Aucun horaire défini')
    expect(host.textContent).toContain('Planning publié')
    const monday = host.querySelector('[aria-label*="9 novembre 2026"]')
    expect(monday?.textContent).toContain('08:30 – 16:30')
    await click(monday)
    expect(host.querySelector('.hor-dayMiniValue')?.textContent).toBe('Planning publié')
    expect(host.querySelector('.hor-dayHighlightSub')?.textContent).toContain('Pause 12:30 - 13:00')
  })
  it('ne lit pas de publication sans session employé Supabase et explique la restriction', async () => {
    mock.employee.method = 'legacy'
    await render()
    expect(mock.rpc).not.toHaveBeenCalled()
    expect(host.textContent).toContain('Le planning publié n’est pas accessible avec cette méthode de connexion')
  })
  it('conserve la validation et envoie la demande de planning existant', async () => {
    await render(); const trigger=byText('Demander une modification'); trigger.focus(); await click(trigger)
    const dialog=host.querySelector('[role="dialog"]'); expect(dialog).not.toBeNull(); expect(document.activeElement.getAttribute('aria-label')).toBe('Fermer')
    await click(byText('Envoyer')); expect(mock.error).toHaveBeenCalledWith('Veuillez expliquer votre demande'); expect(mock.inserted).toHaveLength(0)
    await inputValue(host.querySelector('#hor-request-reason'), 'Besoin familial')
    await click(byText('Envoyer'))
    expect(mock.inserted).toHaveLength(1); expect(mock.inserted[0]).toMatchObject({ employee_id:'e1', enterprise_id:'ent1', current_schedule_id:'s1', requested_schedule_id:'s1', use_custom_hours:false, reason:'Besoin familial', status:'pending' })
    expect(mock.success).toHaveBeenCalled(); expect(host.querySelector('[role="dialog"]')).toBeNull(); expect(document.activeElement).toBe(trigger)
  })
  it('envoie les horaires personnalisés et conserve la modale ouverte en cas d’erreur', async () => {
    vi.spyOn(console,'error').mockImplementation(() => {})
    await render(); await click(byText('Demander une modification')); await click(byText('Horaire personnalisé'))
    await inputValue(host.querySelector('#hor-request-start'),'09:30'); await inputValue(host.querySelector('#hor-request-reason'),'Études')
    mock.insertError = new Error('RLS'); await click(byText('Envoyer'))
    expect(mock.inserted[0]).toMatchObject({ use_custom_hours:true, requested_start_time:'09:30:00', requested_schedule_id:null, reason:'Études', requested_work_days:[1,2,3,4,5] })
    expect(mock.error).toHaveBeenCalledWith('Erreur lors de l’envoi'); expect(host.querySelector('[role="dialog"]')).not.toBeNull()
    await act(async () => host.querySelector('[role="dialog"]').dispatchEvent(new KeyboardEvent('keydown',{ key:'Escape',bubbles:true })))
    expect(host.querySelector('[role="dialog"]')).toBeNull()
  })
  it('garde les états sans planning et le verrou de fonctionnalité', async () => {
    mock.schedule=null; await render(); expect(host.textContent).toContain('Aucun horaire défini')
    await act(async () => root.unmount()); root=createRoot(host); mock.employee.features.planning=false
    await render(); expect(currentPath()).toBe('/employee/dashboard')
  })
})
