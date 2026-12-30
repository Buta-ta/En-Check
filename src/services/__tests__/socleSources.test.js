import { beforeEach, describe, expect, it, vi } from 'vitest'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: query }) }))

import { sources } from '../socleJuridique'

let result
const chain = {
  select: vi.fn(() => chain),
  eq: vi.fn(() => chain),
  order: vi.fn(() => Promise.resolve(result)),
}

beforeEach(() => {
  vi.clearAllMocks()
  result = {
    data: [
      { id: 'uuid-bj', pays_code: 'BJ', cle: 'code_travail', reference: 'Loi du Bénin' },
      { id: 'uuid-autre-pays', pays_code: 'TG', cle: 'code_travail', reference: 'Loi étrangère' },
      { id: null, pays_code: 'BJ', cle: 'sans_id', reference: 'Ligne mal formée' },
    ],
    error: null,
  }
  chain.select.mockImplementation(() => chain)
  chain.eq.mockImplementation(() => chain)
  chain.order.mockImplementation(() => Promise.resolve(result))
  query.mockImplementation(() => chain)
})

describe('catalogue des sources du socle', () => {
  it('ne renvoie que les sources du pays avec un vrai identifiant', async () => {
    const resultat = await sources({ pays: 'BJ' })
    expect(query).toHaveBeenCalledWith('encheck_socle_sources')
    expect(chain.select).toHaveBeenCalledWith('id, pays_code, cle, nature, reference, preuve, url')
    expect(chain.eq).toHaveBeenCalledWith('pays_code', 'BJ')
    expect(resultat).toEqual([
      { id: 'uuid-bj', pays_code: 'BJ', cle: 'code_travail', reference: 'Loi du Bénin' },
    ])
  })

  it('refuse une clé pays absente plutôt que de charger tout le catalogue', async () => {
    await expect(sources({})).rejects.toThrow('Le pays est obligatoire')
    expect(query).not.toHaveBeenCalled()
  })

  it('fait remonter une erreur de lecture au lieu de rendre une liste vide trompeuse', async () => {
    result = { data: null, error: { message: 'permission denied' } }
    await expect(sources({ pays: 'BJ' })).rejects.toThrow('permission denied')
  })
})
