import { describe, expect, it, vi } from 'vitest'
import { envoyerEmailPrive } from './email-prive-candidat.js'
import { traiterRappel } from './livraison-candidat.js'

const params = { email: 'emma@example.test', demarche: 'cnss', echeance: '2027-01-01T08:30:00Z', appUrl: 'https://en-check.vercel.app', apiKey: 'secret-fictif', mailFrom: 'rappel@example.test', mailFromName: 'En-Check' }
const reponse = (status, body = {}) => ({ status, ok: status >= 200 && status < 300, json: async () => body })

describe('transport e-mail privé candidat', () => {
  it('transmet un seul destinataire au fournisseur sans données de dossier', async () => {
    const fetcher = vi.fn().mockResolvedValue(reponse(201, { messageId: 'identifiant-fictif' }))
    expect(await envoyerEmailPrive(params, fetcher)).toEqual({ httpStatus: 201, acceptes: 1, echecs: 0 })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toBe('https://api.brevo.com/v3/smtp/email')
    const contenu = JSON.parse(fetcher.mock.calls[0][1].body)
    expect(contenu.to).toEqual([{ email: params.email }])
    expect(JSON.stringify(contenu)).not.toMatch(/salarié|médical|circonstances|identifiant-fictif/i)
    expect(contenu.htmlContent).toContain('RAPPEL PERSONNEL')
  })
  it('ne contacte pas le fournisseur si les paramètres sont invalides', async () => {
    const fetcher = vi.fn()
    for (const mauvais of [{ email: '' }, { email: 'a@example.test, b@example.test' }, { mailFrom: '' }, { apiKey: '' }, { demarche: 'inconnue' }]) {
      expect(await envoyerEmailPrive({ ...params, ...mauvais }, fetcher)).toEqual({ httpStatus: 400, acceptes: 0, echecs: 1 })
    }
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('ne confirme pas une réponse ambiguë et ne tente aucun fournisseur de secours', async () => {
    for (const response of [reponse(201), reponse(429), reponse(500)]) {
      const fetcher = vi.fn().mockResolvedValue(response)
      const result = await envoyerEmailPrive(params, fetcher)
      expect(result.acceptes).toBeUndefined()
      expect(fetcher).toHaveBeenCalledTimes(1)
    }
    const interrompu = vi.fn().mockRejectedValue(new Error('timeout'))
    await expect(envoyerEmailPrive(params, interrompu)).rejects.toThrow('timeout')
    expect(interrompu).toHaveBeenCalledTimes(1)
  })
  it('classe la réponse ambiguë incertaine dans le traitement, sans nouvelle tentative', async () => {
    const fetcher = vi.fn().mockResolvedValue(reponse(201))
    const terminer = vi.fn()
    const bilan = await traiterRappel({ id: 'r', createur_id: 'a', entreprise_id: 'e', demarche: 'cnss', echeance: params.echeance, email: true, push: false }, {
      commencer: async () => true,
      verifier: async () => ({ adminId: 'a', userId: 'u', autorise: true, email: params.email, emailConfirme: true }),
      envoyer: async () => envoyerEmailPrive(params, fetcher), terminer,
    })
    expect(bilan).toEqual([{ canal: 'email', etat: 'incertain', code: 'reponse_incomplete' }])
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(terminer).toHaveBeenCalledWith('r', 'email', 'incertain', 'reponse_incomplete')
  })
})
