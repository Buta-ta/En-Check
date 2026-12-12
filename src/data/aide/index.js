// src/data/aide/index.js
// ═══════════════════════════════════════════════════════════════════════════
// 📚 LE RÉFÉRENTIEL D'AIDE — UN SEUL ENDROIT OÙ VIT UNE EXPLICATION
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE PROBLÈME QUE CE FICHIER RÉSOUT, ET IL EST DE COMPTAGE.
//
//   Une explication écrite à deux endroits diverge toujours. Elle avait déjà
//   commencé à diverger : la portée de la vérification de contrat vivait dans
//   un paragraphe d'écran, et la même nuance (« ce n'est pas une attestation »)
//   était répétée dans un commentaire de code, un test et un rapport. Quatre
//   copies, aucune autorité.
//
//   Ici, une explication a UNE adresse (`contrat.verification.portee`) et DEUX
//   lectures : la phrase courte que l'écran affiche, et la note complète que la
//   page de documentation déplie. Les deux sortent du même objet — elles ne
//   peuvent pas se contredire.
//
// ⚠️ LA RÈGLE DE DÉCOUPAGE, ET ELLE EST LA SEULE DIFFICILE.
//
//   `resume`  = ce que l'utilisateur doit savoir POUR AGIR, en une phrase.
//               Il reste dans l'écran. Maximum ~160 caractères.
//   `portee`  = ce que le produit NE fait PAS. Ce qui empêche de lire le
//               constat comme une promesse. C'est le paragraphe qui a le plus
//               besoin d'exister, et c'est celui qu'on est tenté de couper.
//   `detail`  = les marches, les seuils, les sources, les cas particuliers.
//               Il ne reste JAMAIS dans l'écran : il va à la documentation.
//
//   ⚠️ `portee` n'est PAS repliable-optionnel : il s'affiche replié dans
//      l'écran, mais il est TOUJOURS là. Une phrase de portée qu'on supprime
//      faute de place est exactement le défaut que ces écrans ont mis
//      plusieurs rounds à corriger.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * @typedef {object} EntreeAide
 * @property {string} id            adresse stable, `domaine.sujet.aspect`
 * @property {string} titre         ce que la documentation affiche en tête
 * @property {string} domaine       regroupement dans la page de documentation
 * @property {Array<{quand: string, resume: string, portee?: string}>} constats
 *   `quand` : la situation (`saisie`, `aucun_point`, `sans_regle`, …)
 * @property {string[]} [detail]    les paragraphes longs — documentation seulement
 * @property {Array<{texte: string, source?: string}>} [sources]
 *   ⚠️ Une source sans référence n'est pas une source : `texte` dit ce qu'elle
 *      établit, `source` dit où on l'a lu. Sans `source`, on ne l'affiche pas
 *      comme une preuve.
 */

