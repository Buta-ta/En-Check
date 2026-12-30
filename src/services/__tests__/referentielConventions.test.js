import { beforeEach, describe, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ client: null }))
vi.mock('../../lib/db', () => ({ db: () => mock.client }))
import { lireReperesConventionPersistants, listerVersionsConventionPersistantes } from '../referentielConventions'

const version = { id: 'v', texte_id: 't', source_id: 's', libelle: 'Transcription', debut: '2015-01-01', fin: null, fin_statut: 'inconnue', limites: 'Avenants à vérifier', convention_textes: { titre: 'Accord', pays_code: 'BJ', champ: 'À vérifier' }, encheck_socle_sources: { id: 's', pays_code: 'BJ', nature: 'CONVENTION', reference: 'Accord', url: 'https://example.org', preuve: 'NON_LU' } }
const inputs = { versionId: 'v', contexte: 'primes', debut: '2015-01-01', fin: '2015-01-31' }
let row, pages, versions, failure, cap
beforeEach(() => {
  row = structuredClone(version); pages = []; versions = []; failure = null; cap = 500
  mock.client = { from: (table) => ({ select: () => {
    if (table === 'convention_versions') {
      return {
        eq: () => ({ maybeSingle: async () => ({ data: row, error: failure }) }),
        order: () => queryFor(versions),
      }
    }
    return { eq: () => ({ eq: () => ({ order: () => queryFor(pages) }) }) }
  } }) }
})
function queryFor(rows) {
  let cursor = null
  const query = {
    limit: () => query,
    gt: (_column, value) => { cursor = value; return query },
    then: (resolve, reject) => Promise.resolve({ data: rows.filter((r) => !cursor || r.id > cursor).slice(0, cap), error: failure }).then(resolve, reject),
  }
  return query
}
describe('lecture persistante documentaire', () => {
  it('garde la source et les incertitudes sans déduire validation ni paie', async () => {
    pages = [{ id: 'r', articles: '65', description: 'À examiner', limites: 'Incomplet' }]
    const result = await lireReperesConventionPersistants(inputs)
    expect(result.source.preuve).toBe('NON_LU')
    expect(result.periode.etat).toBe('a_verifier')
    expect(result.reperes[0].etat).toBe('avis_non_interpretes')
    expect(result.sansEffetPaie).toBe(true)
  })
  it('page tous les repères et ne transforme pas un résultat vide en absence de règle', async () => {
    pages = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    cap = 1 // Une limite serveur inférieure à celle demandée ne termine pas la lecture.
    expect((await lireReperesConventionPersistants(inputs)).reperes).toHaveLength(3)
    pages = []
    expect((await lireReperesConventionPersistants(inputs)).avertissement).toContain('incomplet')
  })
  it('continue aussi la liste des versions lorsque le serveur limite les pages', async () => {
    cap = 1
    versions = ['a', 'b', 'c'].map((id) => ({ id, libelle: id, convention_textes: { titre: 'Texte', pays_code: 'BJ' } }))
    expect((await listerVersionsConventionPersistantes()).map((item) => item.id)).toEqual(['a', 'b', 'c'])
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
