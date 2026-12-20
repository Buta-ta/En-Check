import { describe, expect, it, vi } from 'vitest'
import { retirerExceptionHoraireDatee } from '../retraitExceptionHoraireDatee'

const cible = {
  enterpriseId: 'ENT-1',
  employeeId: 'EMP-1',
  date: '2026-10-15',
  revisionAttendue: 4,
}
const reponse = (overrides = {}) => ({
  enregistre: true,
  intention: 'retrait',
  etat: 'retire',
  jours: [{ date: cible.date, revision: 5 }],
  ...overrides,
})
const clientAvec = ({ data = reponse(), error = null } = {}) => ({
  rpc: vi.fn(async () => ({ data, error })),
})

describe('retirerExceptionHoraireDatee', () => {
  it('appelle le retrait serveur pour une seule date avec sa révision lue', async () => {
    const client = clientAvec()

    const retour = await retirerExceptionHoraireDatee(client, cible)

    expect(retour).toEqual({ ok: true, date: cible.date, revision: 5 })
    expect(client.rpc).toHaveBeenCalledOnce()
    expect(client.rpc).toHaveBeenCalledWith('encheck_planning_exception_retirer_v1', {
      p_enterprise: cible.enterpriseId,
      p_employee: cible.employeeId,
      p_jour: cible.date,
      p_revision: 4,
    })
  })

  it.each([
    ['écriture absente', null],
    ['état non retiré', reponse({ etat: 'repos' })],
    ['intention absente', reponse({ intention: null })],
    ['révision inchangée', reponse({ jours: [{ date: cible.date, revision: 4 }] })],
    ['mauvaise révision', reponse({ jours: [{ date: cible.date, revision: 6 }] })],
    ['mauvaise date', reponse({ jours: [{ date: '2026-10-16', revision: 5 }] })],
    ['réponse multi-date', reponse({ jours: [{ date: cible.date, revision: 5 }, { date: '2026-10-16', revision: 1 }] })],
  ])('ne confirme pas le succès si le serveur renvoie %s', async (_nom, data) => {
    const client = clientAvec({ data })

    await expect(retirerExceptionHoraireDatee(client, cible)).resolves.toEqual({ ok: false, statut: 'non_confirme' })
  })

  it.each([
    [{ ...cible, date: '2026-02-30' }],
    [{ ...cible, date: '15/10/2026' }],
    [{ ...cible, revisionAttendue: -1 }],
    [{ ...cible, revisionAttendue: 1.5 }],
    [{ ...cible, employeeId: '' }],
  ])('valide la cible avant d’appeler le serveur (%o)', async entree => {
    const client = clientAvec()

    await expect(retirerExceptionHoraireDatee(client, entree)).rejects.toThrow('Cible de retrait daté invalide.')
    expect(client.rpc).not.toHaveBeenCalled()
  })

  it('propage les refus serveur sans les transformer en réussite', async () => {
    const erreur = { code: '55000', message: 'Case protégée pour test' }
    const client = clientAvec({ data: null, error: erreur })

    await expect(retirerExceptionHoraireDatee(client, cible)).rejects.toBe(erreur)
    expect(client.rpc).toHaveBeenCalledOnce()
  })
})
