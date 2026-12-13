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
  CONTRAT_TEMPS_PARTIEL: {
    id: 'contrat.temps-partiel',
    titre: 'Temps partiel et seuil de 40 h',
    domaine: 'contrat',
    resume: 'Un temps partiel n’a pas le seuil de 40 h : ses heures au-delà de SON contrat sont des heures complémentaires.',
    constats: [
      {
        quand: 'temps_partiel',
        resume: 'Les heures au-delà de SON contrat et en deçà de la durée légale sont des heures complémentaires, pas des heures supplémentaires (arrêté n° 469 du 31/12/2004, art. 5).',
        portee:
          'Ce n’est pas la même règle, ni le même plafond : un salarié à 20 h n’a '
          + 'pas 40 h à parcourir avant que ses heures changent de nature.',
      },
      {
        quand: 'contrat_inconnu',
        resume: 'Durée contractuelle inconnue : le seuil de 40 h ne lui est pas appliqué au hasard.',
        portee: 'Le salarié est annoncé « inconnu », pas supposé à temps plein.',
      },
    ],
    detail: [
      'Le seuil de 40 h est celui du temps plein. L’appliquer à un salarié qui a '
      + 'signé pour 20 h revient à ignorer toutes les heures qu’il fait au-delà de '
      + 'son contrat — le travail réel devient invisible, et la paie le paie zéro.',

      'Une journée de 12 h dans une semaine de 36 h ne produit aucune heure '
      + 'supplémentaire : elle n’atteint pas le seuil de la semaine. C’est la paie '
      + 'qui a raison, et c’est elle qui est payée.',

      'Le déclenchement est hebdomadaire, jamais journalier. Le plafond journalier '
      + 'du pays est un MAXIMUM : on peut le baisser, pas le relever, et il ne '
      + 'déclenche aucune majoration.',
    ],
    sources: [
      { texte: 'Les heures complémentaires du temps partiel ne sont pas des heures supplémentaires.', source: 'Arrêté n° 469 du 31/12/2004, art. 5' },
      { texte: 'Le déclenchement des heures supplémentaires est hebdomadaire.', source: 'Article 147' },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────── */
  HEURES_SUPPLEMENTAIRES_PLAFOND: {
    id: 'heures-supplementaires.plafond-journalier',
    titre: 'Le plafond journalier',
    domaine: 'heures-supplementaires',
    resume: 'Le plafond journalier est un maximum : vous pouvez le baisser, jamais le relever. Il ne déclenche aucune majoration.',
    constats: [
      {
        quand: 'pays_declare',
        resume: 'Au-delà de cette durée, la journée est signalée comme dépassement — elle n’est pas majorée davantage.',
      },
      {
        quand: 'pays_muet',
        resume: 'Ce pays ne déclare pas de plafond journalier : le produit n’en invente pas.',
        portee:
          'Aucun dépassement ne sera signalé, et c’est une IGNORANCE, pas une '
          + 'conformité.',
      },
      {
        quand: 'saisie_depasse',
        resume: 'Votre valeur dépasse le plafond légal : c’est le plafond qui sera appliqué, et le dépassement signalé.',
      },
    ],
    detail: [
      'Un plafond journalier et un seuil de déclenchement ne jouent pas le même '
      + 'rôle. Le second dit à partir de quand les heures sont majorées ; le premier '
      + 'dit à partir de quand la journée est anormale. Les confondre ferait croire '
      + 'qu’un réglage à 8 h déclenche une majoration à 8 h — c’est faux.',

      'Le plafond est celui du pays quand il l’a déclaré. Quand il ne l’a pas '
      + 'déclaré, l’écran le dit et ne produit aucun dépassement : un produit qui '
      + 'inventerait 8 h par défaut signalerait des dépassements au nom d’une règle '
      + 'que personne n’a lue.',
    ],
    sources: [
      { texte: 'La durée légale et ses plafonds relèvent du texte national du pays.', source: 'Fiche pays (règle lue et versionnée)' },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────── */
  HEURES_SUPPLEMENTAIRES_DECOMPTE: {
    id: 'heures-supplementaires.decompte-semaine',
    titre: 'Le décompte à la semaine',
    domaine: 'heures-supplementaires',
    resume: 'Le déclenchement est le seuil de la semaine, pas celui de la journée.',
    constats: [
      {
        quand: 'pays_decompte_semaine',
        resume: 'Le déclenchement est le seuil hebdomadaire, puis deux paliers de majoration.',
        portee:
          'Il n’y a pas de seuil journalier de déclenchement à régler : la journée '
          + 'n’est là que pour le plafond.',
      },
      {
        quand: 'provenance',
        resume: 'Chaque règle du barème porte sa provenance : socle versionné, ou fiche pays.',
        portee:
          'Une règle de la fiche pays n’est pas une preuve lue : lui coller une date '
          + 'de lecture serait un mensonge de plus.',
      },
      {
        quand: 'socle_illisible',
        resume: 'Le socle n’a pas répondu : le barème de la fiche n’est pas pour autant vérifié.',
      },
    ],
    detail: [
      'Une journée de 12 h dans une semaine de 36 h ne produit aucune heure '
      + 'supplémentaire. Le réflexe « journée longue = heures sup » est faux dans un '
      + 'décompte hebdomadaire, et il produit des paies contestées.',

      'Le barème vient du socle versionné dès qu’il existe, et la fiche pays ne '
      + 'l’écrase pas : c’est `baremeAvecSocle` qui tranche, et il porte les '
      + 'désaccords. Reprendre la fiche ici écraserait silencieusement cette '
      + 'décision.',

      'Un pays qui ne déclare pas ses taux garde son formulaire complet. On ne '
      + 'retire pas un réglage à quelqu’un au nom d’une règle qu’on n’a pas lue.',
    ],
    sources: [
      { texte: 'Le déclenchement des heures supplémentaires est hebdomadaire.', source: 'Article 147' },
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
        quand: 'taux_non_fonde',
        resume: 'Un taux est enregistré, mais il n’est pas payé.',
        portee:
          'Ce n’est pas le même cas que « rien n’est fixé » : ici il faut relire le '
          + 'texte qui fonde le taux, pas en saisir un.',
      },
      {
        quand: 'decisions',
        resume: 'Le champ reste fermé tant que la convention n’a pas été éclaircie.',
        portee:
          'Les heures ne disparaissent pas : elles restent comptées et dues, '
          + 'simplement non valorisées.',
      },
      {
        quand: 'loi_muette',
        resume: 'La loi renvoie à un arrêté : le produit dit ce qu’il a lu, et ce qu’il n’a pas lu.',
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

      'La première question de l’écran est « une convention collective de branche '
      + 's’applique-t-elle à votre entreprise ? », et non « quel taux ? ». C’est '
      + 'elle qui fixe le taux : s’il y a une convention, le taux se lit dedans, il '
      + 'ne se choisit pas.',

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
  ROLE_HEURES_SUPPLEMENTAIRES: {
    id: 'page.heures-supplementaires',
    titre: 'L’écran des heures supplémentaires',
    domaine: 'pages',
    resume: 'Ce que cet écran règle, ce qu’il constate, et ce qu’il ne décide pas.',
    constats: [
      {
        quand: 'role',
        resume: 'Régler les seuils et les taux, et constater ce que le contrat change au décompte.',
        portee:
          'Il ne paie rien : le franc vit dans la paie. Ce que cet écran montre, '
          + 'c’est ce qui sera payé, et sur quoi.',
      },
      {
        quand: 'limite',
        resume: 'Il ne lit pas vos conventions collectives : c’est vous qui saisissez le taux et sa source.',
        portee: 'Sans taux fondé, les heures sont comptées et dues, jamais valorisées.',
      },
    ],
    detail: [
      'Cet écran porte trois choses différentes, et les confondre est la source '
      + 'des contestations : le RÉGLAGE (seuils, plafonds, taux), le CONSTAT (ce '
      + 'que les pointages produisent sous ces règles) et la DETTE (ce qui est dû '
      + 'et n’est pas encore chiffré).',

      'Le déclenchement est hebdomadaire. Une journée longue ne produit rien à '
      + 'elle seule : c’est la semaine qui décide. Le plafond journalier ne '
      + 'déclenche aucune majoration — il signale une journée anormale.',

      'Un temps partiel n’a pas le seuil de 40 h. Ses heures au-delà de son '
      + 'contrat sont complémentaires, avec leur propre plafond et leur propre '
      + 'droit de refus.',
    ],
    sources: [
      { texte: 'Le déclenchement des heures supplémentaires est hebdomadaire.', source: 'Article 147' },
      { texte: 'Les heures complémentaires du temps partiel ont un régime propre.', source: 'Arrêté n° 469 du 31/12/2004, art. 5' },
    ],
    pages: ['/heures-supplementaires'],
  },

  ROLE_PAIE_FISCALITE: {
    id: 'page.paie-fiscalite',
    titre: 'L’écran Paie & fiscalité',
    domaine: 'pages',
    resume: 'L’écran qui produit les bulletins, à partir des règles réglées ailleurs.',
    constats: [
      {
        quand: 'role',
        resume: 'Calculer et produire les bulletins sur une période, à partir du réglage et des pointages.',
        portee:
          'Il n’invente aucune règle : un taux non saisi ne produit pas un taux par '
          + 'défaut, il produit une dette visible.',
      },
      {
        quand: 'limite',
        resume: 'Ce qui n’est pas chiffré reste dû, et le bulletin ne se dit pas définitif.',
        portee: 'C’est une décision assumée : une paie complète qui cache une dette est pire qu’une paie incomplète qui la montre.',
      },
    ],
    detail: [
      'Cet écran lit les règles réglées dans « Heures supplémentaires » et dans '
      + '« Mon entreprise ». Il ne les modifie pas : une valeur qui se règle à '
      + 'deux endroits finit par diverger, et c’est la paie qui paie l’écart.',

      'Un bulletin porte une mention qui dit s’il est définitif. Tant qu’une '
      + 'dette de chiffrage existe sur la période, il ne l’est pas — et la ligne '
      + 'd’attente est visible sur le bulletin, avec ses heures et sans montant.',
    ],
    sources: [
      { texte: 'Le bulletin doit permettre de vérifier le calcul de la rémunération.', source: 'Code du travail béninois — mention et contenu du bulletin' },
    ],
    pages: ['/paie'],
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
      {
        quand: 'passee',
        resume: 'Changer de fondement ne réécrit aucun bulletin passé.',
        portee:
          'La règle d’entreprise reste enregistrée, avec sa date, pour toutes les '
          + 'paies déjà établies sous elle.',
      },
      {
        quand: 'rien_a_promouvoir',
        resume: 'Il n’y a pas de fondement à retrouver : aucun taux, ou un taux déjà conventionnel.',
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
