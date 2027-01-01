// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const html2pdfMock = vi.hoisted(() => vi.fn())
const profilPaieMock = vi.hoisted(() => ({ current: null }))
vi.mock('html2pdf.js', () => ({ default: html2pdfMock }))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn((table) => {
      const query = {
        select() { return query },
        eq() { return query },
        maybeSingle: async () => ({ data: table === 'employee_payroll_profiles' ? profilPaieMock.current : null, error: null }),
      }
      return query
    }),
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
    adresse_postale: 'Rue des Manguiers, Cotonou', lieu_travail: 'Zone portuaire',
    hire_date: '2026-01-12', contract_end_date: '2026-12-31',
    salary_type: 'monthly', salaire_base: 180000,
  }
  const onOpenEmployeeFiche = vi.fn()
  const onOpenEmployerFiche = vi.fn()
  await act(async () => root.render(<ContratModal employee={employee} entreprise={{ id: 'ent', name: 'Atelier Bénin', country_code: 'BJ', devise: 'XOF', adresse_postale: '12 rue du Port' }} onOpenEmployeeFiche={onOpenEmployeeFiche} onOpenEmployerFiche={onOpenEmployerFiche} />))
  await act(async () => { await Promise.resolve(); await Promise.resolve() })

  expect(host.querySelector('.contrat-editeur')).toBeNull()
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Rue des Manguiers, Cotonou')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Zone portuaire')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Mensuelle')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('Virement bancaire')
  expect(host.querySelector('.contrat-apercu').textContent).toContain('BROUILLON À RELIRE')
  expect(host.querySelectorAll('.contrat-info-manquante').length).toBeGreaterThan(0)
  expect(html2pdfMock).not.toHaveBeenCalled()
  const lienEmploye = [...host.querySelectorAll('.contrat-lien-fiche')].find((bouton) => bouton.textContent.includes('salarié'))
  const lienEmployeur = [...host.querySelectorAll('.contrat-lien-fiche')].find((bouton) => bouton.textContent.includes('employeur'))
  await act(async () => { lienEmploye.click(); lienEmployeur.click() })
  expect(onOpenEmployeeFiche).toHaveBeenCalledOnce()
  expect(onOpenEmployerFiche).toHaveBeenCalledOnce()

  const ligneRepresentant = [...host.querySelectorAll('.contrat-doc-corps > p')]
    .find((ligne) => ligne.textContent.includes('représenté(e) par'))
  const mentionManquante = ligneRepresentant.querySelector('.contrat-info-manquante')
  expect(mentionManquante).toBeTruthy()
  await act(async () => mentionManquante.click())
  const input = ligneRepresentant.querySelector('input')
  expect(input).toBeTruthy()
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, 'Nadia KORA')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => ligneRepresentant.querySelector('.contrat-inline-editeur button').click())
  expect(ligneRepresentant.textContent).toContain('Nadia KORA')
  const boutonModifierRepresentant = [...ligneRepresentant.querySelectorAll('button')].find((button) => button.textContent.includes('Modifier le brouillon') && button.previousElementSibling?.textContent.includes('Nadia KORA'))
  await act(async () => boutonModifierRepresentant.click())
  const reedition = ligneRepresentant.querySelector('.contrat-inline-editeur input')
  expect(reedition.value).toBe('Nadia KORA')
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(reedition), 'value').set.call(reedition, 'Nadia Kora')
    reedition.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => ligneRepresentant.querySelector('.contrat-inline-editeur button').click())
  expect(ligneRepresentant.textContent).toContain('Nadia Kora')
})
