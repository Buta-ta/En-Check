import { describe, expect, it } from 'vitest'
import { sauvegarderHoraireExistant } from '../sauvegardeHoraireExistant'

function client({ lecture = { data: null }, ecriture = { data: { id: 'nouveau' } } } = {}) {
  const calls = []
  const query = { select: (...a) => { calls.push(['select', ...a]); return query },
    eq: (...a) => { calls.push(['eq', ...a]); return query },
    maybeSingle: async () => calls.some(c => c[0] === 'update' || c[0] === 'insert') ? ecriture : lecture,
    update: a => { calls.push(['update', a]); return query }, insert: a => { calls.push(['insert', a]); return query } }
  return { calls, from: () => query }
}
const donnees = { employee_id: 'p1', use_custom_hours: true }
describe('sauvegarde de l’ancien éditeur horaire', () => {
  it('insère ou modifie uniquement après une lecture réussie', async () => {
    const nouveau = client()
    expect(await sauvegarderHoraireExistant(nouveau, donnees)).toEqual({ id: 'nouveau' })
    expect(nouveau.calls).toContainEqual(['insert', donnees])
    const existant = client({ lecture: { data: { id: 'e1' } }, ecriture: { data: { id: 'e1' } } })
    expect(await sauvegarderHoraireExistant(existant, donnees)).toEqual({ id: 'e1' })
    expect(existant.calls).toContainEqual(['eq', 'id', 'e1'])
    expect(existant.calls.filter(c => c[0] === 'eq' && c[1] === 'employee_id')).toHaveLength(2)
    expect(existant.calls).toContainEqual(['update', donnees])
  })
  it('arrête avant toute écriture si la recherche échoue', async () => {
    const api = client({ lecture: { data: null, error: new Error('lecture refusée') } })
    await expect(sauvegarderHoraireExistant(api, donnees)).rejects.toThrow('lecture refusée')
    expect(api.calls.some(c => c[0] === 'insert' || c[0] === 'update')).toBe(false)
  })
  it('ne confirme pas une erreur ou une écriture silencieusement refusée', async () => {
    await expect(sauvegarderHoraireExistant(client({ ecriture: { data: null, error: new Error('écriture refusée') } }), donnees)).rejects.toThrow('écriture refusée')
    await expect(sauvegarderHoraireExistant(client({ lecture: { data: { id: 'e1' } }, ecriture: { data: null } }), donnees)).rejects.toThrow('Aucun horaire enregistré')
  })
})
