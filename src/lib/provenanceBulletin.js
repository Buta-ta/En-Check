// ═══════════════════════════════════════════════════════════════════════════
// 📎 LA LIGNE DE PROVENANCE D'UN BULLETIN
//
// Un bulletin porte deux choses différentes, et les confondre serait grave :
//
//   · L'INSTANTANÉ (`taxation.config`) — les chiffres appliqués. Il prouve les
//     montants. C'est lui qui a permis d'établir que le bulletin d'avril
//     2026 d'EN-NOUS avait été calculé avec une tranche maison à 50 % : impôt
//     retenu 16 806 F pour 27 008 F dus.
//
//   · LA RÉFÉRENCE (`taxation.config_utilisee`) — le NOM de la règle. Elle
//     répond à « quelle version appliquiez-vous en avril ? », ce qu'un JSON
//     de tranches ne permet pas de dire.
//
// ⚠️ ON N'ÉCRIT JAMAIS UNE VERSION QU'ON NE CONNAÎT PAS.
//    `connue:false` s'affiche « provenance non enregistrée », avec le motif.
//    Écrire « version 1.0 » à la place ferait d'un trou de traçabilité une
//    affirmation fausse — et c'est exactement ce qu'un contrôle fiscale
//    vérifierait en premier.
//
// ⚠️ LES BULLETINS ANTÉRIEURS AU 10/12/2026 N'ONT PAS CETTE TRACE.
//    On ne la reconstitue pas après coup : on ne sait pas avec certitude
//    quelle version était active au moment du calcul, et l'inventer serait
//    fabriquer une preuve. L'écran le dit, une fois, sans accuser personne.
// ═══════════════════════════════════════════════════════════════════════════

const dateLisible = (valeur) => {
  if (!valeur) return null
  const d = new Date(`${String(valeur).slice(0, 10)}T00:00:00`)
  return Number.isNaN(d.getTime())
    ? String(valeur)
    : d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
}

/**
 * Décrit la provenance d'un bulletin, en une phrase.
 *
 * Rend TOUJOURS un objet : l'écran n'a jamais à décider s'il y a quelque
 * chose à dire. `etat` : 'connue' | 'inconnue' | 'absente'.
 */
export function provenanceBulletin(reference) {
  if (!reference) {
    return {
      etat: 'absente',
      titre: 'Provenance non enregistrée',
      detail:
        'Bulletin antérieur au 10/12/2026 : la version de règle n’était pas encore '
        + 'consignée. Les montants ne sont pas en cause, ils restent ceux qui ont été '
        + 'calculés et remis.',
    }
  }

  if (reference.connue !== true) {
    return {
      etat: 'inconnue',
      titre: 'Provenance non établie',
      detail: reference.motif
        || 'Aucune version de configuration n’est datée pour cette période.',
    }
  }

  //  ⚠️ « connue:true » sans numéro ne doit PAS s'écrire « Version undefined ».
  //     Un doute sur la version est une indétermination, pas une version : on
  //     le traite comme tel au lieu de laisser un mot de code à l'écran.
  if (!reference.version) {
    return {
      etat: 'inconnue',
      titre: 'Provenance non établie',
      detail: 'La base signale une version sans en donner le numéro : on ne l’affiche pas.',
    }
  }

  const effet = dateLisible(reference.date_effet)
  const morceaux = [`Version ${reference.version}`]
  if (effet) morceaux.push(`en vigueur le ${effet}`)
  if (reference.source) morceaux.push(`source : ${reference.source}`)
  if (reference.regle_id) morceaux.push(`réf. ${String(reference.regle_id).slice(0, 8)}`)

  return {
    etat: 'connue',
    titre: `Règle ${reference.pays || ''}`.trim(),
    detail: morceaux.join(' · '),
  }
}
