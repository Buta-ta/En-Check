// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { EntrepriseActiveProvider } from '../../contexts/EntrepriseActiveContext'
import EmployeeHrDocumentsHub from '../../pages/EmployeeHrDocumentsHub'

const mocks = vi.hoisted(() => ({
  listEnterprise: vi.fn(), listEmployees: vi.fn(), listFolders: vi.fn(), listEmployeeDocs: vi.fn(),
  bulkUpdate: vi.fn(), remove: vi.fn(), add: vi.fn(), createFolder: vi.fn(), toggleFolder: vi.fn(),
  qualify: vi.fn(), listCorrections: vi.fn(), decideCorrection: vi.fn(),
}))
vi.mock('../../services/employeeHrDocuments', () => ({
  HR_DOCUMENT_CATEGORIES: [{ value: 'other', label: 'Autre' }],
  listerDocumentsRhEntreprise: mocks.listEnterprise,
  listerEmployesEtPaysRh: mocks.listEmployees,
  listerDocumentsRh: mocks.listEmployeeDocs,
  listerDossiersRh: mocks.listFolders,
  mettreAJourDocumentsRh: mocks.bulkUpdate,
  supprimerDocumentRh: mocks.remove,
  ajouterDocumentRh: mocks.add,
  creerDossierRh: mocks.createFolder,
  definirDossierRhActif: mocks.toggleFolder,
  qualifierDocumentJuridiqueRh: mocks.qualify,
}))
vi.mock('../../services/employeeProfileCorrections', () => ({
  CHAMPS_CORRECTION_DOSSIER: { first_name: { label: 'Prénom' } },
  demandesCorrectionDossierAdmin: mocks.listCorrections,
  traiterDemandeCorrectionDossier: mocks.decideCorrection,
}))
vi.mock('../../components/StorageDocumentLink', () => ({ default: ({ children }) => <a>{children}</a> }))

let host
let root
const documents = [
  { id: 'd-1', enterprise_id: 'ent-1', employee_id: 'emp-1', employee_name: 'Awa Test', matricule: 'E-01', file_name: 'Contrat.pdf', file_path: 'hr-documents/ent-1/emp-1/d-1/Contrat.pdf', folder_id: 'f-1', employee_visible: false, is_archived: false, expires_on: null },
  { id: 'd-2', enterprise_id: 'ent-1', employee_id: 'emp-2', employee_name: 'Komi Test', matricule: 'E-02', file_name: 'Attestation.pdf', file_path: 'hr-documents/ent-1/emp-2/d-2/Attestation.pdf', folder_id: null, employee_visible: true, is_archived: true, expires_on: '2027-02-01' },
]

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('last_enterprise_id', 'ent-1')
  mocks.listEnterprise.mockReset().mockResolvedValue(documents)
  mocks.listEmployees.mockReset().mockResolvedValue({
    employees: [
      { id: 'emp-1', enterprise_id: 'ent-1', first_name: 'Awa', last_name: 'Test', matricule: 'E-01', is_active: true },
      { id: 'emp-2', enterprise_id: 'ent-1', first_name: 'Komi', last_name: 'Test', matricule: 'E-02', is_active: true },
    ],
    countryCode: 'BJ',
  })
  mocks.listEmployeeDocs.mockReset().mockResolvedValue([])
  mocks.listFolders.mockReset().mockResolvedValue([{ id: 'f-1', name: 'Contrats', parent_id: null, is_active: true }])
  mocks.bulkUpdate.mockReset().mockResolvedValue(2)
  mocks.remove.mockReset().mockResolvedValue(undefined)
  mocks.add.mockReset().mockResolvedValue(undefined)
  mocks.createFolder.mockReset().mockResolvedValue(undefined)
  mocks.toggleFolder.mockReset().mockResolvedValue(undefined)
  mocks.qualify.mockReset().mockResolvedValue(undefined)
  mocks.listCorrections.mockReset().mockResolvedValue([])
  mocks.decideCorrection.mockReset().mockResolvedValue(undefined)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const render = async (hubProps = {}) => act(async () => root.render(
  <EntrepriseActiveProvider>
    <MemoryRouter initialEntries={['/employes/coffre-rh']}>
      <Routes>
        <Route path="/employes" element={<><p>Employés en arrière-plan</p><Outlet /></>}>
          <Route path="coffre-rh" element={<EmployeeHrDocumentsHub {...hubProps} />} />
        </Route>
      </Routes>
    </MemoryRouter>
  </EntrepriseActiveProvider>,
))

