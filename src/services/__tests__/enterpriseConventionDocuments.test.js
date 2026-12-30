import { beforeEach, describe, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ client: null }))
vi.mock('../../lib/db', () => ({ db: () => mock.client }))
import { definirRevueConvention, listerConventionsEntreprise, reprendreConvention } from '../enterpriseConventionDocuments'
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
  it('relit après une réponse de finalisation perdue sans renvoyer le fichier', async () => {
    mock.client.from = () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: completion ? { document_id: 'doc' } : null, error: null }) }) }),
      insert: async () => { completion = true; throw new Error('réponse perdue') },
    })
    expect(await reprendreConvention({ document, file, adminId: 'admin' })).toEqual({ complete: true })
    expect(upload).toHaveBeenCalledOnce()
    expect(remove).not.toHaveBeenCalled()
  })
  it('reste non confirmé si la finalisation et la relecture ne répondent pas', async () => {
    let lectures = 0
    mock.client.from = () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => { if (++lectures === 1) return { data: null, error: null }; throw new Error('réseau') } }) }),
      insert: async () => { throw new Error('réseau') },
    })
    expect((await reprendreConvention({ document, file, adminId: 'admin' })).complete).toBe(false)
    expect(upload).toHaveBeenCalledOnce()
    expect(remove).not.toHaveBeenCalled()
  })
  it('ne renvoie rien si la première vérification échoue', async () => {
    mock.client.from = () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { throw new Error('réseau') } }) }) })
    await expect(reprendreConvention({ document, file, adminId: 'admin' })).rejects.toThrow('Impossible de vérifier')
    expect(upload).not.toHaveBeenCalled()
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

describe('liste des pièces', () => {
  it('continue au-delà de la limite serveur et trie les dates', async () => {
    const rows = [
      { id: 'a', created_at: '2025-01-01', enterprise_convention_document_completions: null },
      { id: 'b', created_at: '2025-02-01', enterprise_convention_document_completions: { completed_at: '2025-02-02' } },
    ]
    mock.client.from = () => ({ select: () => ({ eq: () => ({ order: () => {
      let cursor = null
      const query = { limit: () => query, gt: (_key, value) => { cursor = value; return query }, then: (resolve, reject) => Promise.resolve({ data: rows.filter((row) => !cursor || row.id > cursor).slice(0, 1), error: null }).then(resolve, reject) }
      return query
    } }) }) })
    const result = await listerConventionsEntreprise('ent')
    expect(result.map((row) => row.id)).toEqual(['b', 'a'])
    expect(result[0].completed_at).toBe('2025-02-02')
  })
  it('ne transforme pas une réponse invalide en liste vide', async () => {
    mock.client.from = () => ({ select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: null, error: null }) }) }) }) })
    await expect(listerConventionsEntreprise('ent')).rejects.toThrow('Impossible de charger')
  })
})

it('enregistre explicitement la date de revue ou son effacement sans supprimer de fichier', async () => {
  const rpc = vi.fn(async () => ({ error: null }))
  mock.client.rpc = rpc
  await definirRevueConvention('doc', '2028-01-31')
  expect(rpc).toHaveBeenCalledWith('encheck_set_convention_review', { p_document_id: 'doc', p_review_on: '2028-01-31' })
  await definirRevueConvention('doc', '')
  expect(rpc).toHaveBeenLastCalledWith('encheck_set_convention_review', { p_document_id: 'doc', p_review_on: null })
  await expect(definirRevueConvention('doc', 'incorrect')).rejects.toThrow('invalide')
})
