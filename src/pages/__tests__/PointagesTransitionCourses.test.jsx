// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'

const donnees = vi.hoisted(() => ({ requetesAdmins: [], rafraichir: null }))
vi.mock('../../lib/supabase', () => {
  const client = {
    from(table) {
      const query = {}
      for (const nom of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'range']) query[nom] = () => query
      query.maybeSingle = async () => ({ data: null, error: null })
      query.then = (resolve, reject) => {
        const resultat = table === 'admins' && donnees.requetesAdmins.length
          ? donnees.requetesAdmins.shift()
          : Promise.resolve({ data: [], error: null, count: 0 })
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
vi.mock('../../hooks/useEmployeePayslipIndicators', () => ({ default: () => ({}) }))
vi.mock('../../components/PointagesLoadingScreen', () => ({ default: ({ dataReady, onIntroDone }) => <div>Chargement {dataReady ? 'prêt' : 'en cours'}<button onClick={onIntroDone}>Passer</button></div> }))

import Pointages from '../Pointages'
import FeatureService from '../../services/featureService'
import HolidayService from '../../services/holidayService'

let root, node, navigate
const attente = () => { let resolve, reject; const promise = new Promise((r, j) => { resolve = r; reject = j }); return { promise, resolve, reject } }
function Navigation() { const aller = useNavigate(); React.useEffect(() => { navigate = aller }, [aller]); return null }
async function vider() { await act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }) }
async function reprise() { await act(async () => new Promise(resolve => setTimeout(resolve, 5))); await vider() }
async function afficher() {
  await act(async () => root.render(<MemoryRouter initialEntries={['/?date=2027-01-04&entreprise=ent-1']}><Navigation /><Pointages semaineVersionneeInterne /></MemoryRouter>))
  expect(node.textContent).toContain('Chargement')
  await act(async () => node.querySelector('button').click())
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('admin', JSON.stringify({ id: 'admin-1', role: 'admin', enterprise_id: 'ent-1' }))
  donnees.requetesAdmins = []
  donnees.rafraichir = null
  vi.spyOn(FeatureService, 'hasFeature').mockResolvedValue(false)
  vi.spyOn(FeatureService, 'loadSchedules').mockResolvedValue([])
  vi.spyOn(HolidayService, 'getHolidaysForRange').mockResolvedValue([])
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); localStorage.clear(); vi.restoreAllMocks() })

it('ne publie pas une erreur ancienne après changement rapide de date', async () => {
  const premiere = attente()
  donnees.requetesAdmins.push(premiere.promise)
  await afficher()
  await act(async () => navigate('/?date=2027-01-05&entreprise=ent-1'))
  await act(async () => premiere.reject(new Error('ancienne erreur')))
  await reprise()
  expect(node.textContent).not.toContain('ancienne erreur')
  expect(node.textContent).not.toContain('Erreur de chargement')
  expect(node.textContent).toContain('Recette interne en lecture seule')
})

it('attend le nouveau chargement avant de montrer une journée vide', async () => {
  const premiere = attente(), seconde = attente()
  donnees.requetesAdmins.push(premiere.promise, seconde.promise)
  await afficher()
  await act(async () => navigate('/?date=2027-01-05&entreprise=ent-1'))
  await act(async () => premiere.resolve({ data: [], error: null }))
  await reprise()
  expect(node.textContent).toContain('Chargement')
  expect(node.textContent).not.toContain('Recette interne en lecture seule')
  await act(async () => seconde.resolve({ data: [], error: null }))
  await vider()
  expect(node.textContent).toContain('Recette interne en lecture seule')
})

it('masque les données au rafraîissement en arrière-plan jusqu’au résultat', async () => {
  await afficher()
  await vider()
  expect(node.textContent).toContain('Recette interne en lecture seule')
  const rafraichissement = attente()
  donnees.requetesAdmins.push(rafraichissement.promise)
  await act(async () => donnees.rafraichir())
  expect(node.textContent).toContain('Chargement')
  expect(node.textContent).not.toContain('Recette interne en lecture seule')
  await act(async () => rafraichissement.resolve({ data: [], error: null }))
  await vider()
  expect(node.textContent).toContain('Recette interne en lecture seule')
})
