// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const jeu = vi.hoisted(() => ({ methods: {}, publish: vi.fn(), frais: true, encheck: { recetteCases: true, totalWorkedMinutes: 480 } }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: table => {
  const q = {}
  const data = table === 'enterprises' ? { id: 'ent', name: 'Fictive', currency: 'XOF', country_code: 'BJ' }
    : table === 'employees' ? [{ id: 'emp', first_name: 'Ada', last_name: 'Recette', is_active: true }] : []
  for (const name of ['select', 'eq', 'gte', 'lte', 'or', 'order']) q[name] = () => q
  q.single = async () => ({ data, error: null })
  q.then = (ok, ko) => Promise.resolve({ data, error: null }).then(ok, ko)
  return q
} } }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false }) }))
vi.mock('../../hooks/usePaiementsFiches', () => ({ usePaiementsFiches: () => ({ sentSlips: new Set(), paidSlips: new Map(), paiementConnu: true, recharger: async () => {}, marquerEnvoyees: () => {} }) }))
vi.mock('../../services/leaveBalanceService', () => ({ default: { getOrCalculateBalance: async () => ({}) } }))
vi.mock('../../services/featureService', () => ({ FEATURES: { FICHES_PAIE: 'paie' }, default: { hasFeature: async () => true, getOvertimeSettings: async () => ({}) } }))
vi.mock('../../services/tauxHeuresComplementairesService', () => ({ contexteHeuresComplementaires: async () => ({}), optionsHeuresComplementaires: x => x }))
vi.mock('../../services/payrollDelivery', () => ({ publishPayrollBatch: (...a) => jeu.publish(...a), PayrollDeliveryBlocked: class extends Error {}, PayrollTaxReviewRequired: class extends Error {} }))
vi.mock('../../services/payrollService', () => ({ default: new Proxy({}, { get: (_obj, cle) => jeu.methods[cle] }) }))
vi.mock('../../components/PaiePayrollChart', () => ({ default: () => null }))
vi.mock('../../components/PaieDeliveryControl', () => ({ default: () => null }))
vi.mock('../../components/paie/PanneauFiscalBulletin', () => ({ default: () => null }))
vi.mock('../../components/paie/ResumeControles', () => ({ default: () => null }))
vi.mock('../../components/paie/AlerteJourDePaiement', () => ({ default: () => null }))
vi.mock('../../components/paie/ExplicationRappelPaie', () => ({ default: () => null }))
vi.mock('../../components/paie/EtatClotureBulletin', () => ({ default: () => null }))
vi.mock('../../components/paie/DetailSemainesComplementaires', () => ({ default: () => null }))
vi.mock('../../components/BlocFiscalBulletin', () => ({ BlocFiscalBulletin: () => null }))
import FichesPaie from '../FichesPaie'
let node, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.stubEnv('VITE_RECETTE_CASES_PLANNING', 'true')
  window.history.replaceState({}, '', '/paie?recetteCases=1')
  localStorage.setItem('admin', JSON.stringify({ id: 'admin', role: 'admin', enterprise_id: 'ent' }))
  jeu.frais = true; jeu.publish.mockReset()
  const settings = { currency: 'XOF', working_days_divisor: 22, hourly_divisor: 173.33 }
  const employee = { id: 'emp', first_name: 'Ada', last_name: 'Recette', enterprise_id: 'ent' }
  const row = { employee, profile: { salary_type: 'monthly' }, recetteCases: true, sources: { encheck: jeu.encheck }, grossSalary: 1000, netSalary: 900, employerCost: 1100, earnings: [], deductions: [] }
  jeu.methods = {
    generatePayrollSlipPDF: vi.fn(), getDefaultPayrollSettings: () => settings, getPayrollSettings: vi.fn(async () => settings),
    getEmployeePayrollProfiles: async () => [{ employee_id: 'emp', salary_type: 'monthly', base_salary: 1000 }],
    getAllowanceTypes: async () => [{ id: 't' }], getDeductionTypes: async () => [{ id: 't' }],
    getEmployeeAllowances: async () => [], getEmployeeDeductions: async () => [], getPayrollBonuses: async () => [], getPayrollDeductions: async () => [],
    getActiveAllowancesForPeriod: async () => [], getActiveDeductionsForPeriod: async () => [],
    getImportedVariablesMap: async () => new Map(), formatMoney: n => String(n ?? 0), formatDate: x => x,
    loadPayrollSourceData: vi.fn(async () => ({ employees: [employee], attendances: [], absences: [], schedules: [], holidaySet: new Set(), holidayMap: new Map(), planningPaie: { lecture: {} }, countryCode: 'BJ' })),
    calculerDepuisSourcePaie: vi.fn(() => jeu.encheck), buildPayrollSlip: vi.fn(async () => row),
    verifierPlanningPaieSource: vi.fn(async () => { if (!jeu.frais) throw new Error('planning changé') }),
  }
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); localStorage.clear(); vi.unstubAllEnvs(); vi.restoreAllMocks() })
async function afficherEtCalculer() {
  await act(async () => root.render(<MemoryRouter><FichesPaie integre ongletExterne="preview" entrepriseIdForce="ent" /></MemoryRouter>))
  await vi.waitFor(() => expect(node.textContent).toContain('Vérifier et calculer les bulletins'))
  const calculer = [...node.querySelectorAll('button')].find(b => b.textContent.includes('Vérifier et calculer les bulletins'))
  await act(async () => calculer.click())
}
it('la vraie page transmet les cases au calcul et refuse la remise des aperçus de recette', async () => {
  await afficherEtCalculer()
  await vi.waitFor(() => expect(node.querySelector('.pw-calculated-card')).not.toBeNull())
  expect(jeu.methods.loadPayrollSourceData.mock.calls[0][3]).toEqual({ casesPartageesInterne: true, contratLecturePaie: null })
  expect(jeu.methods.calculerDepuisSourcePaie.mock.calls[0][1]).toMatchObject({ planningPaie: { lecture: {} } })
  expect(jeu.methods.verifierPlanningPaieSource).toHaveBeenCalledOnce()
  expect(node.textContent).toContain('remise désactivée')
  const envoyer = [...node.querySelectorAll('button')].find(b => b.textContent.includes('Envoyer 1 fiche'))
  expect(envoyer).toBeTruthy()
  await act(async () => envoyer.click())
  expect(jeu.publish).not.toHaveBeenCalled()
  const pdf = [...node.querySelectorAll('button')].find(b => b.textContent.trim() === 'PDF')
  expect(pdf).toBeTruthy()
  await act(async () => pdf.click())
  expect(jeu.methods.generatePayrollSlipPDF).not.toHaveBeenCalled()
})
it('une relecture périmée ne laisse aucun aperçu publiable', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  jeu.frais = false
  await afficherEtCalculer()
  expect(jeu.methods.verifierPlanningPaieSource).toHaveBeenCalledOnce()
  expect(node.querySelector('.pw-calculated-card')).toBeNull()
  expect(jeu.publish).not.toHaveBeenCalled()
})

it('la page réelle transmet le contrat de lecture C au chargeur, sans activer la remise', async () => {
  window.history.replaceState({}, '', '/paie?recetteCases=1&contratPaie=gestes-preparation-v1')
  await afficherEtCalculer()
  expect(jeu.methods.loadPayrollSourceData.mock.calls[0][3]).toEqual({ casesPartageesInterne: true, contratLecturePaie: 'gestes-preparation-v1' })
  expect(jeu.publish).not.toHaveBeenCalled()
})
it('un refus du chargeur de contrat ne laisse pas de bulletin affiché', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  window.history.replaceState({}, '', '/paie?recetteCases=1&contratPaie=inconnu')
  jeu.methods.loadPayrollSourceData.mockRejectedValueOnce(new Error('Contrat inconnu'))
  await afficherEtCalculer()
  expect(node.querySelector('.pw-calculated-card')).toBeNull()
  expect(jeu.methods.calculerDepuisSourcePaie).not.toHaveBeenCalled()
  expect(jeu.publish).not.toHaveBeenCalled()
})