/** Le référentiel. Ajouter une entrée = ajouter une explication, pas un écran. */
export const AIDE = Object.freeze({
  /* ─────────────────────────────────────────────────────────────────────── */
  CONTRAT_VERIFICATION: {
    id: 'contrat.verification',
    titre: 'Vérification du contrat',
    domaine: 'contrat',
    resume: 'Le produit confronte ce que vous avez saisi aux textes, et cite l’article quand il parle.',
    constats: [
      {
        quand: 'avec_remarques',
        resume: 'Ce qui manque ou ce qui dépasse, article à l’appui.',
      },
      {
        quand: 'aucun_point',
        resume: 'Aucun point relevé sur les champs saisis.',
        portee:
          'Ce n’est pas une attestation de conformité du contrat : le produit '
          + 'ne lit pas le document signé, il ne vérifie que les données de cette fiche.',
      },
      {
        quand: 'sans_regle',
        resume: 'Aucune règle de contrat n’est connue pour ce pays : le produit ne contrôle rien.',
        portee: 'C’est une ignorance, pas une autorisation.',
      },
      {
        quand: 'toujours',
        resume: 'Le produit ne rédige pas de contrat : il vérifie, il ne génère aucun document.',
      },
    ],
    detail: [
      'La vérification lit les données de la fiche — le type de contrat, son terme, '
      + 'la durée de l’essai, la durée du travail — et les confronte à la règle du '
      + 'pays quand elle a été lue. Elle n’ouvre aucun document, aucun PDF, aucune '
      + 'pièce jointe : ce que le produit ne possède pas, il ne peut pas le vérifier.',

      'Chaque remarque porte deux choses : le nom du champ à corriger (par exemple '
      + '`contract_end_date`) et l’article qui fonde l’exigence, quand il a été lu. '
      + 'Sans le nom du champ, l’employeur devrait deviner lequel, dans une fiche '
      + 'qui en compte vingt ; sans l’article, la remarque serait une opinion.',

      'Un champ que le produit ne stocke pas ne peut pas être vérifié — l’existence '
      + 'd’un écrit signé, par exemple. Il est alors annoncé « non vérifié », jamais '
      + '« vérifié » par défaut. Un contrôle qui n’a pas pu être fait se dit comme tel.',
    ],
    sources: [
      {
        texte: 'Un CDD suppose un terme ; à défaut, il peut être requalifié.',
        source: 'Code du travail béninois, dispositions sur le contrat à durée déterminée',
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────── */
  HEURES_COMPLEMENTAIRES_TAUX: {
    id: 'heures-complementaires.taux',
    titre: 'Le taux des heures complémentaires',
    domaine: 'heures-complementaires',
    resume: 'La loi renvoie à un arrêté pour ce taux ; tant qu’il n’est pas lu, les heures sont comptées et non valorisées.',
    constats: [
      {
        quand: 'taux_saisi',
        resume: 'Un taux est enregistré, avec sa source, son article et sa date d’effet.',
      },
      {
        quand: 'taux_absent',
        resume: 'Les heures complémentaires sont comptées et non valorisées tant que le taux n’est pas saisi.',
        portee:
          'Ce n’est pas un oubli du produit ni une paie complète : c’est une dette '
          + 'de chiffrage, visible sur le bulletin et sur l’écran.',
      },
      {
        quand: 'loi_muette',
        resume: 'Le produit n’écrit pas « la loi ne dit rien » : il dit ce qu’il a lu et ce qu’il n’a pas lu.',
        portee:
          'La loi renvoie à un arrêté. Le même renvoi existe en Côte d’Ivoire (art. 21.2) '
          + 'et au Togo (art. 58) : ce n’est pas un vide, c’est un étage délégué.',
      },
    ],
    detail: [
      'Un écran qui affiche « Taux de majoration : [____] % » reçoit toujours un '
      + 'chiffre. Personne ne laisse un champ vide. L’employeur qui n’a pas de '
      + 'convention tape ce qu’il a entendu dire — 10 %, « comme en France », ou ce '
      + 'que lui a soufflé un concurrent. Le produit enregistre alors une valeur '
      + 'd’apparence sérieuse, sans aucune source.',

      'Le défaut n’est pas dans le chiffre : il est dans la question. « Quel taux ? » '
      + 'suppose qu’il y a un taux à trouver. Or, dans la majorité des cas, la vraie '
      + 'question est « avez-vous une convention ? » — et la réponse change tout ce '
      + 'qui suit. Le guide pose donc cette question avant d’ouvrir le champ.',

      'Aucune valeur par défaut n’est suggérée. Le produit refuse de laisser saisir '
      + 'un chiffre tant que la marche n’est pas nommée : convention, décision '
      + 'd’entreprise, ou absence de règle.',

      'Un chiffre étranger n’est jamais importé. Les 10 % et 25 % français ne sont '
      + 'pas une règle béninoise, et les recopier produirait une paie fausse avec '
      + 'l’apparence du droit.',
    ],
    sources: [
      { texte: 'La loi renvoie à un arrêté pour le taux des heures complémentaires.', source: 'Réglementation béninoise du travail — renvoi non résolu à ce jour' },
      { texte: 'Le même renvoi à un arrêté existe en Côte d’Ivoire.', source: 'Loi ivoirienne, art. 21.2' },
      { texte: 'Le même renvoi existe au Togo.', source: 'Code du travail togolais, art. 58' },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────── */
  HEURES_COMPLEMENTAIRES_SEUIL: {
    id: 'heures-complementaires.seuil',
    titre: 'Temps partiel et seuil de 40 h',
    domaine: 'heures-complementaires',
    resume: 'Un temps partiel n’a pas le seuil de 40 h : ses heures au-delà de SON contrat sont complémentaires, pas supplémentaires.',
    constats: [
      {
        quand: 'temps_partiel',
        resume: 'Les heures au-delà du contrat et en deçà de la durée légale sont des heures complémentaires.',
        portee:
          'Elles ne s’ajoutent pas aux heures supplémentaires : le même compteur ne '
          + 'peut pas être lu à deux endroits.',
      },
      {
        quand: 'dixieme_depasse',
        resume: 'Au-delà du dixième de la durée du contrat, le salarié peut refuser ces heures.',
        portee: 'Ce refus n’est pas une faute.',
      },
      {
        quand: 'contrat_inconnu',
        resume: 'Un salarié dont la durée contractuelle est inconnue n’est pas supposé à temps plein.',
        portee: 'Il est annoncé « inconnu » : le seuil ne lui est pas appliqué au hasard.',
      },
    ],
    detail: [
      'Le seuil de 40 h est celui du temps plein. L’appliquer à un salarié qui a '
      + 'signé pour 20 h revient à lui payer zéro heure complémentaire pour toutes '
      + 'les heures qu’il fait au-delà de son contrat — c’est-à-dire à ignorer le '
      + 'travail réel.',

      'Le plafond du dixième est le dixième de la durée contractuelle : 2 h pour '
      + '20 h par semaine. Au-delà, le salarié peut refuser les heures sans que ce '
      + 'refus constitue une faute.',

      'Une semaine où ces heures atteignent la durée légale est signalée « au mur '
      + 'légal » : c’est le contrat qu’il faut réviser par avenant, pas la paie '
      + 'qu’il faut forcer.',
    ],
    sources: [
      { texte: 'Les heures complémentaires du temps partiel ne sont pas des heures supplémentaires.', source: 'Arrêté n° 469 du 31/12/2004, art. 5' },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────── */
  NOTIFICATIONS_LECTURE: {
    id: 'notifications.lecture',
    titre: 'Déposée n’est pas reçue',
    domaine: 'notifications',
    resume: 'Une notification lue par un seul administrateur a atteint quelqu’un, pas l’entreprise.',
    constats: [
      {
        quand: 'personne',
        resume: 'Personne ne l’a encore lue.',
      },
      {
        quand: 'partiel',
        resume: 'Lue par une partie des administrateurs seulement.',
        portee: 'L’entreprise n’est pas encore prévenue : c’est cette distinction qui décide s’il faut relancer.',
      },
      {
        quand: 'tous',
        resume: 'Lue par les administrateurs actifs de l’entreprise.',
      },
      {
        quand: 'aucun_administrateur',
        resume: 'Aucun administrateur actif dans cette entreprise.',
        portee: 'Zéro destinataire n’est pas un succès : c’est un problème à traiter.',
      },
    ],
    detail: [
      'Le décompte porte sur les administrateurs ACTIFS de l’entreprise. Un '
      + 'administrateur désactivé ne doit pas empêcher une notification d’être '
      + 'considérée comme reçue.',

      'Une notification lue par un seul administrateur a atteint quelqu’un : elle '
      + 'n’a pas atteint l’entreprise. C’est la seule ligne de l’écran qui change '
      + 'une décision — relancer, ou pas.',

      'Le produit ne relance personne automatiquement. Relancer est une décision, '
      + 'pas un automatisme.',
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────── */
  CHANGEMENT_FONDEMENT: {
    id: 'changement-fondement.acte',
    titre: 'Changer le fondement d’une règle de paie',
    domaine: 'paie',
    resume: 'Une règle de paie ne change pas sans que l’entreprise l’ait apprise, et sans que la trace en soit gardée.',
    constats: [
      {
        quand: 'sans_confirmation',
        resume: 'Une règle a changé sans que vous ayez confirmé.',
        portee: 'La notification est critique, et elle reste visible jusqu’à ce qu’un administrateur l’ait lue.',
      },
      {
        quand: 'a_confirmer',
        resume: 'Un changement vous est proposé : confirmez-le ou refusez-le.',
      },
      {
        quand: 'applique',
        resume: 'Le changement que vous avez confirmé est appliqué.',
      },
    ],
    detail: [
      'Un acte de changement de fondement dit trois choses : ce qui change, sur '
      + 'quelle source, et à partir de quand. L’entreprise peut le confirmer, le '
      + 'refuser avec un motif, ou le laisser en attente.',

      'Appliquer un changement sans confirmation reste possible — parfois il faut '
      + 'agir — mais cela produit une notification de gravité critique, et la trace '
      + 'de qui a lu est conservée.',

      'La gravité critique est réservée à ce cas. Une dette de chiffrage est '
      + 'signalée « attention » : elle est à traiter, elle n’est pas une règle '
      + 'imposée sans accord.',
    ],
  },
})

/** Toutes les entrées sous forme de liste, triées par domaine puis par titre. */
export function entreesAide() {
  return Object.values(AIDE).sort(
    (a, b) => a.domaine.localeCompare(b.domaine, 'fr') || a.titre.localeCompare(b.titre, 'fr'),
  )
}

/** Les domaines présents, dans l'ordre alphabétique. */
export function domainesAide() {
  return [...new Set(entreesAide().map((e) => e.domaine))].sort((a, b) => a.localeCompare(b, 'fr'))
}

/**
 * Le constat correspondant à une situation.
 *
 * ⚠️ On ne rend JAMAIS `undefined` : une situation inconnue retombe sur
 *    `toujours` quand il existe, sinon sur le premier constat. Un écran qui
 *    planterait sur un `quand` non prévu serait une panne de plus, pas une
 *    explication en moins.
 */
export function constatAide(entree, quand) {
  if (!entree) return null
  const constats = entree.constats || []
  return (
    constats.find((c) => c.quand === quand)
    || constats.find((c) => c.quand === 'toujours')
    || constats[0]
    || null
  )
}

/** L'adresse d'une entrée dans la documentation. */
export function lienAide(id) {
  return `/documentation?article=${encodeURIComponent(id)}`
}

export default AIDE
