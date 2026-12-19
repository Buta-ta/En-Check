// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import EmployeeHeures from '../../pages/employee/EmployeeHeures'
import { ThemeProvider } from '../../contexts/ThemeContext'

const mock = vi.hoisted(() => ({ employee:null, attendances:[], attendanceError:null, scheduleError:null, settingsError:null, holidayError:null, waits:{}, calls:[], pauses:[], rpcError:null }))
vi.mock('../../services/employeeAuthService', () => ({ default:{ getEmployee:() => mock.employee, logout:vi.fn() } }))
vi.mock('../../lib/db', () => ({ db:() => ({
  rpc: async () => ({ data:mock.pauses, error:mock.rpcError }),
  from: table => {
    const q = {}; let start = ''
    for (const method of ['select','eq','lte']) q[method] = (...args) => { mock.calls.push([table, method, ...args]); return q }
    q.gte = (...args) => { mock.calls.push([table, 'gte', ...args]); if (table === 'attendances') start = args[1]; return q }
    q.maybeSingle = async () => ({ data:null, error:mock.scheduleError })
    q.order = async () => {
      if (mock.waits[start]) return await mock.waits[start]
      return { data:mock.attendances.filter(p => !start || p.check_time.slice(0,7) === start.slice(0,7)), error:mock.attendanceError }
    }
    return q
  },
}) }))
//  ⚖️ ROUND 184 — l'écran lit désormais le seuil d'appariement en base
//  (`chargerSeuilsPointage`), qui importe `lib/supabase` dynamiquement. Sans ce
//  mock, la lecture partait sur un vrai client et l'écran restait sur
//  « Chargement… ». On sert la même table que le `db` simulé ci-dessus.
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: table => ({
      select: () => ({
        or: async () => ({ data: table === 'encheck_reglages_pointage' ? [] : [], error: null }),
        is: async () => ({ data: [], error: null }),
      }),
    }),
  },
}))
vi.mock('../../services/featureService', async importOriginal => {
  const original = (await importOriginal()).default
  return { default: {
    getOvertimeSettings: vi.fn(async (_id, options) => { mock.calls.push(['settings',options]); if (mock.settingsError) throw mock.settingsError; return original.getDefaultOvertimeSettings() }),
    loadSchedules: vi.fn(async (_id, options) => { mock.calls.push(['schedules',options]); return [] }),
    calculateOvertimeForEmployeeDay: args => original.calculateOvertimeForEmployeeDay(args),
    formatOvertimeDisplay: seconds => original.formatOvertimeDisplay(seconds),
  } }
})
vi.mock('../../services/holidayService', async importOriginal => {
  const original = (await importOriginal()).default
  return { default: {
    getHolidaysForRange: vi.fn(async (_id, start, _end, options) => { mock.calls.push(['holidays',start,options]); if (mock.holidayError) throw mock.holidayError; return [{id:'h',date:'2026-11-03',name:'Fête',is_worked:false,overtime_rate:100}] }),
    buildHolidayMap: holidays => original.buildHolidayMap(holidays),
  } }
})
let host, root
function Observer() {
  return <span data-testid="location-observer" data-path={useLocation().pathname} hidden />
}
const currentPath = () => host.querySelector('[data-testid="location-observer"]')?.dataset.path
async function render() { await act(async () => root.render(<ThemeProvider><MemoryRouter initialEntries={['/employee/heures']}><Observer /><EmployeeHeures /></MemoryRouter></ThemeProvider>)) }
const click = async selector => act(async () => host.querySelector(selector).click())
const at = (day, time, type) => ({ check_time:`2026-11-${day}T${time}:00.000Z`, check_type:type })
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-30T12:00:00Z'))
  mock.employee={ id:'e1', enterprise_id:'ent1', first_name:'Awa', enterprise:{name:'Entreprise'}, features:{ heures_supplementaires:true } }
  mock.attendances=[at('02','08:00','in'),at('02','18:00','out'),at('03','08:00','in'),at('03','12:00','out')]
  mock.attendanceError=null; mock.scheduleError=null; mock.settingsError=null; mock.holidayError=null; mock.calls=[]; mock.waits={}; mock.rpcError=null
  mock.pauses=[{ id:'p1',jour:'2026-11-02',debut:'2026-11-02T12:00:00Z',fin:'2026-11-02T12:30:00Z',duree_minutes:30,statut:'reelle' }, { id:'p2',jour:'2026-11-03',debut:'2026-11-03T12:00:00Z',fin:null,statut:'reelle',anomalie:'sans_reprise' }]
  host=document.createElement('div'); document.body.append(host); root=createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('Heures supplémentaires — portail employé', () => {
  it('affiche le mois réel, les pointages, le calcul central, les jours fériés et les pauses', async () => {
    await render()
    expect(host.querySelector('[aria-current="page"]').textContent).toContain('Heures supplémentaires')
    expect(host.textContent).not.toContain('Mes congés')
    expect(host.querySelector('h1').textContent).toBe('Heures supplémentaires')
    expect(host.textContent).toContain('novembre 2026')
    expect(host.textContent).toContain('14h00')
    expect(host.textContent).toContain('Fête')
    expect(host.textContent).toContain('+100 %')
    expect(host.querySelectorAll('.eh-table:not(.eh-table--pauses) tbody tr')).toHaveLength(2)
    expect(host.querySelector('.eh-pauses').textContent).toContain('2 pauses enregistrées')
    expect(host.querySelector('.eh-pauses').textContent).toContain('Sans reprise enregistrée')
    expect(host.querySelector('.eh-pauses').textContent).toContain('en cours')
    expect(host.querySelector('.eh-pauses').textContent).not.toContain('Fin de journée')
    expect(mock.calls).toContainEqual(['settings',{strict:true}])
    expect(mock.calls).toContainEqual(['schedules',{strict:true}])
    expect(mock.calls).toContainEqual(['holidays','2026-11-01',{strict:true}])
    expect(host.querySelector('[aria-label="Mois suivant"]').disabled).toBe(true)
  })
  it('navigue correctement depuis un 30 ou 31 et distingue le mois vide', async () => {
    await render(); await click('[aria-label="Mois précédent"]')
    expect(host.textContent).toContain('octobre 2026')
    expect(host.textContent).toContain('Aucun pointage')
    await click('[aria-label="Mois suivant"]'); expect(host.textContent).toContain('novembre 2026')
  })
  it('n’affiche pas des zéros en cas de panne et permet de réessayer', async () => {
    mock.attendanceError = new Error('refus'); vi.spyOn(console,'error').mockImplementation(() => {})
    await render(); expect(host.querySelector('[role="alert"]').textContent).toContain('Impossible de charger')
    expect(host.querySelector('.eh-resume').textContent).toContain('Indisponible')
    expect(host.textContent).not.toContain('Aucun pointage')
    mock.attendanceError=null; await act(async () => [...host.querySelectorAll('button')].find(b=>b.textContent==='Réessayer').click())
    expect(host.querySelector('[role="alert"]')).toBeNull(); expect(host.textContent).toContain('14h00')
  })
  it('ne calcule pas de montants fictifs quand les règles, horaires ou jours fériés échouent', async () => {
    vi.spyOn(console,'error').mockImplementation(() => {})
    mock.settingsError = new Error('panne réglages'); await render()
    expect(host.querySelector('[role="alert"]')).not.toBeNull()
    mock.settingsError = null; mock.scheduleError = new Error('panne planning')
    await act(async () => [...host.querySelectorAll('button')].find(b=>b.textContent==='Réessayer').click())
    expect(host.querySelector('[role="alert"]')).not.toBeNull()
    mock.scheduleError = null; mock.holidayError = new Error('panne jours fériés')
    await act(async () => [...host.querySelectorAll('button')].find(b=>b.textContent==='Réessayer').click())
    expect(host.querySelector('[role="alert"]')).not.toBeNull()
  })
  it('ignore la réponse tardive d’un mois abandonné', async () => {
    let resolve
    mock.waits['2026-11-01T00:00:00.000Z'] = new Promise(r => {resolve=r})
    await render(); expect(host.querySelector('[role="status"]').textContent).toContain('Chargement')
    await click('[aria-label="Mois précédent"]'); expect(host.textContent).toContain('octobre 2026'); expect(host.textContent).toContain('Aucun pointage')
    await act(async () => resolve({data:mock.attendances,error:null}))
    expect(host.textContent).toContain('octobre 2026'); expect(host.textContent).toContain('Aucun pointage'); expect(host.textContent).not.toContain('14h00')
  })
  it('masque la section de pauses indisponibles et protège la route', async () => {
    mock.rpcError = new Error('pauses indisponibles'); await render(); expect(host.querySelector('.eh-pauses')).toBeNull(); expect(host.textContent).toContain('14h00')
    mock.employee.features.heures_supplementaires=false
    await act(async () => root.unmount()); root=createRoot(host); await render(); expect(currentPath()).toBe('/employee/dashboard')
  })
})
