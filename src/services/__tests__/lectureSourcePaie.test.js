import { describe, expect, it, vi } from 'vitest'
import { lireSourcePaie } from '../lectureSourcePaie'

const ent = 'e1'
const ligne = i => ({ id: String(i), enterprise_id: ent })
function requetes(reponses) {
  const range = vi.fn(async () => reponses.shift())
  return { construireRequete: () => ({ range }), range }
}

describe('lecture paginée des sources de paie visibles', () => {
  it('lit plusieurs pages et termine sur un compte exact, y compris une page pleine', async () => {
    const page = Array.from({ length: 500 }, (_, i) => ligne(i))
    const a = requetes([{ data: page, count: 501 }, { data: [ligne(500)], count: 501 }])
    expect(await lireSourcePaie({ ...a, enterpriseId: ent })).toHaveLength(501)
    expect(a.range.mock.calls).toEqual([[0, 499], [500, 999]])
    const b = requetes([{ data: page, count: 500 }])
    expect(await lireSourcePaie({ ...b, enterpriseId: ent })).toHaveLength(500)
    expect(b.range).toHaveBeenCalledTimes(1)
    const vide = requetes([{ data: [], count: 0 }])
    expect(await lireSourcePaie({ ...vide, enterpriseId: ent })).toEqual([])
  })
  it('refuse erreur, compte manquant, page tronquée, changement de compte, doublon ou entreprise étrangère', async () => {
    const page = Array.from({ length: 500 }, (_, i) => ligne(i))
    for (const reponses of [
      [{ data: null, error: { message: 'refus' }, count: 0 }],
      [{ data: [], count: null }],
      [{ data: [ligne(1)], count: 2 }],
      [{ data: page, count: 501 }, { data: [ligne(500)], count: 502 }],
      [{ data: page, count: 501 }, { data: [ligne(1)], count: 501 }],
      [{ data: [{ ...ligne(1), enterprise_id: 'autre' }], count: 1 }],
      [{ data: [], count: 100001 }],
    ]) await expect(lireSourcePaie({ ...requetes(reponses), enterpriseId: ent })).rejects.toThrow(/Données de paie/)
  })
})
