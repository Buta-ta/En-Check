// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import EmployeeDocuments from '../../pages/employee/EmployeeDocuments'
import EmployeeDocumentsSection from '../../components/EmployeeDocumentsSection'

const mocks = vi.hoisted(() => ({
  getEmployee: vi.fn(),
  list: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
}))

vi.mock('../../services/employeeAuthService', () => ({
  default: { getEmployee: mocks.getEmployee },
}))
vi.mock('../../services/employeeHrDocuments', () => ({
  HR_DOCUMENT_CATEGORIES: [
    { value: 'identity', label: 'Identité' },
    { value: 'contract', label: 'Contrat' },
    { value: 'certificate', label: 'Attestation' },
    { value: 'medical', label: 'Médical' },
    { value: 'other', label: 'Autre' },
  ],
  listerDocumentsRh: mocks.list,
  ajouterDocumentRh: mocks.add,
  supprimerDocumentRh: mocks.remove,
}))
vi.mock('../../components/EmployeeLayout', () => ({
  default: ({ children }) => <div data-testid="employee-layout">{children}</div>,
}))
vi.mock('../../components/StorageDocumentLink', () => ({
  default: ({ children, title }) => <a title={title}>{children}</a>,
}))

let host
let root
const documentTest = {
  id: 'document-1',
  employee_id: 'employee-1',
  category: 'contract',
  file_name: 'contrat-test.pdf',
  file_path: 'hr-documents/enterprise-1/employee-1/document-1/contrat-test.pdf',
  expires_on: '2027-02-01',
  employee_visible: true,
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mocks.getEmployee.mockReset()
  mocks.list.mockReset().mockResolvedValue([])
  mocks.add.mockReset().mockResolvedValue(documentTest)
  mocks.remove.mockReset().mockResolvedValue(undefined)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const render = async (element) => act(async () => root.render(<MemoryRouter>{element}</MemoryRouter>))
const changerValeur = (element, property, value) => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), property).set
  setter.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('coffre RH — interface administration', () => {
  it('dépose un document avec catégorie, échéance et visibilité explicitement choisies', async () => {
    await render(<EmployeeDocumentsSection employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" />)
    const input = host.querySelector('input[type="file"]')
    const file = new File(['contenu de test'], 'contrat-test.pdf', { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))

    const select = host.querySelector('select')
    await act(async () => changerValeur(select, 'value', 'contract'))
    const date = host.querySelector('input[type="date"]')
    await act(async () => changerValeur(date, 'value', '2027-02-01'))
    const checkbox = host.querySelector('input[type="checkbox"]')
    await act(async () => checkbox.click())

    await act(async () => host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mocks.add).toHaveBeenCalledWith({
      file,
      employeeId: 'employee-1',
      enterpriseId: 'enterprise-1',
      uploadedBy: 'admin-1',
      category: 'contract',
      expiresOn: '2027-02-01',
      employeeVisible: true,
    })
  })

  it('présente la visibilité et la catégorie des documents déjà déposés', async () => {
    mocks.list.mockResolvedValue([documentTest])
    await render(<EmployeeDocumentsSection employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" />)
    expect(await host.textContent).toContain('contrat-test.pdf')
    expect(host.textContent).toContain('Contrat · Visible par le salarié')
    expect(host.textContent).toContain('1 févr. 2027')
  })
})

describe('coffre RH — interface salarié', () => {
  it('ne liste que les documents partagés renvoyés pour le salarié connecté', async () => {
    mocks.getEmployee.mockReturnValue({ id: 'employee-1', method: 'auth' })
    mocks.list.mockResolvedValue([documentTest])
    await render(<EmployeeDocuments />)
    expect(mocks.list).toHaveBeenCalledWith('employee-1')
    expect(host.textContent).toContain('Mes documents')
    expect(host.textContent).toContain('contrat-test.pdf')
    expect(host.textContent).toContain('Télécharger')
  })

  it('bloque l’accès d’un compte legacy sans identité Auth', async () => {
    mocks.getEmployee.mockReturnValue({ id: 'employee-legacy', method: 'legacy' })
    await render(<EmployeeDocuments />)
    expect(mocks.list).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('connexion sécurisée')
  })
})
