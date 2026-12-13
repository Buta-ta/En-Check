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
  listerDocumentsEntreprise: mocks.listEnterprise,
  validerFichierRh: vi.fn(),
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
  demandesCorrectionEntreprise: mocks.listCorrections,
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
  vi.restoreAllMocks()
})

const query = (selector) => document.querySelector(selector)
const all = (selector) => [...document.querySelectorAll(selector)]
const button = (text) => all('.hrv-modal button').find((node) => node.textContent.trim() === text && !node.closest('[hidden]'))
const click = async (node) => act(async () => node.click())
const change = async (node, value) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set.call(node, value)
  node.dispatchEvent(new Event('input', { bubbles: true }))
  node.dispatchEvent(new Event('change', { bubbles: true }))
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

describe('coffre RH — un seul modal pour la route et la fiche', () => {
  it('réutilise les trois onglets et ne demande pas de sélectionner une personne pour les corrections', async () => {
    await render()
    expect(all('[role="dialog"]')).toHaveLength(1)
    expect(all('[role="tab"]').map((tab) => tab.textContent)).toEqual(['Coffre de l’entreprise', 'Documents RH', 'Demandes de correction'])
    expect(mocks.listEnterprise).toHaveBeenCalledWith('ent-1')
    expect(mocks.listCorrections).toHaveBeenCalledWith('ent-1')
    await click(all('[role="tab"]')[2])
    expect(query('[role="tabpanel"]:not([hidden])').textContent).toContain('Aucune demande de correction en attente')
    expect(query('#ehr-hub-employee')).toBeNull()
    expect(all('input[type="checkbox"]')).toHaveLength(0)
  })

  it('conserve la préselection individuelle pour envoyer à la personne depuis sa fiche', async () => {
    await render({ enterpriseId: 'ent-1', initialEmployeeId: 'emp-2', initialTab: 'documents', adminId: 'admin-1', enterpriseCountryCode: 'BJ' })
    expect(query('[role="tab"][aria-selected="true"]').textContent).toBe('Documents RH')
    expect(query('[aria-label="Sélectionner Komi Test"]').getAttribute('aria-checked')).toBe('true')
    expect(query('[aria-label="Sélectionner Awa Test"]').getAttribute('aria-checked')).toBe('false')
    expect(all('[role="dialog"]')).toHaveLength(1)
  })

  it('affiche immédiatement les corrections entreprise et le détail avant/après', async () => {
    mocks.listCorrections.mockResolvedValue([{ request_id: 'r1', employee_id: 'emp-1', employee_name: 'Awa Test', status: 'pending', requested_changes: { first_name: 'Awa-Marie' }, original_values: { first_name: 'Awa' }, employee_note: 'Prénom complet.' }])
    await render({ enterpriseId: 'ent-1', initialTab: 'corrections' })
    expect(query('.hrv-request-detail').textContent).toContain('Actuellement')
    expect(query('.hrv-request-detail').textContent).toContain('Proposition')
    expect(query('.hrv-request-detail').textContent).toContain('Awa-Marie')
    expect(query('.hrv-person-note').textContent).toContain('Prénom complet.')
    await change(query('.hrv-review-note textarea'), 'Merci pour la précision')
    await click(button('Refuser'))
    expect(mocks.decideCorrection).toHaveBeenCalledWith('r1', 'rejected', 'Merci pour la précision')
  })

  it('affiche un état vide et ferme vers Employés avec Échap', async () => {
    mocks.listEnterprise.mockResolvedValue([])
    await render()
    expect(host.textContent).toContain('Employés en arrière-plan')
    expect(query('[role="dialog"]').textContent).toContain('Aucun document dans le coffre pour le moment.')
    expect(document.body.style.overflow).toBe('hidden')
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(query('[role="dialog"]')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('filtre les archives séparément et partage les documents sélectionnés par toggle', async () => {
    await render()
    expect(query('.hrv-document-table').textContent).toContain('Awa Test')
    expect(query('.hrv-document-table').textContent).not.toContain('Attestation.pdf')
    await click(query('[aria-label="Sélectionner Contrat.pdf"]'))
    await click(button('Partager'))
    expect(mocks.bulkUpdate).toHaveBeenCalledWith(['d-1'], { employee_visible: true })
    await click(button('Archivés'))
    expect(query('.hrv-document-table').textContent).toContain('Komi Test')
    expect(query('.hrv-document-table').textContent).toContain('Archivé')
    await click(query('[aria-label="Sélectionner Attestation.pdf"]'))
    await click(query('[aria-label="Autres actions sur les documents"]'))
    await click(button('Restaurer'))
    expect(mocks.bulkUpdate).toHaveBeenLastCalledWith(['d-2'], { is_archived: false })
  })

  it('déplace avec une échéance, archive et retire le partage sans supprimer les fichiers', async () => {
    await render()
    await click(query('[aria-label="Sélectionner Contrat.pdf"]'))
    await click(button('Déplacer'))
    await change(query('.hrv-inline-actions select'), 'f-1')
    await change(query('.hrv-inline-actions input[type="date"]'), '2027-04-01')
    await act(async () => query('.hrv-inline-actions').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mocks.bulkUpdate).toHaveBeenLastCalledWith(['d-1'], { folder_id: 'f-1', expires_on: '2027-04-01' })
    await click(query('[aria-label="Sélectionner Contrat.pdf"]'))
    await click(button('Archiver'))
    expect(mocks.bulkUpdate).toHaveBeenLastCalledWith(['d-1'], { is_archived: true })
    await click(query('[aria-label="Sélectionner Contrat.pdf"]'))
    await click(query('[aria-label="Autres actions sur les documents"]'))
    await click(button('Retirer le partage'))
    expect(mocks.bulkUpdate).toHaveBeenLastCalledWith(['d-1'], { employee_visible: false })
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('garde la qualification explicite et les repères juridiques existants dans le coffre', async () => {
    await render({ enterpriseCountryCode: 'BJ' })
    await click(query('[aria-label="Sélectionner Contrat.pdf"]'))
    await click(query('[aria-label="Autres actions sur les documents"]'))
    expect(query('[aria-label="Repère juridique contextuel"]')).toBeNull()
    await change(query('[aria-label="Type de Contrat.pdf"]'), 'cdd')
    expect(mocks.qualify).toHaveBeenCalledWith('d-1', 'cdd')
  })

  it('confirme avant de supprimer et réserve cette action aux rôles autorisés', async () => {
    await render({ canDelete: true })
    await click(query('[aria-label="Sélectionner Contrat.pdf"]'))
    await click(query('[aria-label="Autres actions sur les documents"]'))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await click(button('Supprimer'))
    expect(confirm).toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    await click(button('Supprimer'))
    expect(mocks.remove).toHaveBeenCalledWith(documents[0])
  })

  it('propose la création des dossiers avec leurs règles en toggles', async () => {
    await render({ adminId: 'admin-1' })
    await click(button('Gérer les dossiers'))
    await change(query('.hrv-folder-manager input[maxlength="80"]'), 'Visites médicales')
    await click(query('[aria-label="Échéance obligatoire du dossier"]'))
    await act(async () => query('.hrv-folder-manager form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mocks.createFolder).toHaveBeenCalledWith(expect.objectContaining({ enterpriseId: 'ent-1', adminId: 'admin-1', name: 'Visites médicales', requireExpiry: true, defaultEmployeeVisible: false }))
  })

  it('réessaie le chargement des destinataires après un échec sans autoriser un envoi incomplet', async () => {
    mocks.listEmployees.mockRejectedValueOnce(new Error('Liste temporairement indisponible'))
    await render({ initialTab: 'documents' })
    expect(query('[role="alert"]').textContent).toContain('Liste temporairement indisponible')
    expect(query('.hrv-form-fields').disabled).toBe(true)
    await click(button('Réessayer'))
    expect(query('.hrv-form-fields').disabled).toBe(false)
    expect(query('.hrv-people').textContent).toContain('Awa Test')
  })
})


it('montre les photos depuis une fiche dans les destinataires et les corrections, avec repli sur initiales', async () => {
  mocks.listEmployees.mockResolvedValue({ employees: [
    { id: 'emp-1', enterprise_id: 'ent-1', first_name: 'Awa', last_name: 'Test', photo_url: 'https://example.com/awa.jpg' },
    { id: 'emp-2', enterprise_id: 'ent-1', first_name: 'Komi', last_name: 'Test', photo_url: null },
  ], countryCode: 'BJ' })
  mocks.listCorrections.mockResolvedValue([{
    request_id: 'r1', employee_id: 'emp-1', employee_name: 'Awa Test', status: 'pending', requested_changes: { first_name: 'Awa-Marie' },
  }])
  await render({ enterpriseId: 'ent-1', initialEmployeeId: 'emp-1', initialTab: 'documents' })
  expect(query('.hrv-person .hrv-avatar img').getAttribute('src')).toBe('https://example.com/awa.jpg')
  expect(all('.hrv-person .hrv-avatar')[1].textContent).toBe('KT')
  await act(async () => query('.hrv-person .hrv-avatar img').dispatchEvent(new Event('error')))
  expect(all('.hrv-person .hrv-avatar')[0].textContent).toBe('AT')
  await click(all('[role="tab"]')[2])
  expect(query('.hrv-request-row .hrv-avatar img').getAttribute('src')).toBe('https://example.com/awa.jpg')
  expect(query('.hrv-request-detail .hrv-avatar img').getAttribute('src')).toBe('https://example.com/awa.jpg')
})
