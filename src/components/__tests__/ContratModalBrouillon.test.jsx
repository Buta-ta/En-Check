// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const html2pdfMock = vi.hoisted(() => vi.fn())
vi.mock('html2pdf.js', () => ({ default: html2pdfMock }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn() } }))
vi.mock('../../services/employeeHrDocuments', () => ({ ajouterDocumentRh: vi.fn() }))
vi.mock('../EnterpriseHrVaultModal', () => ({ default: () => null }))
vi.mock('../PageCulturalBand', () => ({ default: () => null }))
import ContratModal from '../ContratModal'

let root, host
const getInput = (title) => {
  const label = [...host.querySelectorAll('.contrat-editeur label')]
    .find((item) => item.firstChild?.textContent?.trim() === title)
  return label?.querySelector('input,textarea,select')
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  html2pdfMock.mockReset()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

it('préremplit l’adresse personnelle distincte du lieu de travail et permet de modifier le brouillon', async () => {
  const employee = {
    first_name: 'Awa', last_name: 'HOUNKPE', contract_type: 'CDD',
    adresse_postale: 'Rue des Manguiers, Cotonou', lieu_travail: 'Zone portuaire',
    hire_date: '2026-01-12', contract_end_date: '2026-12-31',
    salary_type: 'monthly', salaire_base: 180000,
  }
  await act(async () => root.render(<ContratModal employee={employee} entreprise={{ id: 'ent', name: 'Atelier Bénin', country_code: 'BJ', devise: 'XOF' }} />))

  expect(getInput('Adresse personnelle du salarié').value).toBe('Rue des Manguiers, Cotonou')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Rue des Manguiers, Cotonou')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Zone portuaire')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Fonctions et responsabilités')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Modalités de paiement')
  expect(host.textContent).toContain('Informations à compléter')
  expect(host.textContent).toContain('ne vérifie ni la légalité des clauses')
  expect(host.textContent).toContain('BROUILLON À RELIRE')
  expect(html2pdfMock).not.toHaveBeenCalled()

  await act(async () => {
    const input = getInput('Représentant de l’employeur')
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, 'Nadia KORA')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Nadia KORA')
})
