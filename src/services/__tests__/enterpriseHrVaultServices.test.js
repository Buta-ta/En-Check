import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ajouterDocumentRh, listerDocumentsEntreprise, listerEmployesEtPaysRh, validerFichierRh } from '../employeeHrDocuments'
import { demandesCorrectionEntreprise } from '../employeeProfileCorrections'

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), upload: vi.fn(), remove: vi.fn(), insert: vi.fn() }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: mocks.from, rpc: mocks.rpc, storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) } }) }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.upload.mockResolvedValue({ error: null })
  mocks.remove.mockResolvedValue({ error: null })
  mocks.insert.mockResolvedValue({ error: null })
  mocks.from.mockReturnValue({ insert: mocks.insert })
})

describe('coffre RH — services et pagination', () => {
  it('lit les corrections globales jusqu’à la dernière page (pas de compteur tronqué)', async () => {
    const range = vi.fn().mockResolvedValueOnce({ data: Array.from({ length: 500 }, (_, i) => ({ request_id: `r${i}` })) }).mockResolvedValueOnce({ data: [{ request_id: 'r500' }] })
    mocks.rpc.mockReturnValue({ range })
    const requests = await demandesCorrectionEntreprise('ent1')
    expect(requests).toHaveLength(501)
    expect(mocks.rpc).toHaveBeenCalledWith('encheck_admin_enterprise_profile_corrections', { p_enterprise_id: 'ent1' })
    expect(range.mock.calls).toEqual([[0, 499], [500, 999]])
  })

  it('ne retourne jamais une liste partielle comme si elle était complète', async () => {
    mocks.rpc.mockReturnValue({ range: vi.fn().mockResolvedValueOnce({ data: Array(500).fill({}) }).mockResolvedValueOnce({ error: { code: '42501' } }) })
    await expect(demandesCorrectionEntreprise('ent1')).rejects.toThrow('autorisation')
  })

  it('liste les documents dans une seule entreprise et parcourt les pages', async () => {
    const builder = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn() }
    builder.select.mockReturnValue(builder)
    builder.eq.mockReturnValue(builder)
    builder.order.mockReturnValue(builder)
    builder.range.mockResolvedValueOnce({ data: Array(500).fill({}) }).mockResolvedValueOnce({ data: [{ id: 'last', employee: { first_name: 'Awa', last_name: 'Test', matricule: 'E-01' } }] })
    mocks.from.mockReturnValue(builder)
    const items = await listerDocumentsEntreprise('ent1')
    expect(items).toHaveLength(501)
    expect(builder.select).toHaveBeenCalledWith('*, employee:employees(first_name, last_name, matricule)')
    expect(items[500]).toMatchObject({ employee_name: 'Awa Test', matricule: 'E-01' })
    expect(builder.eq).toHaveBeenCalledWith('enterprise_id', 'ent1')
    expect(builder.range.mock.calls).toEqual([[0, 499], [500, 999]])
  })

  it('refuse de charger sans contexte entreprise', async () => {
    await expect(demandesCorrectionEntreprise('')).rejects.toThrow('entreprise')
    await expect(listerDocumentsEntreprise('')).rejects.toThrow('entreprise')
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('valide les types et les 10 Mo avant tout dépôt', () => {
    expect(() => validerFichierRh(null)).toThrow('Choisissez')
    expect(() => validerFichierRh({ type: 'application/pdf', size: 10 * 1024 * 1024 + 1 })).toThrow('10 Mo')
    expect(() => validerFichierRh({ type: 'text/html', size: 100 })).toThrow('Format non accepté')
    expect(() => validerFichierRh({ type: 'application/pdf', size: 10 * 1024 * 1024 })).not.toThrow()
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('enregistre le dossier facultatif sans rendre le document public', async () => {
    const row = await ajouterDocumentRh({ file: { name: 'contrat.pdf', type: 'application/pdf', size: 100 }, employeeId: 'e1', enterpriseId: 'ent1', uploadedBy: 'admin1', category: 'contract', folderName: ' Contrats ' })
    expect(row).toMatchObject({ folder_name: 'Contrats', employee_visible: false, enterprise_id: 'ent1', employee_id: 'e1' })
    expect(mocks.insert).toHaveBeenCalledWith(row)
  })

  it('retire le fichier privé si l’enregistrement est refusé', async () => {
    mocks.insert.mockResolvedValue({ error: { code: '42501' } })
    await expect(ajouterDocumentRh({ file: { name: 'contrat.pdf', type: 'application/pdf', size: 100 }, employeeId: 'e1', enterpriseId: 'ent1', uploadedBy: 'admin1', category: 'contract' })).rejects.toThrow('autorisation')
    expect(mocks.remove).toHaveBeenCalledTimes(1)
    expect(mocks.remove.mock.calls[0][0][0]).toMatch(/^hr-documents\/ent1\/e1\//)
  })
})


describe('personnes du modal Documents RH', () => {
  it('charge aussi la photo de profil dans le contexte entreprise de la fiche', async () => {
    const employees = [{ id: 'e1', enterprise_id: 'ent1', photo_url: 'https://example.com/awa.jpg' }]
    const employeeQuery = { select: vi.fn(), eq: vi.fn(), order: vi.fn() }
    employeeQuery.select.mockReturnValue(employeeQuery)
    employeeQuery.eq.mockReturnValue(employeeQuery)
    employeeQuery.order.mockReturnValueOnce(employeeQuery).mockResolvedValueOnce({ data: employees })
    const enterpriseQuery = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: { country_code: 'BJ' } }) }
    enterpriseQuery.select.mockReturnValue(enterpriseQuery)
    enterpriseQuery.eq.mockReturnValue(enterpriseQuery)
    mocks.from.mockImplementation((table) => table === 'employees' ? employeeQuery : enterpriseQuery)
    const data = await listerEmployesEtPaysRh('ent1')
    expect(employeeQuery.select).toHaveBeenCalledWith('id, first_name, last_name, matricule, enterprise_id, is_active, photo_url')
    expect(employeeQuery.eq).toHaveBeenCalledWith('enterprise_id', 'ent1')
    expect(data.employees[0].photo_url).toBe('https://example.com/awa.jpg')
    expect(data.countryCode).toBe('BJ')
  })
})
