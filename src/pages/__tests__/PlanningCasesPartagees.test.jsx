// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'

const donnees = vi.hoisted(() => ({ modulePlanning:true, employees:[] }))
vi.mock('../../lib/supabase', () => {
  const client = {
    from(table) {
      const q = {}
      for (const m of ['select','eq','in','gte','lte','lt','order','range','is','not','or','abortSignal']) q[m] = () => q
      q.then = (resolve, reject) => Promise.resolve({ data:table === 'enterprises' ? [{ id:'ent-1',name:'Entreprise',is_active:true,timezone:'UTC',module_planning:donnees.modulePlanning }] : table === 'employees' ? donnees.employees : [], error:null, count:table === 'employees' ? donnees.employees.length : 0 }).then(resolve,reject)
      q.catch = reject => q.then(x => x,reject)
      return q
    },
    rpc:vi.fn(), channel:vi.fn(() => ({ on() { return this }, subscribe() { return this } })), removeChannel:vi.fn(),
  }
  return { supabase:client, supabaseEmployee:client, default:client }
})
vi.mock('../../contexts/ThemeContext', () => ({ useTheme:() => ({ darkMode:false, toggleTheme:vi.fn() }) }))
vi.mock('../../hooks/useVoyantCloche', () => ({ default:() => ({}) }))
vi.mock('../../hooks/useDirectPointages', () => ({ default:() => ({ etat:'desactive' }) }))
vi.mock('../../hooks/useLoadingMinimum', () => ({ default:() => ({ minLoadingDone:true, skipLoading:vi.fn() }) }))
vi.mock('../../hooks/usePlanningPayslips', () => ({ default:() => ({ index:new Map(), loading:false, refresh:vi.fn() }), payslipsForDay:() => [] }))
vi.mock('../../components/PlanningLoadingScreen', () => ({ default:() => <span>Chargement</span> }))
import Planning from '../Planning'
import { supabase } from '../../lib/supabase'
import FeatureService from '../../services/featureService'
import HolidayService from '../../services/holidayService'
import MotifsAbsenceService from '../../services/motifsAbsenceService'
let node, root
const vider = async () => act(async () => { for (let n=0; n<40; n++) await Promise.resolve() })
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('admin',JSON.stringify({ id:'admin-1',role:'admin',enterprise_id:'ent-1' }))
  donnees.modulePlanning = true
  donnees.employees = [{ id:'emp-1',enterprise_id:'ent-1',first_name:'Ada',last_name:'Test',is_active:true,enterprises:{ module_planning:true } }]
  vi.spyOn(FeatureService,'loadSchedules').mockResolvedValue([])
  vi.spyOn(HolidayService,'getHolidaysForRange').mockResolvedValue([])
  vi.spyOn(MotifsAbsenceService,'listerTout').mockResolvedValue([])
  supabase.rpc.mockReset()
  supabase.rpc.mockImplementation((nom, args) => {
    if (nom === 'encheck_pauses_lire') { const q = { order:() => q, range:() => Promise.resolve({ data:[], error:null, count:0 }) }; return q }
    if (nom === 'encheck_semaine_transition_grille_admin') {
      const a = Date.parse(args.p_debut+'T00:00:00Z'), b = Date.parse(args.p_fin+'T00:00:00Z')
      const jours = Array.from({ length:(b-a)/86400000+1 }, (_,i) => {
        const d = new Date(a+i*86400000), jour = d.toISOString().slice(0,10)
        return { jour, lecture:{ systeme:'versionne', horaire:{ etat:'connu', source:'case_personnelle', revision:{ type:'case', id:'1' }, horaire:{ jour:d.getUTCDay() || 7, actif:true, debut:'08:00', fin:'17:00', pause:false, pauseDebut:null, pauseFin:null } }, parametres:{ etat:'connu', source:'general', bascule:null, tolerance_minutes:null, revision:{ type:'semaine', id:'2' } } } }
      })
      return Promise.resolve({ data:{ personnes:args.p_employees.map(employee_id => ({ employee_id, lecture:{ etat:'disponible', jours } })) }, error:null })
    }
    if (nom === 'encheck_planning_cases_lire') return { data:{ enterprise_id:args.p_enterprise, date_minimale:args.p_debut, lignes:args.p_employees.includes('emp-1') ? [{ employee_id:'emp-1',jour:args.p_debut,actif:true,debut:'08:00',fin:'17:00',pause:false,pauseDebut:null,pauseFin:null,repriseGeneral:false,revision:'1' }] : [] }, error:null }
    if (nom === 'encheck_planning_cases_ecrire') return { data:args.p_jours.length, error:null }
    return { data:[], error:null }
  })
  node=document.createElement('div'); document.body.append(node); root=createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); localStorage.clear(); vi.restoreAllMocks() })
