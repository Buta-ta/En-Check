// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import EnterpriseHrVaultModal from '../../components/EnterpriseHrVaultModal'

const mocks = vi.hoisted(() => ({ documents: vi.fn(), corrections: vi.fn(), add: vi.fn(), remove: vi.fn(), review: vi.fn(), close: vi.fn(), folders: vi.fn(), bulk: vi.fn(), createFolder: vi.fn(), toggleFolder: vi.fn(), qualify: vi.fn() }))
vi.mock('../../services/employeeHrDocuments', () => ({
  HR_DOCUMENT_CATEGORIES: [{ value: 'other', label: 'Autre' }, { value: 'contract', label: 'Contrat' }],
  listerDossiersRh: mocks.folders, mettreAJourDocumentsRh: mocks.bulk, creerDossierRh: mocks.createFolder, definirDossierRhActif: mocks.toggleFolder, qualifierDocumentJuridiqueRh: mocks.qualify,
  listerDocumentsEntreprise: mocks.documents, ajouterDocumentRh: mocks.add, supprimerDocumentRh: mocks.remove,
  validerFichierRh: (file) => { if (file.size > 10 * 1024 * 1024) throw new Error('Le fichier dépasse la limite de 10 Mo.') },
}))
vi.mock('../../services/employeeProfileCorrections', () => ({
  demandesCorrectionEntreprise: mocks.corrections, traiterDemandeCorrectionDossier: mocks.review,
  demandesCorrectionDossierAdmin: vi.fn(), CHAMPS_CORRECTION_DOSSIER: { phone: { label: 'Téléphone' } },
}))
vi.mock('../../components/StorageDocumentLink', () => ({ default: ({ children }) => <a href="#document">{children}</a> }))

const people = [
  { id: 'e1', enterprise_id: 'ent1', first_name: 'Emma', last_name: 'BAYLE', matricule: 'ENN-0001' },
  { id: 'e2', enterprise_id: 'ent1', first_name: 'Hippo', last_name: 'BIYOKILA', matricule: 'ENN-0002' },
  { id: 'foreign', enterprise_id: 'ent2', first_name: 'Autre', last_name: 'Entreprise' },
]
const requests = [
  { request_id: 'r1', employee_id: 'e1', employee_name: 'Emma BAYLE', status: 'pending', requested_changes: { phone: '123' }, original_values: { phone: '000' } },
  { request_id: 'r2', employee_id: 'not-in-directory', employee_name: 'Buci Code', status: 'pending', requested_changes: { phone: '456' } },
]
let root, host, trigger
const query = (selector) => document.querySelector(selector)
const queryAll = (selector) => document.querySelectorAll(selector)
const buttons = () => [...document.querySelectorAll('.hrv-modal button')]
const button = (text) => buttons().find((node) => node.textContent.includes(text))
const click = async (element) => act(async () => element.click())
const change = async (element, value) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
})
const render = async (props = {}) => act(async () => root.render(<EnterpriseHrVaultModal enterpriseId="ent1" employees={people} adminId="admin1" onClose={mocks.close} initialTab="documents" {...props} />))
const addFile = async (name = 'contrat.pdf') => {
  const file = new File(['contrat'], name, { type: 'application/pdf' })
  const input = query('input[type="file"]')
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  return file
}
const choosePerson = async (index = 0) => click(document.querySelectorAll('.hrv-person [role="switch"]')[index])
const send = async () => act(async () => query('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.clearAllMocks()
  mocks.folders.mockReset().mockResolvedValue([{ id: 'contracts', name: 'Contrats', is_active: true, legacy_category: 'contract' }])
  mocks.bulk.mockReset().mockResolvedValue(1)
  mocks.documents.mockReset().mockResolvedValue([])
  mocks.corrections.mockReset().mockResolvedValue(requests)
  mocks.add.mockReset().mockResolvedValue({})
  mocks.review.mockReset().mockResolvedValue(undefined)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  trigger.remove()
  vi.restoreAllMocks()
})

