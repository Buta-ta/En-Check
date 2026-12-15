import { describe, it, expect } from 'vitest'
import { calculerStatutsDocuments } from '../statutsDocumentsFiche'

const dossiers = [
  { id: 'v', enterprise_id: 'e1', name: 'Visa' },
  { id: 'w', enterprise_id: 'e1', name: 'Permis de travail' },
  { id: 'd', enterprise_id: 'e1', name: 'Permis de conduire' },
  { id: 'sub', enterprise_id: 'e1', name: 'Copies', parent_id: 'v' },
]
const doc = (overrides = {}) => ({ employee_id: 'p1', enterprise_id: 'e1', category: 'identity', file_path: 'private/path', is_archived: false, ...overrides })

describe('statuts du coffre sur la fiche', () => {
  it('classe par dossier explicite, y compris ses sous-dossiers, sans confondre visa et pièce d’identité', () => {
    const result = calculerStatutsDocuments([doc({ folder_id: 'sub' }), doc({ folder_id: 'w' }), doc({ folder_id: 'd' })], dossiers, 'p1', 'e1')
    expect(result).toEqual({ contract: false, identity: false, certificate: false, visa: true, work_permit: true, driving_licence: true })
  })
  it('exclut les documents archivés, sans référence, des autres salariés ou entreprises', () => {
    const result = calculerStatutsDocuments([doc({ folder_id: 'v', is_archived: true }), doc({ folder_id: 'w', employee_id: 'p2' }), doc({ folder_id: 'd', enterprise_id: 'e2' }), doc({ file_path: '' })], dossiers, 'p1', 'e1')
    expect(Object.values(result).some(Boolean)).toBe(false)
  })
  it('signale un classement inconnu au lieu de conclure que les pièces sont absentes', () => {
    const result = calculerStatutsDocuments([doc({ folder_id: 'inconnu' })], dossiers, 'p1', 'e1')
    expect(result.identity).toBeNull()
    expect(result.visa).toBeNull()
  })
  it('utilise les catégories déclarées et ne devine pas le type au nom du fichier', () => {
    const result = calculerStatutsDocuments([doc({ category: 'contract' }), doc({ category: 'certificate' }), doc({ category: 'other', file_name: 'visa.pdf' })], dossiers, 'p1', 'e1')
    expect(result.contract).toBe(true)
    expect(result.certificate).toBe(true)
    expect(result.visa).toBe(false)
  })
})
