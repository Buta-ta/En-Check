import { beforeEach, describe, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ client: null }))
vi.mock('../../lib/db', () => ({ db: () => mock.client }))
import { lireReperesConventionPersistants } from '../referentielConventions'

const version = { id: 'v', texte_id: 't', source_id: 's', libelle: 'Transcription', debut: '2015-01-01', fin: null, fin_statut: 'inconnue', limites: 'Avenants à vérifier', convention_textes: { titre: 'Accord', pays_code: 'BJ', champ: 'À vérifier' }, encheck_socle_sources: { id: 's', pays_code: 'BJ', nature: 'CONVENTION', reference: 'Accord', url: 'https://example.org', preuve: 'NON_LU' } }
const inputs = { versionId: 'v', contexte: 'primes', debut: '2015-01-01', fin: '2015-01-31' }
let row, pages, failure
beforeEach(() => {
  row = structuredClone(version); pages = [[]]; failure = null
  mock.client = { from: (table) => {
    if (table === 'convention_versions') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: failure }) }) }) }
    return { select: () => ({ eq: () => ({ eq: () => ({ order: () => ({ range: async (start) => ({ data: pages[start / 500], error: failure }) }) }) }) }) }
  } }
})
describe('lecture persistante documentaire', () => {
  it('garde la source et les incertitudes sans déduire validation ni paie', async () => {
    pages = [[{ id: 'r', articles: '65', description: 'À examiner', limites: 'Incomplet' }]]
    const result = await lireReperesConventionPersistants(inputs)
    expect(result.source.preuve).toBe('NON_LU')
    expect(result.periode.etat).toBe('a_verifier')
    expect(result.reperes[0].etat).toBe('avis_non_interpretes')
    expect(result.sansEffetPaie).toBe(true)
  })
  it('page tous les repères et ne transforme pas un résultat vide en absence de règle', async () => {
    pages = [Array.from({ length: 500 }, (_, i) => ({ id: String(i) })), [{ id: 'last' }]]
    expect((await lireReperesConventionPersistants(inputs)).reperes).toHaveLength(501)
    pages = [[]]
    expect((await lireReperesConventionPersistants(inputs)).avertissement).toContain('incomplet')
  })
  it('échoue sans fallback si version, source, pays ou droits sont indisponibles', async () => {
    row = null
    await expect(lireReperesConventionPersistants(inputs)).rejects.toThrow('indisponible')
    row = structuredClone(version); row.encheck_socle_sources = null
    await expect(lireReperesConventionPersistants(inputs)).rejects.toThrow('inaccessible')
    row = structuredClone(version); row.encheck_socle_sources.pays_code = 'FR'
    await expect(lireReperesConventionPersistants(inputs)).rejects.toThrow('incohérent')
    row = structuredClone(version); failure = new Error('RLS')
    await expect(lireReperesConventionPersistants(inputs)).rejects.toThrow('accès refusé')
  })
  it('refuse une fin incohérente et conserve le doute si dates invalides', async () => {
    row.fin_statut = 'connue'
    await expect(lireReperesConventionPersistants(inputs)).rejects.toThrow('incohérentes')
    row.fin_statut = 'inconnue'
    expect((await lireReperesConventionPersistants({ ...inputs, debut: 'invalid' })).periode.etat).toBe('a_verifier')
  })
})
