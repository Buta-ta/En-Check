// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const html2pdfMock = vi.hoisted(() => vi.fn())
const profilPaieMock = vi.hoisted(() => ({ current: null }))
const employeeSourceMock = vi.hoisted(() => ({ current: null }))
vi.mock('html2pdf.js', () => ({ default: html2pdfMock }))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn((table) => {
      const query = {
        select() { return query },
        eq() { return query },
        maybeSingle: async () => ({ data: table === 'employee_payroll_profiles' ? profilPaieMock.current : table === 'employees' ? employeeSourceMock.current : null, error: null }),
      }
      return query
    }),
    rpc: vi.fn(async () => ({ data: { enabled: false }, error: null })),
  },
}))
vi.mock('../../services/employeeHrDocuments', () => ({ ajouterDocumentRh: vi.fn() }))
vi.mock('../EnterpriseHrVaultModal', () => ({ default: () => null }))
vi.mock('../PageCulturalBand', () => ({ default: () => null }))
import ContratModal from '../ContratModal'

let root, host
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  html2pdfMock.mockReset()
  profilPaieMock.current = { payment_method: 'virement_bancaire', payment_frequency: 'monthly' }
  employeeSourceMock.current = null
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

it('place la donnée manquante sur la ligne du contrat et ouvre un champ inline au clic', async () => {
  const employee = {
    id: 'emp-1', enterprise_id: 'ent', first_name: 'Awa', last_name: 'HOUNKPE', contract_type: 'CDD',
    adresse_postale: 'Rue des Manguiers, Cotonou', nationality: 'Béninoise', lieu_travail: 'Zone portuaire',
    hire_date: '2026-01-12', contract_end_date: '2026-12-31', date_of_birth: '1995-05-10', place_of_birth: 'Cotonou',
    duree_hebdomadaire: 40, delai_preavis: 30, essai_jours: 30, primes_avantages: 'Transport', convention_collective: 'CCT générale 2005',
    salary_type: 'monthly', salaire_base: 180000,
  }
  employeeSourceMock.current = employee
  const onOpenEmployeeFiche = vi.fn()
  const onOpenEmployerFiche = vi.fn()
  await act(async () => root.render(<ContratModal employee={employee} entreprise={{ id: 'ent', name: 'Atelier Bénin', country_code: 'BJ', devise: 'XOF', adresse_postale: '12 rue du Port' }} onOpenEmployeeFiche={onOpenEmployeeFiche} onOpenEmployerFiche={onOpenEmployerFiche} />))
  await act(async () => { await Promise.resolve(); await Promise.resolve() })

  expect(host.querySelector('.contrat-editeur')).toBeNull()
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Rue des Manguiers, Cotonou')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Béninoise')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Zone portuaire')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Mensuelle')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Virement bancaire')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('10 mai 1995')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Cotonou')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('40 heures')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('30 jours')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Transport')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('CCT générale 2005')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('BROUILLON À RELIRE')
  expect(host.querySelectorAll('.contrat-info-manquante').length).toBeGreaterThan(0)
  expect(html2pdfMock).not.toHaveBeenCalled()
  const valeurEmploye = [...host.querySelectorAll('.contrat-valeur-texte')].find((bouton) => bouton.textContent.includes('Awa HOUNKPE'))
  const valeurEmployeur = [...host.querySelectorAll('.contrat-valeur-texte')].find((bouton) => bouton.textContent.includes('Atelier Bénin'))
  await act(async () => { valeurEmploye.click(); valeurEmployeur.click() })
  const ouvrirFicheButtons = host.querySelectorAll('.contrat-actions-valeur button[aria-label^="Ouvrir la fiche"]')
  await act(async () => { ouvrirFicheButtons[0].click(); ouvrirFicheButtons[1].click() })
  expect(onOpenEmployeeFiche).toHaveBeenCalledOnce()
  expect(onOpenEmployerFiche).toHaveBeenCalledOnce()

  const ligneRepresentant = [...host.querySelectorAll('.contrat-doc-corps > p')]
    .find((ligne) => ligne.textContent.includes('représenté(e) par'))
  const mentionManquante = ligneRepresentant.querySelector('.contrat-info-manquante')
  expect(mentionManquante).toBeTruthy()
  await act(async () => mentionManquante.click())
  await act(async () => ligneRepresentant.querySelector('[aria-label="Modifier dans le brouillon"]').click())
  const input = ligneRepresentant.querySelector('input')
  expect(input).toBeTruthy()
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, 'Nadia KORA')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => ligneRepresentant.querySelector('.contrat-inline-editeur button').click())
  expect(ligneRepresentant.textContent).toContain('Nadia KORA')
  const valeurRepresentant = [...ligneRepresentant.querySelectorAll('.contrat-valeur-texte')].find((button) => button.textContent.includes('Nadia KORA'))
  await act(async () => valeurRepresentant.click())
  await act(async () => ligneRepresentant.querySelector('[aria-label="Modifier dans le brouillon"]').click())
  const reedition = ligneRepresentant.querySelector('.contrat-inline-editeur input')
  expect(reedition.value).toBe('Nadia KORA')
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(reedition), 'value').set.call(reedition, 'Nadia Kora')
    reedition.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => ligneRepresentant.querySelector('.contrat-inline-editeur button').click())
  expect(ligneRepresentant.textContent).toContain('Nadia Kora')
})
