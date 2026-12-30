import { beforeEach, describe, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ client: null }))
vi.mock('../../lib/db', () => ({ db: () => mock.client }))
import { reprendreConvention } from '../enterpriseConventionDocuments'
const file = { name: 'accord.pdf', type: 'application/pdf', size: 15 }
const document = { id: 'doc', uploaded_by: 'admin', file_name: file.name, mime_type: file.type, size_bytes: file.size, file_path: 'chemin' }
let completion, upload, remove
beforeEach(() => {
  completion = false
  upload = vi.fn(async () => { throw new Error('réponse perdue') })
  remove = vi.fn()
  mock.client = {
    storage: { from: () => ({ upload, remove }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: completion ? { document_id: 'doc' } : null, error: null }) }) }),
      insert: async () => { completion = true; return { error: null } },
    }),
  }
})
describe('reprise du dépôt conventionnel', () => {
  it('finalise après réponse réseau perdue sans supprimer le fichier', async () => {
    expect(await reprendreConvention({ document, file, adminId: 'admin' })).toEqual({ complete: true })
    expect(upload).toHaveBeenCalledOnce()
    expect(remove).not.toHaveBeenCalled()
  })
  it('ne renvoie pas de succès si la finalisation et sa vérification échouent', async () => {
    mock.client.from = () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }), insert: async () => ({ error: new Error('refus') }) })
    const result = await reprendreConvention({ document, file, adminId: 'admin' })
    expect(result.complete).toBe(false)
    expect(remove).not.toHaveBeenCalled()
  })
  it('refuse un autre déposant ou un fichier de métadonnées différentes', async () => {
    await expect(reprendreConvention({ document, file, adminId: 'autre' })).rejects.toThrow()
    await expect(reprendreConvention({ document, file: { ...file, size: 16 }, adminId: 'admin' })).rejects.toThrow()
    expect(upload).not.toHaveBeenCalled()
  })
  it('évite un deuxième envoi quand la finalisation est déjà visible', async () => {
    completion = true
    expect(await reprendreConvention({ document, file, adminId: 'admin' })).toEqual({ complete: true })
    expect(upload).not.toHaveBeenCalled()
  })
})
