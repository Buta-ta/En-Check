import { describe, it, expect, vi } from 'vitest'
import { traiterRappel } from './livraison-candidat.js'
const rappel = { id: 'r', createur_id: 'a', entreprise_id: 'e', demarche: 'les_deux', email: true, push: true }
const services = () => ({ commencer: vi.fn().mockResolvedValue(true), verifier: vi.fn().mockResolvedValue({ adminId: 'a', userId: 'u', autorise: true, email: 'a@example.com', emailConfirme: true }), envoyer: vi.fn().mockResolvedValue({ httpStatus: 200, acceptes: 1, echecs: 0 }), terminer: vi.fn().mockResolvedValue(true) })
describe('traitement candidat des rappels', () => {
  it('envoie à un seul créateur identifié sans donnée sensible, une fois par canal', async () => {
    const s = services()
    const resultat = await traiterRappel(rappel, s)
    expect(resultat.map(r => r.etat)).toEqual(['accepte', 'accepte'])
    expect(s.envoyer).toHaveBeenCalledTimes(2)
    expect(s.envoyer.mock.calls.map(c => c[0].userId)).toEqual(['u', 'u'])
    expect(JSON.stringify(s.envoyer.mock.calls)).not.toMatch(/salarié|circonstances|médical/i)
    expect(s.commencer.mock.invocationCallOrder[0]).toBeLessThan(s.envoyer.mock.invocationCallOrder[0])
  })
  it('bloque un autre destinataire, une adresse non vérifiée et une révocation', async () => {
    for (const contexte of [{ adminId: 'b', userId: 'u', autorise: true }, { adminId: 'a', userId: 'u', autorise: false }, { adminId: 'a', userId: 'u', autorise: true, email: 'a@example.com', emailConfirme: false }]) {
      const s = services(); s.verifier.mockResolvedValue(contexte)
      await traiterRappel({ ...rappel, push: false }, s)
      expect(s.envoyer).not.toHaveBeenCalled()
    }
  })
  it('ne repart pas si déjà pris et classe un transport interrompu incertain', async () => {
    const s = services(); s.commencer.mockResolvedValueOnce(false); s.envoyer.mockRejectedValueOnce(new Error('timeout'))
    expect(await traiterRappel(rappel, s)).toEqual([{ canal: 'push', etat: 'incertain', code: 'transport_incertain' }])
    expect(s.envoyer).toHaveBeenCalledTimes(1)
  })
  it('ne présente pas une réponse incomplète comme une livraison sûre', async () => {
    const s = services(); s.envoyer.mockResolvedValue({ httpStatus: 200 })
    expect((await traiterRappel({ ...rappel, push: false }, s))[0]).toMatchObject({ etat: 'incertain', code: 'reponse_incomplete' })
  })
  it('ne transmet rien si la vérification échoue', async () => {
    const s = services(); s.verifier.mockRejectedValue(new Error('erreur'))
    const resultats = await traiterRappel(rappel, s)
    expect(s.envoyer).not.toHaveBeenCalled()
    expect(resultats.every(x => x.etat === 'echec')).toBe(true)
  })
})
