// src/lib/echelleDesSources.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ L'ÉCHELLE DES SOURCES — LE PRINCIPE DE CONSTRUCTION, EN CODE
// ═══════════════════════════════════════════════════════════════════════════
//
// DÉCISION FONDATRICE (24 octobre 2026) :
//
//   « Tout ce qu'on construit, on le construit sous ce principe :
//     1. on cherche d'abord la loi du pays ;
//     2. puis les conventions collectives ;
//     3. si on n'a ni l'une ni l'autre, on regarde comment le marché
//        (France, Europe, Afrique) a résolu le problème ;
//     4. on s'inspire de ces solutions ;
//     5. et on ajoute la flexibilité : l'entreprise peut créer sa propre
//        règle quand il n'y a ni loi ni convention. »
//
// ⚠️ LA DISTINCTION QUI FAIT TENIR TOUT LE RESTE, ET QU'IL FAUT COMPRENDRE
//    AVANT D'ÉCRIRE UNE LIGNE DE PLUS.
//
//    Les marches 1 et 2 produisent une RÈGLE DE DROIT : elle s'impose, elle
//    est opposable, on peut la citer à un contrôle.
//
//    Les marches 3, 4 et 5 ne produisent JAMAIS une règle de droit. Elles
//    produisent une VALEUR DE TRAVAIL : un point de départ raisonnable,
//    choisi parce qu'il n'a pas été inventé dans le vide, et qui reste une
//    décision d'entreprise.
//
//    ⚠️ Si le marché devenait une « nature de source » au même rang que la
//       loi, on aurait créé une troisième autorité qui n'existe dans aucun
//       système juridique. Un contrôleur demanderait « de quel texte ? » et
//       il n'y aurait pas de texte — seulement la pratique d'un concurrent.
//       Ce serait exactement la règle fictive qu'on veut éviter, avec en plus
//       l'apparence du sérieux.
//
//    ⚠️ ET C'EST POUR ÇA QUE LA VALEUR INSPIRÉE DU MARCHÉ GARDE LA NATURE
//       `entreprise` DANS LES DONNÉES. Son origine (quel pays, quel produit,
//       quelle pratique) est une TRACE, pas une autorité. Elle se cite dans
//       le motif ; elle ne se cite pas comme un article.
//
// ⚠️ CE QUE CE MODULE NE FAIT PAS.
//    Il ne cherche pas les textes : la recherche est un travail humain, tracé
//    dans `docs/METHODE-BASES-JURIDIQUES-PAYS.md`. Il ne juge pas la qualité
//    d'une source : c'est `socleJuridique.js`. Il dit une seule chose :
//    **à quelle marche on est, et donc ce que la règle a le droit de dire.**
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Les cinq marches, dans l'ordre où on les descend.
 *
 * ⚠️ `LOI` et `CONVENTION` sont les deux seules qui FONDENT une règle de
 *    droit. Les trois autres donnent une valeur utilisable, jamais opposable.
 */
export const MARCHE = Object.freeze({
  /** 1 · Un texte national : loi, décret, arrêté. */
  LOI: 'LOI',
  /** 2 · Une convention collective de branche, dans son champ. */
  CONVENTION: 'CONVENTION',
  /** 3 · Aucun texte : on regarde ce que fait le marché. */
  MARCHE: 'MARCHE',
  /** 4 · On en tire une valeur, explicitement présentée comme une inspiration. */
  INSPIRATION: 'INSPIRATION',
  /** 5 · L'entreprise fixe sa propre règle. Toujours possible, toujours tracée. */
  ENTREPRISE: 'ENTREPRISE',
})

/**
 * Ce que chaque marche autorise à AFFIRMER.
 *
 * ⚠️ C'est le cœur du module : `opposable` décide de ce qu'on a le droit
 *    d'écrire sur un bulletin, et `natureDonnee` décide de ce qui est
 *    enregistré en base. Ces deux champs ne sont pas décoratifs — ils
 *    empêchent la contamination d'une marche sur l'autre.
 */
export const PORTEE_MARCHE = Object.freeze({
  [MARCHE.LOI]: {
    libelle: 'Loi du pays',
    fondementDroit: true,
    opposable: true,
    natureDonnee: 'legal',
    peutCiterUnArticle: true,
    phrase: 'Règle légale : En-Check contrôle et bloque en cas d’écart.',
  },
  [MARCHE.CONVENTION]: {
    libelle: 'Convention collective',
    fondementDroit: true,
    opposable: true,
    natureDonnee: 'convention',
    peutCiterUnArticle: true,
    phrase:
      'Règle conventionnelle : En-Check l’applique et le dit. '
      + 'Elle peut être plus favorable que la loi, jamais moins.',
  },
  [MARCHE.MARCHE]: {
    libelle: 'Pratique du marché',
    //  🔴 LE POINT LE PLUS IMPORTANT DU FICHIER.
    fondementDroit: false,
    opposable: false,
    //  ⚠️ `null` et non `'marche'` : cette nature n'existe pas dans le schéma,
    //     et elle ne doit pas y entrer. Une pratique de concurrent n'est pas
    //     une autorité.
    natureDonnee: null,
    peutCiterUnArticle: false,
    phrase:
      'Aucun texte national ni conventionnel. On regarde comment d’autres '
      + 'pays ou d’autres produits ont tranché — pour ne pas inventer.',
  },
  [MARCHE.INSPIRATION]: {
    libelle: 'Inspiration, reprise comme valeur de travail',
    fondementDroit: false,
    opposable: false,
    /*  ⚠️ ELLE REDEVIENT `entreprise` DANS LES DONNÉES. C'est le seul moyen
        d'être honnête : la valeur retenue est une décision de l'employeur,
        inspirée d'ailleurs, et c'est tout. */
    natureDonnee: 'entreprise',
    peutCiterUnArticle: false,
    phrase:
      'Valeur retenue par inspiration, assumée comme décision d’entreprise : '
      + 'elle n’est opposable à personne et ne se cite pas comme un article.',
  },
  [MARCHE.ENTREPRISE]: {
    libelle: 'Décision d’entreprise',
    fondementDroit: false,
    opposable: false,
    natureDonnee: 'entreprise',
    peutCiterUnArticle: false,
    phrase:
      'Aucun texte ne fixe cette règle. En-Check n’en invente pas : '
      + 'l’entreprise fixe la sienne, et elle est enregistrée avec son auteur et sa date.',
  },
})

