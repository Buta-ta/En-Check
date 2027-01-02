// Prototype hors fonctions déployables. Le stockage réclame d'abord le rappel;
// chaque canal est marqué envoi AVANT tout appel externe et n'est jamais relancé.
import { contenuRappel } from './politique.js'

export async function traiterRappel(rappel, services) {
  const canaux = ['email', 'push'].filter(canal => rappel[canal] === true)
  const bilan = []
  for (const canal of canaux) {
    if (!await services.commencer(rappel.id, canal)) continue
    let resultat = { etat: 'echec', code: 'verification_indisponible' }
    try {
      // Cette lecture doit vérifier à nouveau compte, rôle, affectation à
      // l'entreprise, retrait de l'accident et choix/préférence du canal.
      const contexte = await services.verifier(rappel, canal)
      if (!contexte || contexte.adminId !== rappel.createur_id || !contexte.userId || contexte.autorise !== true) {
        resultat = { etat: 'annule', code: 'destinataire_ineligible' }
      } else if (canal === 'email' && (typeof contexte.email !== 'string' || contexte.email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contexte.email) || contexte.emailConfirme !== true)) {
        resultat = { etat: 'echec', code: 'adresse_verifiee_indisponible' }
      } else {
        const message = contenuRappel(rappel.demarche)
        try {
          // Les destinataires proviennent uniquement des vérifications serveur.
          const reponse = await services.envoyer({ canal, entrepriseId: rappel.entreprise_id, userId: contexte.userId, email: canal === 'email' ? contexte.email : null, message, rappelId: rappel.id, demarche: rappel.demarche, echeance: rappel.echeance })
          const { httpStatus, acceptes, echecs } = reponse || {}
          if (!Number.isInteger(httpStatus) || !Number.isInteger(acceptes) || !Number.isInteger(echecs) || acceptes < 0 || echecs < 0) {
            resultat = { etat: 'incertain', code: 'reponse_incomplete' }
          } else if (acceptes > 0 && (echecs > 0 || httpStatus < 200 || httpStatus >= 300)) {
            resultat = { etat: 'incertain', code: 'acceptation_partielle' }
          } else if (acceptes > 0) {
            resultat = { etat: 'accepte', code: null }
          } else if (httpStatus >= 500 || httpStatus === 408) {
            resultat = { etat: 'incertain', code: `http_${httpStatus}` }
          } else {
            resultat = { etat: 'echec', code: `http_${httpStatus}` }
          }
        } catch {
          resultat = { etat: 'incertain', code: 'transport_incertain' }
        }
      }
    } catch {
      // L'échec des contrôles refuse l'envoi. Ne pas exposer de données d'erreur.
    }
    // Si l'écriture échoue, l'état reste « envoi » et interdit la relance.
    await services.terminer(rappel.id, canal, resultat.etat, resultat.code)
    bilan.push({ canal, ...resultat })
  }
  return bilan
}
