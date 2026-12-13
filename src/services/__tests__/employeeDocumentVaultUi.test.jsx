// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import EmployeeDocuments from '../../pages/employee/EmployeeDocuments'
import EmployeeDocumentsSection from '../../components/EmployeeDocumentsSection'
import EmployeeDocumentsModal from '../../components/EmployeeDocumentsModal'

const mocks = vi.hoisted(() => ({
  getEmployee: vi.fn(),
  list: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
  listFolders: vi.fn(),
  createFolder: vi.fn(),
  setFolderActive: vi.fn(),
  bulkUpdate: vi.fn(),
  qualify: vi.fn(),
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
  listerDossiersRh: mocks.listFolders,
  ajouterDocumentRh: mocks.add,
  supprimerDocumentRh: mocks.remove,
  creerDossierRh: mocks.createFolder,
  definirDossierRhActif: mocks.setFolderActive,
  mettreAJourDocumentsRh: mocks.bulkUpdate,
  qualifierDocumentJuridiqueRh: mocks.qualify,
}))
vi.mock('../../components/EmployeeLayout', () => ({
  default: ({ children }) => <div data-testid="employee-layout">{children}</div>,
}))
vi.mock('../../components/StorageDocumentLink', () => ({
  default: ({ children, title }) => <a title={title}>{children}</a>,
}))

