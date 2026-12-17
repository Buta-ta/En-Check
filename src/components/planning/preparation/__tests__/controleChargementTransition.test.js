import { describe, expect, it } from 'vitest'
import { creerControleChargementTransition } from '../controleChargementTransition'

function differee() {
  let resoudre, rejeter
  const promesse = new Promise((resolve, reject) => { resoudre = resolve; rejeter = reject })
  return { promesse, resoudre, rejeter }
}

// Même règle de publication que Planning : les lectures terminées ou en échec
// ne remplacent l'état que si le ticket ET le périmètre sont toujours courants.
describe('contrôle des lectures concurrentes de recette', () => {
  it('écarte une ancienne réponse qui arrive après la nouvelle', async () => {
    const controle = creerControleChargementTransition()
    let cle = 'entreprise A', affichage = null
    const lire = async (requete, ticket) => {
      const valeur = await requete.promesse
      if (controle.estCourant(ticket, cle)) affichage = valeur
    }
    const ancienne = differee(), nouvelle = differee()
    const a = lire(ancienne, controle.commencer(cle))
    cle = 'entreprise B'
    const b = lire(nouvelle, controle.commencer(cle))
    nouvelle.resoudre([]); await b
    ancienne.resoudre(['autre entreprise']); await a
    expect(affichage).toEqual([])
  })
  it('refuse aussi une ancienne erreur et un retour rapide à la même clé', async () => {
    const controle = creerControleChargementTransition()
    let cle = 'A', erreur = null
    const ancienne = differee()
    const ticket = controle.commencer(cle)
    const lecture = ancienne.promesse.catch(e => { if (controle.estCourant(ticket, cle)) erreur = e.message })
    cle = 'B'; controle.commencer(cle)
    cle = 'A'; controle.commencer(cle)
    ancienne.rejeter(new Error('ancienne erreur')); await lecture
    expect(erreur).toBeNull()
    expect(controle.estCourant(ticket, cle)).toBe(false)
  })
  it('invalide un rafraîchissement lors du démarrage d’un chargement complet', () => {
    const controle = creerControleChargementTransition()
    const precedent = controle.commencer('A')
    controle.invalider()
    expect(controle.estCourant(precedent, 'A')).toBe(false)
    expect(controle.estCourant(controle.commencer('A'), 'A')).toBe(true)
  })
})
