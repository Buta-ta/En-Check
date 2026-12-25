/**
 * QUE DOIT DIRE L'ÉCRAN AMO — la décision, séparée de l'affichage
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * La décision « quel message afficher » vivait dans le composant, mêlée aux
 * effets React. Résultat mesuré : le rendu était CORRECT mais intestable —
 * chaque tentative de simuler une panne faisait échouer le test sur le rejet
 * de la promesse, pas sur le comportement de l'écran.
 *
 * Une décision qu'on ne peut pas tester séparément finit par ne plus être
 * testée du tout. Ici, elle est pure : on lui donne un état, elle rend une
 * description. Aucune promesse, aucun effet, aucune horloge.
 *
 * ⚠️ LES CAS NE SE CONFONDENT PAS, ET C'EST TOUT L'ENJEU
 *
 *   erreur        → on ne sait RIEN. Surtout pas « pas de couverture ».
 *   sans session  → on ne sait rien non plus, mais pour une autre raison.
 *   aucune        → l'OBLIGATION n'est pas honorée (décret 2025-672).
 *   inconnu       → la couverture EXISTE, son prix n'est pas saisi.
 *   couvert       → les deux parts sont connues.
 *
 *   Confondre « erreur » et « aucune couverture » ferait dire à l'écran, en
 *   cas de panne réseau, que le salarié n'est pas assuré. C'est la faute la
 *   plus grave que cet écran pourrait commettre.
 */

import { STATUTS_AMO } from '../services/maCouvertureAmo'

/** Les natures d'écran possibles. */
export const NATURES = Object.freeze({
  CHARGEMENT: 'chargement',
  ERREUR: 'erreur',
  SANS_SESSION: 'sans_session',
  AUCUNE: 'aucune_couverture',
  INCONNU: 'montant_inconnu',
  COUVERT: 'couvert',
})

/**
 * @param {object|null} couverture  Réponse normalisée du service, ou null
 * @param {object} options
 * @param {boolean} options.chargement
 * @param {string|null} options.erreur
 * @param {boolean} options.sansSession
 * @returns {{nature:string, ton:'neutre'|'erreur'|'alerte'|'attention'|'ok',
 *            titre:string|null, explication:string|null, montrerTableau:boolean}}
 */
export function decrireEtatAmo(couverture, { chargement = false, erreur = null, sansSession = false } = {}) {
  // ── 1. Le chargement passe avant tout : on ne conclut rien tant qu'on lit.
  if (chargement) {
    return {
      nature: NATURES.CHARGEMENT,
      ton: 'neutre',
      titre: 'Lecture de votre couverture…',
      explication: null,
      montrerTableau: false,
    }
  }

  // ── 2. Une panne n'est JAMAIS une absence. C'est la règle cardinale.
  if (erreur) {
    return {
      nature: NATURES.ERREUR,
      ton: 'erreur',
      titre: "Votre couverture n'a pas pu être lue.",
      explication:
        "Ce n'est pas une absence de couverture : c'est une panne de lecture. "
        + 'Ne tirez aucune conclusion avant de réessayer.',
      detail: erreur,
      montrerTableau: false,
    }
  }

  // ── 3. Pas de session : on ne sait pas QUI on regarde.
  if (sansSession || couverture === null || couverture === undefined) {
    return {
      nature: NATURES.SANS_SESSION,
      ton: 'erreur',
      titre: 'Aucune session employé active.',
      explication: 'Reconnectez-vous pour consulter votre couverture.',
      montrerTableau: false,
    }
  }

  // ── 4. Une couverture sans statut reconnu n'est jamais présentée comme bonne.
  if (!couverture.statutConnu) {
    return {
      nature: NATURES.INCONNU,
      ton: 'attention',
      titre: couverture.libelle || 'État de couverture inconnu',
      explication:
        'Cet état n\'est pas reconnu par l\'application. Signalez-le à votre '
        + 'employeur : la couverture ne peut pas être confirmée.',
      montrerTableau: false,
    }
  }

  if (couverture.couvertureNonEtablie) {
    return {
      nature: NATURES.INCONNU,
      ton: 'attention',
      titre: couverture.libelle,
      explication: couverture.explication || 'Vérifiez votre couverture auprès de votre employeur.',
      montrerTableau: false,
    }
  }

  // ── 5. L'obligation n'est pas honorée.
  if (couverture.obligationNonHonoree) {
    return {
      nature: NATURES.AUCUNE,
      ton: 'alerte',
      titre: couverture.libelle || 'Aucune couverture enregistrée',
      explication: couverture.explication || null,
      montrerTableau: false,
    }
  }

  // ── 6. La couverture existe, son prix est inconnu.
  if (couverture.prixInconnu) {
    return {
      nature: NATURES.INCONNU,
      ton: 'attention',
      titre: couverture.libelle || 'Montant non renseigné',
      explication: couverture.explication || null,
      montrerTableau: true,
    }
  }

  // ── 7. Couvert : les deux parts sont connues.
  return {
    nature: NATURES.COUVERT,
    ton: 'ok',
    titre: couverture.libelle || 'Couvert',
    explication: couverture.explication || null,
    montrerTableau: true,
  }
}

export default decrireEtatAmo
