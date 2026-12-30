// Modèle de raisonnement isolé, non branché au serveur ni au coffre.
// Il ne sérialise aucune opération réelle et ne constitue pas une autorisation.
export const ETATS = Object.freeze({
  PREPAREE: 'preparee', EN_COURS: 'en_cours', INCERTAINE: 'incertaine',
  VERIFICATION: 'verification', A_EXAMINER: 'a_examiner', ABSENCE: 'absence_constatee',
})

// Toute opération sur un document doit être sérialisée par un mécanisme serveur
// commun avant l'utilisation de ce modèle : le code seul ne fournit pas de verrou.
export function transitionSuppression(etat, evenement) {
  switch (`${etat}:${evenement}`) {
    case 'preparee:envoyer': return ETATS.EN_COURS
    case 'preparee:annuler': return ETATS.A_EXAMINER
    case 'en_cours:reponse_recue': return ETATS.VERIFICATION
    case 'en_cours:reponse_ambigue': return ETATS.INCERTAINE
    // Une réponse tardive corrélée à l'unique appel peut lever son incertitude.
    case 'incertaine:reponse_recue': return ETATS.VERIFICATION
    case 'verification:objet_absent': return ETATS.ABSENCE
    case 'verification:objet_present':
    case 'verification:verification_impossible': return ETATS.A_EXAMINER
    default: throw new Error('Transition interdite : aucune nouvelle suppression automatique.')
  }
}

// "Absence constatée" n'est ni une preuve de l'auteur ni un reçu de suppression.
// Après crash/timeout aucune observation d'absence ou attente seule ne suffit à
// sortir de l'incertitude ; le modèle n'expose volontairement aucun contournement.