it('raccorde la lecture à la grille et ouvre la modale sur l’employé en mode interne', async () => {
  await act(async () => root.render(<MemoryRouter><Planning casesPartageesInterne /></MemoryRouter>)); await vider()
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_cases_lire')).toBe(true)
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_semaine_transition_grille_admin')).toBe(false)
  expect(node.textContent).toContain('08:00')
  expect(node.textContent).toContain('17:00')
  const employe = node.querySelector('.sk-td-emp')
  expect(employe).toBeTruthy()
  await act(async () => employe.click()); await vider()
  expect(node.querySelector('[role="dialog"]').textContent).toContain('Ada Test')
  expect(node.querySelectorAll('.sem-jour')).toHaveLength(7)
  const jour = node.querySelector('.sem-jour select')
  await act(async () => { jour.value='repos'; jour.dispatchEvent(new Event('change',{ bubbles:true })) })
  await act(async () => node.querySelector('.sem-formulaire').dispatchEvent(new Event('submit',{ bubbles:true,cancelable:true }))); await vider()
  const ecriture = supabase.rpc.mock.calls.find(([nom]) => nom === 'encheck_planning_cases_ecrire')
  expect(ecriture?.[1].p_employee).toBe('emp-1')
  expect(ecriture?.[1].p_jours).toHaveLength(1)
  expect(ecriture?.[1].p_jours[0]).toMatchObject({ actif:false, revision:'1' })
})
it('ne lit pas les cases pour une entreprise dont Planning est désactivé', async () => {
  donnees.modulePlanning = false; donnees.employees[0].enterprises.module_planning = false
  await act(async () => root.render(<MemoryRouter><Planning casesPartageesInterne /></MemoryRouter>)); await vider()
  expect(supabase.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_cases_lire')).toBe(false)
  expect(node.textContent).not.toContain('Planifier plusieurs jours')
})
it('en cas d’échec affiche une indisponibilité plutôt que la grille historique', async () => {
  const original = supabase.rpc.getMockImplementation()
  supabase.rpc.mockImplementation((nom, ...args) => nom === 'encheck_planning_cases_lire' ? Promise.resolve({ error:{ message:'refus' }, data:null }) : original(nom, ...args))
  await act(async () => root.render(<MemoryRouter><Planning casesPartageesInterne /></MemoryRouter>)); await vider()
  expect(node.textContent).toContain('Planning incomplet ou indisponible')
  expect(node.querySelector('.sk-td-emp')).toBeNull()
})


it('enregistre deux horaires depuis Planning et les relit après changement de contexte', async () => {
  // Navigateur simulé dans jsdom ; les RPC, elles, exécutent le vrai SQL sur
  // une base PGlite séparée. Ce test ne prétend pas remplacer deux navigateurs réels.
  const { fork } = await import('node:child_process')
  const enfant = fork('scripts/fixture-cases-pglite.mjs', [], { stdio:['ignore','ignore','ignore','ipc'] })
  const attente = new Map(); let sequence = 0
  const pret = new Promise((resolve,reject) => {
    enfant.on('error',reject)
    enfant.on('message', message => {
      if (message.ready) resolve()
      else if (message.fatal) reject(new Error(message.fatal))
      else if (attente.has(message.id)) { attente.get(message.id)(message); attente.delete(message.id) }
    })
  })
  const requete = (nom,args) => new Promise(resolve => { const id=++sequence; attente.set(id,resolve); enfant.send({ id,nom,args }) })
  const ent = '10000000-0000-0000-0000-000000000001'
  const emp = '20000000-0000-0000-0000-000000000001'
  const from = supabase.from
  try {
    await pret
    donnees.employees[0].id=emp; donnees.employees[0].enterprise_id=ent
    // Le faux transport garde les réponses de référence de la page mais
    // envoie les deux RPC groupées à la base isolée, jamais à Supabase réel.
    const original = supabase.rpc.getMockImplementation()
    supabase.rpc.mockImplementation(async (nom,args) => {
      if (nom === 'encheck_planning_cases_lire' || nom === 'encheck_planning_cases_ecrire') return requete(nom,args)
      return original(nom,args)
    })
    // Adapter les réponses du catalogue à la même entreprise fictive.
    supabase.from = table => {
      if (table !== 'enterprises') return from(table)
      const q = {}; for (const m of ['select','eq','in','gte','lte','lt','order','range','is','not','or','abortSignal']) q[m] = () => q
      q.then = (resolve,reject) => Promise.resolve({ data:[{ id:ent,name:'Entreprise',is_active:true,timezone:'UTC',module_planning:true }],error:null,count:1 }).then(resolve,reject)
      q.catch = reject => q.then(x => x,reject); return q
    }
    localStorage.setItem('admin',JSON.stringify({ id:'admin-1',role:'admin',enterprise_id:ent }))
    await act(async () => root.render(<MemoryRouter><Planning casesPartageesInterne /></MemoryRouter>))
    await vi.waitFor(async () => { await vider(); expect(node.querySelector('.sk-td-emp')).toBeTruthy() }, { timeout:10000 })
    await act(async () => node.querySelector('[aria-label="Période suivante"]').click())
    await vi.waitFor(async () => { await vider(); expect(node.querySelector('.sk-td-emp')).toBeTruthy() }, { timeout:10000 })
    await act(async () => node.querySelector('.sk-td-emp').click())
    await vi.waitFor(async () => { await vider(); expect(node.querySelectorAll('.sem-jour')).toHaveLength(7) }, { timeout:10000 })
    // Les jours futurs de la semaine visibles au moment du test.
    const modifiables = [...node.querySelectorAll('.sem-jour')].filter(x => !x.disabled)
    expect(modifiables.length).toBeGreaterThanOrEqual(2)
    const changerSelect = (el,val) => { el.value=val; el.dispatchEvent(new Event('change',{ bubbles:true })) }
    await act(async () => { for (const f of modifiables.slice(0,2)) changerSelect(f.querySelector('select'),'travaille') })
    const setInput = (el,val) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,val); el.dispatchEvent(new Event('input',{ bubbles:true })) }
    await act(async () => {
      modifiables.slice(0,2).forEach((f,i) => {
        const inputs=f.querySelectorAll('input[type=time]'); setInput(inputs[0],i ? '09:30' : '08:00'); setInput(inputs[1],i ? '18:00' : '16:00')
        changerSelect(f.querySelector('select[aria-label^="Pause "]'),'false')
      })
    })
    await act(async () => node.querySelector('.sem-formulaire').dispatchEvent(new Event('submit',{ bubbles:true,cancelable:true })))
    await vi.waitFor(async () => { await vider(); expect(node.querySelector('[role="dialog"]')).toBeNull(); expect(node.textContent).toContain('08:00') }, { timeout:10000 })
    const premiereCase = [...node.querySelectorAll('.sk-shift-card')].find(c => c.textContent.includes('08:00'))
    expect(premiereCase).toBeTruthy()
    await act(async () => premiereCase.click())
    const modaleUnitaire = node.querySelector('[aria-label="Ajuster le planning du collaborateur"]')
    expect(modaleUnitaire).toBeTruthy()
    await act(async () => setInput(modaleUnitaire.querySelector('input[type="time"]'),'07:30'))
    await act(async () => [...modaleUnitaire.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer')).click())
    await vi.waitFor(async () => { await vider(); expect(node.querySelector('[aria-label="Ajuster le planning du collaborateur"]')).toBeNull(); expect(node.textContent).toContain('07:30') }, { timeout:10000 })
    await act(async () => root.unmount()); localStorage.clear()
    localStorage.setItem('admin',JSON.stringify({ id:'admin-1',role:'admin',enterprise_id:ent }))
    root=createRoot(node)
    await act(async () => root.render(<MemoryRouter><Planning casesPartageesInterne /></MemoryRouter>))
    await vi.waitFor(async () => { await vider(); expect(node.querySelector('[aria-label="Période suivante"]')).toBeTruthy() }, { timeout:10000 })
    await act(async () => node.querySelector('[aria-label="Période suivante"]').click())
    await vi.waitFor(async () => { await vider(); expect(node.textContent).toContain('09:30'); expect(node.textContent).toContain('07:30') }, { timeout:10000 })
    expect(node.textContent).toContain('18:00'); expect(node.textContent).toContain('16:00')
  } finally { supabase.from = from; enfant.disconnect() }
}, 30000)