describe('coffre RH de l’entreprise', () => {
  it('réunit le coffre, les documents d’une personne et ses demandes dans une seule modale', async () => {
    await render()
    const dialog = host.querySelector('[role="dialog"][aria-modal="true"]')
    const tabs = [...dialog.querySelectorAll('[role="tab"]')]
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Coffre de l’entreprise', 'Documents RH', 'Demandes de correction'])

    await act(async () => tabs[1].click())
    const picker = dialog.querySelector('#ehr-hub-employee')
    const selectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
    await act(async () => {
      selectValue.call(picker, 'emp-1')
      picker.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(mocks.listEmployeeDocs).toHaveBeenCalledWith('emp-1')
    expect(dialog.textContent).toContain('Documents RH')

    await act(async () => tabs[2].click())
    expect(mocks.listCorrections).toHaveBeenCalledWith('emp-1')
    expect(dialog.textContent).toContain('Une demande ne change pas la fiche tout de suite.')
    expect(dialog.textContent).toContain('Après approbation, les changements sont appliqués et ajoutés à l’historique du dossier.')
    expect(dialog.textContent).toContain('Actualiser')
    expect(dialog.textContent).toContain('Aucune demande de correction pour le moment')
    expect(dialog.textContent).toContain('Les demandes de correction de la personne apparaîtront ici.')
    expect(host.querySelectorAll('[role="dialog"]')).toHaveLength(1)
  })

  it('invite à choisir une personne dans les demandes, même sans sélection', async () => {
    await render({ enterpriseId: 'ent-1', initialTab: 'corrections' })
    const dialog = host.querySelector('[role="dialog"]')
    expect(dialog.querySelector('#ehr-tab-corrections').getAttribute('aria-selected')).toBe('true')
    expect(dialog.querySelector('label[for="ehr-hub-employee"]').textContent).toBe('Personne')
    expect(dialog.querySelector('#ehr-hub-employee option').textContent).toBe('Choisir une personne…')
    expect(dialog.textContent).toContain('Sélectionnez une personne pour consulter ses demandes de correction.')
    expect(mocks.listCorrections).not.toHaveBeenCalled()
  })

  it('montre clairement la valeur actuelle et la proposition dans une demande', async () => {
    mocks.listCorrections.mockResolvedValue([{
      request_id: 'request-1', status: 'pending', created_at: '2026-01-02T10:00:00Z',
      requested_changes: { first_name: 'Awa-Marie' }, original_values: { first_name: 'Awa' },
    }])
    await render({ enterpriseId: 'ent-1', initialEmployeeId: 'emp-1', initialTab: 'corrections' })
    expect(host.textContent).toContain('Prénom')
    expect(host.textContent).toContain('Actuellement')
    expect(host.textContent).toContain('Awa')
    expect(host.textContent).toContain('Proposition')
    expect(host.textContent).toContain('Awa-Marie')
  })

  it('depuis une fiche, ouvre le même modal sur la personne et l’onglet Documents RH', async () => {
    await render({ enterpriseId: 'ent-1', initialEmployeeId: 'emp-2', initialTab: 'documents', adminId: 'admin-1', enterpriseCountryCode: 'BJ' })
    expect(mocks.listEmployeeDocs).toHaveBeenCalledWith('emp-2')
    expect(host.querySelector('#ehr-hub-employee').value).toBe('emp-2')
    expect(host.querySelector('#ehr-tab-documents').getAttribute('aria-selected')).toBe('true')
    expect(host.querySelector('[role="dialog"]')).toBeTruthy()
  })

  it('s’ouvre comme une modale sur Employés et affiche un état vide compact', async () => {
    mocks.listEnterprise.mockResolvedValue([])
    await render()
    expect(host.textContent).toContain('Employés en arrière-plan')
    const dialog = host.querySelector('[role="dialog"][aria-modal="true"]')
    expect(dialog).toBeTruthy()
    expect(dialog.getAttribute('aria-labelledby')).toBe('ehr-hub-title')
    expect(dialog.textContent).toContain('Coffre RH de l’entreprise')
    expect(dialog.textContent).toContain('Recherche et actions groupées sur les documents de plusieurs personnes.')
    expect(dialog.textContent).toContain('Actualiser')
    expect(dialog.textContent).toContain('Aucun document dans le coffre RH pour le moment.')
    expect(dialog.textContent).toContain('Les documents déposés pour les personnes apparaîtront ici.')
    await act(async () => host.querySelector('[aria-label="Fermer le coffre RH"]').click())
    expect(host.querySelector('[role="dialog"]')).toBeNull()
    expect(host.textContent).toContain('Employés en arrière-plan')
  })

  it('ferme avec Échap et rend le défilement à la page Employés', async () => {
    await render()
    expect(document.body.style.overflow).toBe('hidden')
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(host.querySelector('[role="dialog"]')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('envoie plusieurs fichiers à toutes les personnes sélectionnées', async () => {
    await render({ enterpriseId: 'ent-1', adminId: 'admin-1' })
    const recipients = host.querySelectorAll('.ehr-hub-recipient-list input[type="checkbox"]')
    await act(async () => { recipients[0].click(); recipients[1].click() })

    const files = [
      new File(['contrat'], 'contrat.pdf', { type: 'application/pdf' }),
      new File(['attestation'], 'attestation.pdf', { type: 'application/pdf' }),
    ]
    const input = host.querySelector('.ehr-hub-upload-file input')
    Object.defineProperty(input, 'files', { configurable: true, value: files })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    await act(async () => host.querySelector('.ehr-hub-upload form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

    expect(mocks.add).toHaveBeenCalledTimes(4)
    expect(mocks.add.mock.calls.map(([payload]) => [payload.employeeId, payload.file.name])).toEqual([
      ['emp-1', 'contrat.pdf'], ['emp-1', 'attestation.pdf'],
      ['emp-2', 'contrat.pdf'], ['emp-2', 'attestation.pdf'],
    ])
    expect(host.textContent).toContain('4 document(s) envoyé(s) à 2 personne(s).')
  })

  it('regroupe toutes les personnes, distingue les documents privés et exécute un lot groupé', async () => {
    await render()
    expect(mocks.listEnterprise).toHaveBeenCalledWith('ent-1')
    expect(host.textContent).toContain('Awa Test')
    expect(host.textContent).toContain('Komi Test')
    expect(host.textContent).toContain('Privé')
    expect(host.textContent).toContain('Archivé')
    const checks = host.querySelectorAll('.ehr-hub-doc input[type="checkbox"]')
    await act(async () => { checks[0].click(); checks[1].click() })
    const shareButton = [...host.querySelectorAll('.ehr-hub-actions button')].find((button) => button.textContent.includes('Partager'))
    await act(async () => shareButton.click())
    expect(mocks.bulkUpdate).toHaveBeenCalledWith(['d-1', 'd-2'], { employee_visible: true })
  })

  it('filtre par personne et confirme avant une suppression groupée', async () => {
    await render()
    const search = host.querySelector('.ehr-hub-search input')
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(search), 'value').set
    await act(async () => { setter.call(search, 'Komi'); search.dispatchEvent(new Event('input', { bubbles: true })); search.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(host.querySelector('.ehr-hub-groups').textContent).toContain('Komi Test')
    expect(host.querySelector('.ehr-hub-groups').textContent).not.toContain('Awa Test')
    await act(async () => host.querySelector('.ehr-hub-doc input[type="checkbox"]').click())
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await act(async () => [...host.querySelectorAll('.ehr-hub-actions button')].find((button) => button.textContent.includes('Supprimer')).click())
    expect(confirm).toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
    confirm.mockRestore()
  })
})
