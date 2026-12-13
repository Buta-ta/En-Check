import { beforeEach, describe, expect, it, vi } from 'vitest'
import { signedPrivateDocumentUrl, storagePathFromReference, supprimerDocumentPrive } from '../privateDocumentStorage'

const storageMock = vi.hoisted(() => ({
  from: vi.fn(),
  createSignedUrl: vi.fn(),
  remove: vi.fn(),
}))

vi.mock('../../lib/db', () => ({
  db: () => ({ storage: { from: storageMock.from } }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  storageMock.from.mockImplementation(() => ({
    createSignedUrl: storageMock.createSignedUrl,
    remove: storageMock.remove,
  }))
  storageMock.createSignedUrl.mockResolvedValue({
    data: { signedUrl: 'https://example.test/storage/v1/object/sign/documents/signed' },
    error: null,
  })
  storageMock.remove.mockResolvedValue({ error: null })
})

describe('conversion des références Storage privées', () => {
  it('accepte les chemins bruts et les anciennes URL publiques', () => {
    expect(storagePathFromReference('absences/enterprise/proof.pdf')).toBe('absences/enterprise/proof.pdf')
    expect(storagePathFromReference('https://example.test/storage/v1/object/public/documents/tasks/t1/e1/proof%20final.pdf?download=1'))
      .toBe('tasks/t1/e1/proof final.pdf')
  })

  it('n’accepte pas une URL d’un autre bucket ou sans route Storage', () => {
    expect(storagePathFromReference('https://example.test/storage/v1/object/public/photos/portrait.jpg')).toBeNull()
    expect(storagePathFromReference('https://example.test/private/document.pdf')).toBeNull()
    expect(storagePathFromReference('')).toBeNull()
  })

  it('demande une URL signée courte dans le bucket et sur le chemin attendus', async () => {
    const url = await signedPrivateDocumentUrl(
      'https://example.test/storage/v1/object/public/documents/tasks/t1/e1/proof.pdf',
    )
    expect(url).toContain('/object/sign/documents/')
    expect(storageMock.from).toHaveBeenCalledWith('documents')
    expect(storageMock.createSignedUrl).toHaveBeenCalledWith('tasks/t1/e1/proof.pdf', 300)
  })

  it('échoue fermé sur un chemin invalide ou un document inaccessible', async () => {
    await expect(signedPrivateDocumentUrl('https://example.test/not-storage')).rejects.toThrow('chemin du document est invalide')
    storageMock.createSignedUrl.mockResolvedValueOnce({ data: null, error: new Error('denied') })
    await expect(signedPrivateDocumentUrl('tasks/t1/e1/private.pdf')).rejects.toThrow('accès à ce document')
  })

  it('supprime uniquement le chemin extrait dans le bucket demandé', async () => {
    await supprimerDocumentPrive(
      'https://example.test/storage/v1/object/public/employee-hr-documents/hr-documents/e1/s1/id/contrat.pdf',
      'employee-hr-documents',
    )
    expect(storageMock.from).toHaveBeenCalledWith('employee-hr-documents')
    expect(storageMock.remove).toHaveBeenCalledWith(['hr-documents/e1/s1/id/contrat.pdf'])
    storageMock.remove.mockResolvedValueOnce({ error: new Error('denied') })
    await expect(supprimerDocumentPrive('tasks/t1/e1/private.pdf')).rejects.toThrow('Impossible de supprimer')
  })
})