let host
let root
const folderTest = {
  id: 'folder-contract', enterprise_id: 'enterprise-1', parent_id: null,
  name: 'Contrats', legacy_category: 'contract', default_employee_visible: false,
  require_expiry: false, is_active: true,
}
const documentTest = {
  id: 'document-1',
  enterprise_id: 'enterprise-1',
  employee_id: 'employee-1',
  category: 'contract',
  folder_id: 'folder-contract',
  is_archived: false,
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
  mocks.listFolders.mockReset().mockResolvedValue([folderTest])
  mocks.createFolder.mockReset().mockResolvedValue({ ...folderTest, id: 'folder-new', name: 'Avenants' })
  mocks.setFolderActive.mockReset().mockResolvedValue(undefined)
  mocks.bulkUpdate.mockReset().mockResolvedValue(1)
  mocks.qualify.mockReset().mockImplementation(async (_id, legal_document_type) => ({ id: 'document-1', legal_document_type }))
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
  it('ouvre le coffre dans une modale accessible et la ferme avec Échap', async () => {
    const onClose = vi.fn()
    await render(<EmployeeDocumentsModal employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" enterpriseCountryCode="BJ" onClose={onClose} />)
    const dialog = document.body.querySelector('[role="dialog"][aria-modal="true"]')
    expect(dialog).toBeTruthy()
    expect(dialog.getAttribute('aria-labelledby')).toBe('ehr-documents-title')
    expect(dialog.textContent).toContain('Documents privés de la personne · dossiers configurables')
    expect(dialog.querySelector('.ehr-folder-manager').open).toBe(true)
    expect(dialog.textContent).toContain('Configurer les dossiers')
    expect(dialog.querySelector('[data-ehr-modal-close]')).toBeTruthy()

    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('dépose un document avec catégorie, échéance et visibilité explicitement choisies', async () => {
    await render(<EmployeeDocumentsSection employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" enterpriseCountryCode="BJ" />)
    const input = host.querySelector('input[type="file"]')
    const file = new File(['contenu de test'], 'contrat-test.pdf', { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))

    const select = host.querySelector('select')
    await act(async () => changerValeur(select, 'value', folderTest.id))
    const date = host.querySelector('input[type="date"]')
    await act(async () => changerValeur(date, 'value', '2027-02-01'))
    expect(host.querySelector('.ehr-legal-type label').textContent).toBe('Type de document')
    const typeSelect = host.querySelector('.ehr-legal-type select')
    await act(async () => changerValeur(typeSelect, 'value', 'cdd'))
    expect(host.textContent).toContain('À savoir · Bénin · Contrat à durée déterminée (CDD)')
    expect(host.textContent).toContain('Au Bénin, un contrat à durée déterminée doit être écrit.')
    expect(host.textContent).toContain('loi 2017-05, art. 12')
    expect(host.textContent).toContain('circuit papier')
    const visibleLegalNote = host.querySelector('.ehr-legal-note')
    expect(visibleLegalNote.querySelector('.ehr-legal-qualification').textContent).toContain('ne vérifie ni le contenu du document ni sa signature')
    expect(visibleLegalNote.querySelector('.ehr-legal-more').open).toBe(false)
    const visibilitySwitch = host.querySelector('[role="switch"][aria-label="Visible par la personne dans « Mes documents »"]')
    expect(visibilitySwitch.getAttribute('aria-checked')).toBe('false')
    await act(async () => visibilitySwitch.click())

    await act(async () => host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mocks.add).toHaveBeenCalledWith({
      file,
      employeeId: 'employee-1',
      enterpriseId: 'enterprise-1',
      uploadedBy: 'admin-1',
      folderId: folderTest.id,
      category: 'contract',
      legalDocumentType: 'cdd',
      expiresOn: '2027-02-01',
      employeeVisible: true,
    })
  })

  it('explique clairement quand aucun document RH n’a encore été ajouté', async () => {
    await render(<EmployeeDocumentsSection employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" />)
    expect(host.textContent).toContain('Aucun document RH enregistré pour le moment')
    expect(host.textContent).toContain('Déposez un document pour le retrouver ici')
  })

  it('permet de créer un sous-dossier avec les règles par défaut', async () => {
    await render(<EmployeeDocumentsSection employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" />)
    const manager = host.querySelector('.ehr-folder-manager')
    await act(async () => manager.querySelector('summary').click())
    const input = manager.querySelector('.ehr-folder-form .ehr-field input')
    await act(async () => changerValeur(input, 'value', 'Avenants'))
    const parent = manager.querySelector('.ehr-folder-form select')
    await act(async () => changerValeur(parent, 'value', folderTest.id))
    const expirySwitch = manager.querySelector('[role="switch"][aria-label="Échéance obligatoire"]')
    await act(async () => expirySwitch.click())
    await act(async () => manager.querySelector('.ehr-folder-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mocks.createFolder).toHaveBeenCalledWith(expect.objectContaining({
      enterpriseId: 'enterprise-1', adminId: 'admin-1', name: 'Avenants',
      parentId: folderTest.id, legacyCategory: 'other', requireExpiry: true,
    }))
  })

  it('applique un partage groupé aux documents sélectionnés et ne supprime pas les fichiers', async () => {
    const second = { ...documentTest, id: 'document-2', file_name: 'attestation.pdf', employee_visible: false }
    mocks.list.mockResolvedValue([documentTest, second])
    await render(<EmployeeDocumentsSection employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" />)
    const checks = host.querySelectorAll('.ehr-select input[type="checkbox"]')
    expect(checks).toHaveLength(2)
    await act(async () => { checks[0].click(); checks[1].click() })
    const share = [...host.querySelectorAll('.ehr-bulk-actions button')].find((button) => button.textContent.includes('Partager avec la personne'))
    await act(async () => share.click())
    expect(mocks.bulkUpdate).toHaveBeenCalledWith(['document-1', 'document-2'], { employee_visible: true })
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('montre le guide CDD uniquement après une qualification explicite et permet de la modifier', async () => {
    mocks.list.mockResolvedValue([{ ...documentTest, legal_document_type: 'cdd' }])
    await render(<EmployeeDocumentsSection employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" enterpriseCountryCode="BJ" />)
    expect(host.textContent).toContain('À savoir · Bénin · Contrat à durée déterminée (CDD)')
    expect(host.textContent).toContain('Information générale')
    expect(host.textContent).toContain('ne vérifie ni le contenu du fichier')
    const select = host.querySelector('.ehr-doc-legal-type select')
    await act(async () => changerValeur(select, 'value', 'cdi'))
    expect(mocks.qualify).toHaveBeenCalledWith('document-1', 'cdi')
    expect(host.textContent).not.toContain('Au Bénin, un contrat à durée déterminée doit être écrit.')
  })

  it('ne cite pas une règle béninoise quand le pays de l’entreprise manque', async () => {
    mocks.list.mockResolvedValue([{ ...documentTest, legal_document_type: 'cdd' }])
    await render(<EmployeeDocumentsSection employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" />)
    expect(host.textContent).toContain('Pays de l’entreprise non renseigné')
    expect(host.textContent).not.toContain('loi 2017-05, art. 12')
  })

  it('présente la visibilité et le dossier des documents déjà déposés', async () => {
    mocks.list.mockResolvedValue([documentTest])
    await render(<EmployeeDocumentsSection employeeId="employee-1" enterpriseId="enterprise-1" adminId="admin-1" />)
    expect(await host.textContent).toContain('contrat-test.pdf')
    expect(host.textContent).toContain('Contrats · Visible par la personne')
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