describe('coffre RH — maquette retenue et demandes globales', () => {
  it('charge toutes les demandes dès l’ouverture, sans sélectionner de salarié', async () => {
    await render()
    expect(mocks.corrections).toHaveBeenCalledWith('ent1')
    expect(query('.hrv-badge').textContent).toBe('2 à traiter')
    expect(query('.hrv-notification').textContent).toContain('Buci Code')
    expect(query('.hrv-notification').textContent).toContain('Tous les employés')
    expect(query('.hrv-selection-count').textContent).toBe('0 sélectionné')
    expect(query('.hrv-people').textContent).not.toContain('Autre Entreprise')
  })

  it('ouvre directement la liste globale, sans repli ni sélection d’employé', async () => {
    await render()
    await click(button('Voir les demandes'))
    const panel = query('[role="tabpanel"]:not([hidden])')
    expect(panel.textContent).toContain('Buci Code')
    expect(panel.querySelector('details')).toBeNull()
    expect(panel.querySelectorAll('.hrv-request-row')).toHaveLength(2)
  })

  it('retire la notification après traitement et recharge le compteur', async () => {
    mocks.corrections.mockResolvedValueOnce([requests[0]]).mockResolvedValue([])
    await render()
    await click(button('Voir les demandes'))
    await click(button('Approuver et appliquer'))
    expect(mocks.review).toHaveBeenCalledWith('r1', 'approved', '')
    expect(query('.hrv-badge')).toBeNull()
    expect(query('.hrv-notification')).toBeNull()
    expect(query('[role="tabpanel"]:not([hidden])').textContent).toContain('Aucune demande de correction en attente')
  })

  it('ne transforme pas une erreur de chargement en absence de demandes', async () => {
    mocks.corrections.mockRejectedValue(new Error('Accès refusé'))
    await render()
    await click(button('Demandes de correction'))
    expect(query('[role="alert"]').textContent).toContain('Accès refusé')
    expect(query('[role="tabpanel"]:not([hidden])').textContent).not.toContain('Aucune demande')
    expect(button('Réessayer')).toBeTruthy()
  })

  it('réactualise les demandes au retour dans la fenêtre, indépendamment de la recherche', async () => {
    mocks.corrections.mockResolvedValueOnce([]).mockResolvedValue(requests)
    await render()
    await change(query('input[aria-label="Rechercher un destinataire"]'), 'personne absente')
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(query('.hrv-badge').textContent).toBe('2 à traiter')
    expect(query('.hrv-notification').textContent).toContain('Buci Code')
  })

  it('envoie à chaque destinataire, avec métadonnées et partage explicitement choisi', async () => {
    await render()
    const file = await addFile()
    await choosePerson(0)
    await choosePerson(1)
    await change(query('.hrv-metadata select'), 'contracts')
    await change(queryAll('.hrv-metadata select')[1], 'cdd')
    await change(query('.hrv-metadata input[type="date"]'), '2027-02-01')
    expect(query('.hrv-sharing [role="switch"]').getAttribute('aria-checked')).toBe('false')
    await click(query('.hrv-sharing [role="switch"]'))
    expect(query('.hrv-footer p').textContent).toBe('1 document · 2 destinataires')
    await send()
    expect(mocks.add).toHaveBeenCalledTimes(2)
    expect(mocks.add).toHaveBeenNthCalledWith(1, { file, employeeId: 'e1', enterpriseId: 'ent1', uploadedBy: 'admin1', folderId: 'contracts', legalDocumentType: 'cdd', category: 'contract', expiresOn: '2027-02-01', employeeVisible: true })
    expect(mocks.add.mock.calls[1][0].employeeId).toBe('e2')
    expect(query('[role="tab"][aria-selected="true"]').textContent).toBe('Coffre de l’entreprise')
  })

  it('ne double pas un dépôt réussi lors de la reprise d’un envoi partiel', async () => {
    mocks.add.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Réseau indisponible')).mockResolvedValue({})
    await render()
    await addFile()
    await choosePerson(0)
    await choosePerson(1)
    await send()
    expect(query('[role="alert"]').textContent).toContain('1 dépôt(s) réussi(s), 1 échec(s)')
    await send()
    expect(mocks.add).toHaveBeenCalledTimes(3)
    expect(mocks.add.mock.calls.map(([args]) => args.employeeId)).toEqual(['e1', 'e2', 'e2'])
  })

  it('sélectionne seulement les résultats recherchés, conserve les autres choix', async () => {
    await render()
    await choosePerson(0)
    await change(query('input[aria-label="Rechercher un destinataire"]'), 'ENN-0002')
    await click(query('.hrv-select-all [role="switch"]'))
    expect(query('.hrv-selection-count').textContent).toBe('2 sélectionnés')
    await click(query('.hrv-select-all [role="switch"]'))
    expect(query('.hrv-selection-count').textContent).toBe('1 sélectionné')
  })

  it('accepte le glisser-déposer et permet de retirer le fichier avant envoi', async () => {
    await render()
    const file = new File(['pdf'], 'depose.pdf', { type: 'application/pdf' })
    const event = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: { files: [file] } })
    await act(async () => query('.hrv-dropzone').dispatchEvent(event))
    expect(query('.hrv-files').textContent).toContain('depose.pdf')
    await click(query('button[aria-label="Retirer depose.pdf"]'))
    expect(query('.hrv-files')).toBeNull()
  })

  it('verrouille les contrôles et la fermeture pendant l’envoi', async () => {
    let resolve
    mocks.add.mockReturnValue(new Promise((done) => { resolve = done }))
    await render()
    await addFile()
    await choosePerson()
    await send()
    expect(query('.hrv-form-fields').disabled).toBe(true)
    expect(query('[aria-label="Fermer le coffre RH"]').disabled).toBe(true)
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(mocks.close).not.toHaveBeenCalled()
    await act(async () => resolve({}))
  })

  it('gère le clavier, le fond inerte et la restitution du focus', async () => {
    await render()
    expect(document.body.style.overflow).toBe('hidden')
    expect(host.inert).toBe(true)
    expect(document.activeElement).toBe(query('[role="dialog"]'))
    await act(async () => query('[role="tab"][aria-selected="true"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
    expect(query('[role="tab"][aria-selected="true"]').textContent).toContain('Demandes de correction')
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(mocks.close).toHaveBeenCalledOnce()
    await act(async () => root.render(null))
    expect(document.activeElement).toBe(trigger)
    expect(host.inert).not.toBe(true)
    expect(document.body.style.overflow).toBe('')
  })

  it('garde un compteur global exact même quand la liste est paginée', async () => {
    mocks.corrections.mockResolvedValue(Array.from({ length: 31 }, (_, i) => ({ ...requests[0], request_id: `r${i}` })))
    await render()
    expect(query('.hrv-badge').textContent).toBe('31 à traiter')
    await click(button('Voir les demandes'))
    expect(document.querySelectorAll('.hrv-request-row')).toHaveLength(25)
    await click(buttons().find((node) => node.textContent === 'Suivant' && !node.closest('[hidden]')))
    expect(document.querySelectorAll('.hrv-request-row')).toHaveLength(6)
  })

  it('réserve l’ajout aux rôles autorisés', async () => {
    await render({ canWrite: false })
    expect(query('.hrv-footer .hrv-primary').disabled).toBe(true)
    expect(query('.hrv-form-fields').disabled).toBe(true)
    await send()
    expect(mocks.add).not.toHaveBeenCalled()
  })

  it('pose le double feutre, sans flou ni couleur inventée', () => {
    const css = readFileSync('src/components/EnterpriseHrVaultModal.css', 'utf8')
    expect(css).toContain('0 0 0 6px var(--charte-douce)')
    expect(css).toContain('15px 18px 0 0 var(--charte-douce)')
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(css).not.toContain('backdrop-filter')
    const tokens = readFileSync('src/styles/tokens.css', 'utf8')
    for (const [, token] of css.matchAll(/var\((--charte-[\w-]+)\)/g)) expect(tokens).toContain(`${token}:`)
  })
})

