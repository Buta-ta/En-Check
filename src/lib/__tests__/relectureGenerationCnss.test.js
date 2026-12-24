import { beforeEach, describe, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ rpc: vi.fn(), pages: vi.fn(), entreprise: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: { rpc: (...a) => mock.rpc(...a), from: name => {
  const q = { select: () => q, eq: () => q, gte: () => q, lte: () => q, maybeSingle: () => mock.entreprise() }
  q.table = name
  return q
} } }))
vi.mock('../lecturePagesCnss', () => ({ lirePagesCnss: (...args) => mock.pages(...args) }))
import { relireAvantGenerationCnss } from '../relectureGenerationCnss'
const s = { id: 's', hire_date: '2020-01-01' }, b = { id: 'b', employee_id: 's', period_start: '2026-11-01', period_end: '2026-11-30', is_deleted: false }
const donnees = { salaries: [s], bulletins: [b] }
const base = { entrepriseId: 'e', debut: '2026-11-01', fin: '2026-11-30', numeroEmployeur: '1', donneesInitiales: donnees, validations: [], regroupements: [], salariesSelectionnes: [s], partiel: false }
const reponse = () => ({ data: { lecture: structuredClone(donnees), selection_inaccessible: [], salaries_non_selectionnes: [], bulletins_sans_fiche_visible: [], exhaustivite_etablie: false }, error: null })
beforeEach(() => { vi.clearAllMocks(); mock.rpc.mockResolvedValue(reponse()); mock.pages.mockResolvedValue([]); mock.entreprise.mockResolvedValue({ data: { cnps_employeur: '1', cnss_employer_number: null }, error: null }) })
describe('relecture avant génération CNSS', () => {
  it('relit le périmètre serveur, la fiche et les historiques', async () => {
    await expect(relireAvantGenerationCnss(base)).resolves.toBeUndefined()
    expect(mock.rpc).toHaveBeenCalledWith('encheck_cnss_verifier_perimetre', expect.objectContaining({ p_selection: ['s'] }))
    expect(mock.pages).toHaveBeenCalledTimes(2)
  })
  it('refuse un changement de bulletin, de fiche ou de validation', async () => {
    const r = reponse(); r.data.lecture.bulletins[0].status = 'sent'; mock.rpc.mockResolvedValueOnce(r)
    await expect(relireAvantGenerationCnss(base)).rejects.toThrow(/modifiées/)
    mock.pages.mockResolvedValueOnce([{ id: 'v1' }]); await expect(relireAvantGenerationCnss(base)).rejects.toThrow(/modifiées/)
    mock.entreprise.mockResolvedValueOnce({ data: { cnps_employeur: 'autre' } }); await expect(relireAvantGenerationCnss(base)).rejects.toThrow(/modifiées/)
  })
  it('refuse les exclusions nouvelles, les erreurs et données inaccessibles', async () => {
    const r = reponse(); r.data.salaries_non_selectionnes = ['s2']; mock.rpc.mockResolvedValueOnce(r)
    await expect(relireAvantGenerationCnss(base)).rejects.toThrow(/Périmètre/)
    mock.rpc.mockResolvedValueOnce({ data: null, error: new Error('offline') }); await expect(relireAvantGenerationCnss(base)).rejects.toThrow(/indisponible/)
    mock.pages.mockRejectedValueOnce(new Error('historique inaccessible')); await expect(relireAvantGenerationCnss(base)).rejects.toThrow(/inaccessible/)
  })
})
