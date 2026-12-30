import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ rows: [], error: null }))
vi.mock('../../lib/db', () => ({
  db: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ data: mocks.rows, error: mocks.error, order: async () => ({ data: mocks.rows, error: mocks.error }) }),
      }),
    }),
  }),
}))

import { resoudreSourceUuid } from '../socleJuridique'

const uuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

beforeEach(() => { mocks.rows = []; mocks.error = null })

describe('résolution stricte pays/sourceKey vers UUID catalogue', () => {
  it('renvoie un UUID réel unique', async () => {
    mocks.rows = [{ id: uuid, pays_code: 'BJ', cle: 'code_travail' }]
    expect(await resoudreSourceUuid({ pays: 'BJ', sourceKey: 'code_travail' })).toMatchObject({ ok: true, sourceId: uuid })
  })
  it('refuse une entrée incomplète, une source absente ou ambiguë', async () => {
    expect((await resoudreSourceUuid({ pays: null, sourceKey: 'code_travail' })).code).toBe('entree_incomplete')
    expect((await resoudreSourceUuid({ pays: 'BJ', sourceKey: 'code_travail' })).code).toBe('source_absente')
    mocks.rows = [
      { id: uuid, pays_code: 'BJ', cle: 'code_travail' },
      { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', pays_code: 'BJ', cle: 'code_travail' },
    ]
    expect((await resoudreSourceUuid({ pays: 'BJ', sourceKey: 'code_travail' })).code).toBe('source_ambigue')
  })
  it('ne résout pas une clé d’un autre pays ni un identifiant qui n’est pas UUID', async () => {
    mocks.rows = [{ id: uuid, pays_code: 'TG', cle: 'code_travail' }]
    expect((await resoudreSourceUuid({ pays: 'BJ', sourceKey: 'code_travail' })).code).toBe('source_absente')
    mocks.rows = [{ id: 'code_travail', pays_code: 'BJ', cle: 'code_travail' }]
    expect((await resoudreSourceUuid({ pays: 'BJ', sourceKey: 'code_travail' })).code).toBe('uuid_invalide')
  })
  it('autorise une source supranationale à clé unique, sans la confondre avec un texte national', async () => {
    mocks.rows = [{ id: uuid, pays_code: null, cle: 'convention_oapi', nature: 'SUPRANATIONAL' }]
    expect(await resoudreSourceUuid({ pays: 'BJ', sourceKey: 'convention_oapi' })).toMatchObject({ ok: true, sourceId: uuid })
  })
  it('rend la panne catalogue explicite', async () => {
    mocks.error = { message: 'offline' }
    expect((await resoudreSourceUuid({ pays: 'BJ', sourceKey: 'code_travail' })).code).toBe('catalogue_indisponible')
  })
})
