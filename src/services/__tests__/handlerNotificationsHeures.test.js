import { describe, expect, it, vi } from 'vitest'
import { creerHandlerNotificationsHeures } from '../../lib/handlerNotificationsHeures'
const secret = 'a'.repeat(40)
const demande = (secretRecu = secret, method = 'POST', body = '{}') => new Request('https://example.invalid/', { method, headers: { 'x-notifications-secret': secretRecu }, ...(method === 'POST' ? { body } : {}) })

describe('entrée privilégiée du traitement heures', () => {
  it('refuse les méthodes et secrets incorrects sans toucher à la base', async () => {
    const client = { rpc: vi.fn() }; const h = creerHandlerNotificationsHeures({ client, secret })
    expect((await h(demande(secret, 'GET'))).status).toBe(405)
    expect((await h(demande('faux'))).status).toBe(401)
    expect((await creerHandlerNotificationsHeures({ client, secret: 'court' })(demande('court'))).status).toBe(401)
    expect(client.rpc).not.toHaveBeenCalled()
  })
  it('ne fait confiance à aucun contenu HTTP et utilise la file côté serveur', async () => {
    const client = { rpc: vi.fn(async (nom) => ({ data: nom === 'encheck_heures_file_reclamer' ? [] : 0, error: null })) }
    const response = await creerHandlerNotificationsHeures({ client, secret })(demande(secret, 'POST', '{"enterprise_id":"intrus","heures":999}'))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, traites: 0, echecs: 0 })
    expect(client.rpc.mock.calls).toEqual([['encheck_heures_planifier'], ['encheck_heures_file_reclamer', { p_limite: 5 }]])
  })
  it('un échec de base ou une file malformée est une erreur, pas une réussite vide', async () => {
    for (const data of [null, {}, Array(6).fill({})]) {
      const client = { rpc: vi.fn(async (nom) => ({ data: nom === 'encheck_heures_file_reclamer' ? data : 0, error: null })) }
      expect((await creerHandlerNotificationsHeures({ client, secret })(demande())).status).toBe(503)
    }
    const client = { rpc: vi.fn(async () => ({ error: { message: 'privé' } })) }
    const r = await creerHandlerNotificationsHeures({ client, secret })(demande())
    expect(r.status).toBe(503); expect(await r.text()).not.toContain('privé')
  })
  it('ne divulgue pas les données du travail si une source est indisponible', async () => {
    const client = { rpc: vi.fn(async (nom) => ({ data: nom === 'encheck_heures_file_reclamer' ? [{ enterprise_id: 'secret', periode: '2026-03-01', revision: 1, jeton: 'secret' }] : 0, error: null })) }
    const r = await creerHandlerNotificationsHeures({ client, secret })(demande())
    expect(r.status).toBe(503); expect(await r.text()).not.toContain('secret')
    expect(client.rpc).toHaveBeenCalledWith('encheck_heures_file_echouer', expect.any(Object))
  })
})
