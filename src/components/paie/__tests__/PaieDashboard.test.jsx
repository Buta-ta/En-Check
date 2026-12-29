// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ data: [], error: null, missing: [], durees: null }))
vi.mock('../../../lib/supabase', () => ({ supabase: { from: table => ({ select: () => {
  const resultat = () => ({
    data: table === 'employee_payroll_profiles'
      ? (mocks.missing.includes('profil') ? null : mocks.data.map(e => ({ employee_id: e.id, payment_method: 'virement_bancaire', iban: e.iban })))
      : mocks.data,
    error: mocks.error || (table === 'employee_payroll_profiles' && mocks.missing.includes('profil') ? { message: 'profil inaccessible' } : null),
  })
  const q = { eq: () => q, order: () => Promise.resolve(resultat()), then: (resolve, reject) => Promise.resolve(resultat()).then(resolve, reject) }
  return q
} }) } }))
vi.mock('../../../services/variablesPaieEcriture', () => ({ enregistrerVariablesPaie: vi.fn() }))
vi.mock('../../../services/variablesPaieLecture', () => ({ lireVariablesPeriode: vi.fn(async () => ({ ponctuels: [], imports: [] })) }))
vi.mock('../../FicheEmployeModal', () => ({ default: ({ employee, onClose }) => <div>Fiche de {employee.first_name}<button onClick={onClose}>Fermer</button></div> }))
vi.mock('../../../services/chargerDureeTravailPeriode', () => ({ chargerDureeTravailPeriode: vi.fn(async () => mocks.durees) }))
import PaieDashboard from '../PaieDashboard'

const full = { id: 1, first_name: 'Emma', last_name: 'Bayle', date_of_birth: '1990-01-01', nationality: 'BJ', hire_date: '2020-01-01', contract_type: 'CDI', cnps_number: '123', salaire_base: 100000, salary_type: 'monthly', iban: 'BJ123' }
let el, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; el = document.createElement('div'); document.body.append(el); root = createRoot(el); mocks.data = []; mocks.error = null; mocks.missing = []; mocks.durees = null })
afterEach(async () => { await act(async () => root.unmount()); el.remove() })
async function render(props = {}) { await act(async () => { root.render(<PaieDashboard enterpriseId="ent" enterprise={{ country_code: 'BJ' }} {...props} />) }) }
function button(text) { return [...el.querySelectorAll('button')].find(b => b.textContent.includes(text)) }

describe('Préparation de la paie', () => {
  it('affiche les cartes, la complétude et ouvre la fiche sans accès au calcul pour un dossier incomplet', async () => {
    mocks.data = [{ ...full, cnps_number: null, salaire_base: null, iban: null }]
    await render({ onNavigate: vi.fn() })
    expect(el.querySelector('.pd-grille')).not.toBeNull()
    expect(el.textContent).toContain('VPS')
    expect(el.textContent).toContain('70%')
    expect(el.textContent).toContain('N° CNPS manquant')
    expect(button('Accéder au calcul').disabled).toBe(true)
    await act(async () => button('Vérifier la fiche').click())
    expect(el.textContent).toContain('Fiche de Emma')
  })
  it('autorise la navigation vers le calcul uniquement si le dossier est complet', async () => {
    mocks.data = [full]
    const navigate = vi.fn()
    await render({ onNavigate: navigate })
    expect(el.textContent).toContain('100%')
    await act(async () => button('Accéder au calcul').click())
    expect(navigate).toHaveBeenCalledWith('preview')
  })
  it('adapte les règles au pays et ne montre pas de faux lien fiscal', async () => {
    mocks.data = [full]
    await render({ enterprise: { country_code: 'FR' } })
    expect(el.textContent).not.toContain('VPS')
    expect(button('Voir les règles fiscales')).toBeUndefined()
  })
  it('signale les données de paiement inaccessibles sans prétendre qu’elles sont absentes', async () => {
    mocks.data = [full]
    mocks.missing = ['profil']
    await render({ onNavigate: vi.fn() })
    expect(el.textContent).toContain('Certaines informations de rémunération ou de paiement ne sont pas accessibles')
    expect(el.textContent).not.toContain('Aucun moyen de paiement')
    expect(button('Accéder au calcul').disabled).toBe(true)
  })
  it('affiche les icônes de durée seulement pour un dépassement et ouvre la modale partagée', async () => {
    mocks.data = [full]
    mocks.durees = {
      1: {
        complet: true, debut: '2026-01-01', fin: '2026-11-08', secondesAnnee: 900000,
        heuresAnnee: 250, jours: [], semaines: [], pointagesIncomplets: 0,
        heuresSupplementairesAnneeEstimees: 244, seuilHebdomadaireHeures: 40,
        plafondJournalierHeures: 12, plafondHebdomadaireHeures: 60,
        contingentAnnuelHeures: 240, depassementContingentHeures: 4,
      },
    }
    await render({ enterprise: { country_code: 'BJ', timezone: 'UTC', module_heures_supplementaires: true } })
    expect(el.textContent).toContain('Contingent annuel estimé dépassé')
    await act(async () => el.querySelector('[aria-label="Expliquer le calcul de durée pour Emma Bayle"]').click())
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Cumul annuel')
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('244 h')
  })
  it('affiche un message lisible en cas de problème de chargement', async () => {
    mocks.error = { message: 'column employees.iban does not exist' }
    await render()
    expect(el.textContent).toContain('Impossible de charger')
    expect(el.textContent).not.toContain('column employees')
    expect(button('Réessayer')).toBeDefined()
  })
})
it('ouvre les variables dans une modale depuis le titre sans changer de page', async () => {
  mocks.data = [full]
  const navigate = vi.fn()
  await render({ onNavigate: navigate })
  const header = el.querySelector('.pd-intro-ligne')
  expect(header.textContent).toContain('Préparation de la paie')
  const access = button('Variables de la période')
  expect(header.contains(access)).toBe(true)
  await act(async () => access.click())
  expect(el.querySelector('[role="dialog"]').textContent).toContain('Variables de la période')
  expect(navigate).not.toHaveBeenCalled()
  await act(async () => el.querySelector('[aria-label="Fermer"]').click())
  expect(el.querySelector('[role="dialog"]')).toBeNull()
})