/** Les deux seules marches qui fondent une règle de droit. */
export const MARCHES_FONDATRICES = Object.freeze([MARCHE.LOI, MARCHE.CONVENTION])

/**
 * Où en est-on pour un domaine donné — et que faut-il faire ensuite ?
 *
 * @param {object} options
 * @param {boolean} [options.loiLue]         un texte national a été lu, article en main
 * @param {boolean} [options.conventionLue]  une convention applicable a été lue
 * @param {boolean} [options.marcheEtudie]   la pratique du marché a été regardée
 * @returns {{marche: string, portee: object, fondementDroit: boolean,
 *            doitChercherEncore: boolean, phrase: string}}
 */
export function marcheCourante({
  loiLue = false,
  conventionLue = false,
  marcheEtudie = false,
} = {}) {
  /*  ⚠️ L'ORDRE EST CELUI DU PRINCIPE, ET IL NE SE SAUTE PAS.
      On ne regarde le marché QUE si la loi et la convention manquent. Sauter
      cette étape ferait préférer une pratique étrangère à un texte béninois
      déjà lu — l'erreur exacte que ce dépôt a payée une fois (un barème
      ivoirien présenté comme béninois). */
  if (loiLue) {
    return construire(MARCHE.LOI, { doitChercherEncore: false })
  }
  if (conventionLue) {
    return construire(MARCHE.CONVENTION, { doitChercherEncore: false })
  }
  if (marcheEtudie) {
    return construire(MARCHE.INSPIRATION, { doitChercherEncore: false })
  }
  /*  ⚠️ RIEN DE LU, MÊME PAS LE MARCHÉ : on n'est pas encore à la marche 5.
      La marche 5 (l'entreprise décide) est TOUJOURS disponible pour
      débloquer un calcul — mais elle n'est pas la première réponse à
      donner : c'est le dernier recours, après avoir cherché. */
  return construire(MARCHE.MARCHE, { doitChercherEncore: true })
}

function construire(marche, { doitChercherEncore }) {
  const portee = PORTEE_MARCHE[marche]
  return {
    marche,
    portee,
    fondementDroit: portee.fondementDroit,
    opposable: portee.opposable,
    doitChercherEncore,
    phrase: portee.phrase,
  }
}

/**
 * Une valeur inspirée du marché peut-elle être enregistrée, et sous quelle
 * nature ? C'est la fonction que le code de saisie doit appeler.
 *
 * @param {object} options
 * @param {string} options.marche        une des clés de `MARCHE`
 * @param {string} [options.origine]     pays ou produit dont la pratique s'inspire
 * @returns {{acceptable: boolean, natureDonnee: string|null, motifRefus: string|null,
 *            traceAAccompagner: string|null}}
 */
export function naturePourEnregistrement({ marche, origine = null } = {}) {
  const portee = PORTEE_MARCHE[marche]

  if (!portee) {
    return {
      acceptable: false,
      natureDonnee: null,
      motifRefus: 'Marche inconnue : on ne peut pas dire ce que vaut cette règle.',
      traceAAccompagner: null,
    }
  }

  //  ⚠️ UNE PRATIQUE DE MARCHÉ NE S'ENREGISTRE PAS TELLE QUELLE.
  //     Elle n'a pas de nature de source. Ce qui s'enregistre, c'est la
  //     VALEUR qu'on en a tirée, sous nature `entreprise`. Enregistrer
  //     directement « pratique du marché » reviendrait à donner une couleur
  //     de droit à une observation commerciale.
  if (marche === MARCHE.MARCHE) {
    return {
      acceptable: false,
      natureDonnee: null,
      motifRefus:
        'Une pratique de marché n’est pas une source : dites quelle valeur vous '
        + 'en retenez et enregistrez-la comme décision d’entreprise.',
      traceAAccompagner: null,
    }
  }

  //  ⚠️ UNE INSPIRATION SANS ORIGINE NOMMÉE EST UNE VALEUR SORTIE DU VIDE.
  //     Si on ne peut pas dire d'où elle vient, elle n'a aucun avantage sur
  //     un chiffre inventé — et elle prétend le contraire.
  if (marche === MARCHE.INSPIRATION && (!origine || String(origine).trim() === '')) {
    return {
      acceptable: false,
      natureDonnee: null,
      motifRefus:
        'Une valeur inspirée du marché doit nommer son origine (quel pays, quel '
        + 'produit, quelle pratique). Sans elle, autant saisir un chiffre au hasard.',
      traceAAccompagner: null,
    }
  }

  return {
    acceptable: true,
    natureDonnee: portee.natureDonnee,
    motifRefus: null,
    traceAAccompagner:
      marche === MARCHE.INSPIRATION
        ? `Inspiré de : ${String(origine).trim()}. Décision d’entreprise, non opposable.`
        : null,
  }
}

export default {
  MARCHE, PORTEE_MARCHE, MARCHES_FONDATRICES,
  marcheCourante, naturePourEnregistrement,
}