describe('coffre RH — fidélité et protections de la nouvelle structure', () => {
  it('ouvre le coffre par défaut, en tableau, avec ses dossiers et uniquement des toggles', async () => {
    await render({ initialTab: 'vault' })
    expect(query('.hrv-modal').classList.contains('hrv-modal--vault')).toBe(true)
    expect(query('[role="tab"][aria-selected="true"]').textContent).toBe('Coffre de l’entreprise')
    expect(query('.hrv-folder-nav').textContent).toContain('Contrats')
    expect(query('.hrv-document-table')).toBeTruthy()
    expect(query('input[type="checkbox"]')).toBeNull()
    expect(queryAll('.hrv-columns > section')).toHaveLength(2)
    expect(query('.hrv-inbox > aside')).toBeTruthy()
    expect(query('.hrv-inbox > article')).toBeTruthy()
  })

  it('conserve la réponse saisie si le traitement échoue et permet de réessayer', async () => {
    mocks.review.mockRejectedValueOnce(new Error('La fiche a changé depuis la demande.'))
    await render({ initialTab: 'corrections' })
    await change(query('.hrv-review-note textarea'), 'Merci de vérifier votre numéro.')
    await click(button('Approuver et appliquer'))
    expect(query('.hrv-request-detail [role="alert"]').textContent).toContain('La fiche a changé')
    expect(query('.hrv-review-note textarea').value).toBe('Merci de vérifier votre numéro.')
    await click(button('Approuver et appliquer'))
    expect(mocks.review).toHaveBeenLastCalledWith('r1', 'approved', 'Merci de vérifier votre numéro.')
  })

  it('sépare les décisions approuvées/refusées et conserve leur historique', async () => {
    mocks.corrections.mockResolvedValue([
      ...requests,
      { ...requests[0], request_id: 'approved', status: 'approved', employee_name: 'Décision approuvée', review_note: 'Mis à jour' },
      { ...requests[0], request_id: 'rejected', status: 'rejected', employee_name: 'Décision refusée' },
    ])
    await render({ initialTab: 'corrections' })
    await click(button('Approuvées'))
    expect(query('.hrv-request-detail').textContent).toContain('Décision approuvée')
    expect(query('.hrv-request-detail').textContent).toContain('Mis à jour')
    expect(query('.hrv-review-note')).toBeNull()
    await click(button('Refusées'))
    expect(query('.hrv-request-detail').textContent).toContain('Décision refusée')
    await click(button('Historique'))
    expect(queryAll('.hrv-request-row')).toHaveLength(4)
    expect(query('.hrv-badge').textContent).toBe('2 à traiter')
  })

  it('bloque les décisions et le partage pour un rôle en consultation', async () => {
    mocks.documents.mockResolvedValue([{ id: 'doc1', employee_id: 'e1', file_name: 'Privé.pdf', employee_visible: false }])
    await render({ canWrite: false, initialTab: 'vault' })
    expect(query('[aria-label="Partager Privé.pdf"]').disabled).toBe(true)
    await click(query('[aria-label="Sélectionner Privé.pdf"]'))
    expect(button('Partager').disabled).toBe(true)
    await click(button('Demandes de correction'))
    expect(button('Approuver et appliquer').disabled).toBe(true)
    expect(button('Refuser').disabled).toBe(true)
    expect(mocks.bulk).not.toHaveBeenCalled()
    expect(mocks.review).not.toHaveBeenCalled()
  })

  it('exige l’échéance du dossier avant tout dépôt et exclut les personnes désactivées', async () => {
    mocks.folders.mockResolvedValue([{ id: 'medical', name: 'Médical', legacy_category: 'medical', is_active: true, require_expiry: true }])
    await render({ employees: [...people, { id: 'inactive', enterprise_id: 'ent1', first_name: 'Inactif', is_active: false }] })
    expect(query('.hrv-people').textContent).not.toContain('Inactif')
    await addFile()
    await choosePerson()
    await change(query('.hrv-metadata select'), 'medical')
    await send()
    expect(mocks.add).not.toHaveBeenCalled()
    expect(query('[role="alert"]').textContent).toContain('exige une date d’échéance')
  })
})
