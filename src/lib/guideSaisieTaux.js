// src/lib/guideSaisieTaux.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧭 ROUND 197 — LE GUIDE QUI POSE LES MARCHES AVANT DE DEMANDER LE CHIFFRE
// ═══════════════════════════════════════════════════════════════════════════
//
// LE PROBLÈME, ET IL EST HUMAIN AVANT D'ÊTRE JURIDIQUE.
//
//   Un écran qui affiche « Taux de majoration : [____] % » reçoit toujours un
//   chiffre. Personne ne laisse un champ vide. L'employeur qui n'a pas de
//   convention tape ce qu'il a entendu dire — 10 %, « comme en France », ou ce
//   que lui a soufflé un concurrent. Le produit enregistre alors une valeur
//   d'apparence sérieuse, sans aucune source.
//
//   ⚠️ Le défaut n'est pas dans le chiffre : il est dans la QUESTION. « Quel
//      taux ? » suppose qu'il y a un taux à trouver. Or, dans la majorité des
//      cas, la vraie question est « avez-vous une convention ? » — et la
//      réponse change tout ce qui suit.
//
// ⚠️ CE QUE CE MODULE FAIT, ET RIEN DE PLUS.
//
//   Il ne cherche pas la convention à la place de l'employeur, et il ne
//   suggère AUCUNE valeur par défaut. Il pose les marches dans l'ordre, dit ce
//   que le produit fera de la réponse, et refuse de laisser saisir un chiffre
//   tant que la marche n'est pas nommée.
//
// ⚠️ ET LA FORMULATION COMPTE AUTANT QUE LA LOGIQUE.
//
//   On n'écrit pas « la loi ne dit rien » — c'est faux et ça décourage la
//   recherche. On écrit « la loi renvoie à un arrêté ; nous ne l'avons pas lu
//   pour le taux ». C'est la conclusion de
//   `docs/RECHERCHE-COMPARATIVE-HEURES-COMPLEMENTAIRES.md` : le Bénin, la Côte
//   d'Ivoire et le Togo ont la même structure de renvoi. Ce n'est pas un vide,
//   c'est un étage délégué.
// ═══════════════════════════════════════════════════════════════════════════

import { MARCHE } from './echelleDesSources'

/** Les réponses possibles à « avez-vous une convention ? ». */
export const REPONSE_CONVENTION = Object.freeze({
  OUI: 'oui',
  NON: 'non',
  JE_NE_SAIS_PAS: 'je_ne_sais_pas',
})

/**
 * La première question du guide — et pourquoi elle est la première.
 *
 * ⚠️ L'ORDRE N'EST PAS NÉGOCIABLE : convention AVANT taux. Poser le taux
 *    d'abord, c'est déjà avoir renoncé à trouver la convention.
 */
export const PREMIERE_QUESTION = Object.freeze({
  cle: 'convention',
  intitule: 'Une convention collective de branche s’applique-t-elle à votre entreprise ?',
  aide:
    'C’est elle qui fixe le taux des heures complémentaires. Si elle existe, '
    + 'le taux se lit dedans — il ne se choisit pas.',
  reponses: [
    {
      code: REPONSE_CONVENTION.OUI,
      libelle: 'Oui, une convention s’applique',
      suite: 'Saisissez le taux qu’elle fixe, avec son article. Le produit '
        + 'l’enregistrera comme conventionnel, et il sera opposable.',
    },
    {
      code: REPONSE_CONVENTION.NON,
      libelle: 'Non, aucune convention ne s’applique',
      suite: 'Vous fixez alors votre propre règle. Elle sera enregistrée comme '
        + 'décision d’entreprise : datée, motivée, et jamais présentée comme du droit.',
    },
    {
      code: REPONSE_CONVENTION.JE_NE_SAIS_PAS,
      libelle: 'Je ne sais pas',
      suite: 'Ne saisissez pas de taux au hasard : cherchez d’abord votre '
        + 'convention (elle est souvent dans le contrat de travail ou chez votre '
        + 'comptable). Le produit peut enregistrer les heures sans les valoriser '
        + 'en attendant — elles resteront dues et visibles.',
    },
  ],
})

/**
 * Ce que la loi béninoise dit du taux — la formulation exacte, pas un résumé.
 *
 * ⚠️ « LA LOI RENVOIE À UN ARRÊTÉ » ET NON « LA LOI NE DIT RIEN ».
 *    La seconde phrase est fausse : l'arrêté 469/2004 dit beaucoup de choses —
 *    le dixième, le mur des 40 h, le droit de refus. Il ne dit simplement pas
 *    le taux. Et la structure du renvoi est partagée avec la Côte d'Ivoire et
 *    le Togo : ce n'est pas une bizarrerie béninoise.
 */
export const CE_QUE_DIT_LA_LOI = Object.freeze({
  plafond: 'Le dixième de la durée contractuelle (arrêté 469/2004, art. 5).',
  mur: 'Les heures complémentaires ne peuvent pas atteindre 40 h : au-delà, ce sont des heures supplémentaires.',
  taux:
    'La loi renvoie les conditions et limites à un arrêté. L’arrêté lu fixe le '
    + 'plafond, le mur et le droit de refus — mais pas le taux. Le taux relève donc '
    + 'de la convention de branche ou, à défaut, de la décision de l’employeur. '
    + 'Nous n’avons pas lu d’arrêté qui le fixe.',
  ce_qu_on_ne_dit_pas:
    'Nous n’écrivons pas « la loi ne dit rien » : elle dit le plafond, le mur et '
    + 'le droit de refus. Ce serait faux, et cela découragerait la recherche du '
    + 'texte qui, lui, existe peut-être.',
})

/**
 * Le parcours complet, selon la réponse à la première question.
 *
 * @param {object} options
 * @param {string} options.reponseConvention  une des valeurs de REPONSE_CONVENTION
 * @param {boolean} [options.conventionConnue] l'employeur a-t-il retrouvé la convention ?
 * @returns {{marche: string, natureDonnee: string|null, etapes: Array,
 *            peutSaisirUnTaux: boolean, avertissement: string|null}}
 */
export function parcoursDeSaisie({ reponseConvention, conventionConnue = false } = {}) {
  if (reponseConvention === REPONSE_CONVENTION.OUI) {
    return {
      marche: MARCHE.CONVENTION,
      natureDonnee: 'convention',
      /*  ⚠️ LE CHAMP RESTE FERMÉ TANT QUE LA CONVENTION N'EST PAS SOUS LES YEUX.
          C'est le piège le plus courant : « je sais qu'il y a une convention,
          je ne l'ai pas sous la main, je mets 10 % en attendant ». Ce 10 %
          resterait en base comme conventionnel, avec un article inventé — et
          il serait ensuite cité comme la preuve que la convention dit 10 %.
          Dire « ne saisissez pas encore » ET laisser le champ ouvert serait une
          contradiction : l'écran gagnerait toujours contre la phrase. */
      peutSaisirUnTaux: Boolean(conventionConnue),
      avertissement: conventionConnue
        ? null
        : 'Vous avez indiqué qu’une convention s’applique mais vous ne l’avez pas '
          + 'retrouvée. Le champ de saisie reste donc fermé : sans son article, un '
          + 'taux « en attendant » serait enregistré comme conventionnel alors que '
          + 'personne ne l’a lu. Les heures sont comptées sans être valorisées.',
      etapes: [
        { cle: 'retrouver', libelle: 'Retrouver la convention et son article' },
        { cle: 'lire', libelle: 'Lire l’article qui fixe le taux' },
        { cle: 'saisir', libelle: 'Saisir le taux, l’article et la date de lecture' },
      ],
    }
  }

  if (reponseConvention === REPONSE_CONVENTION.NON) {
    return {
      marche: MARCHE.ENTREPRISE,
      natureDonnee: 'entreprise',
      peutSaisirUnTaux: true,
      avertissement: null,
      etapes: [
        {
          cle: 'motiver',
          libelle: 'Expliquer pourquoi ce taux (10 caractères minimum) — '
            + 'une décision sans motif est indistinguable d’une faute de frappe',
        },
        { cle: 'dater', libelle: 'Choisir la date à partir de laquelle il s’applique' },
        {
          cle: 'qualifier',
          libelle: 'Le produit l’enregistre comme décision d’entreprise : '
            + 'elle n’est opposable à personne, et c’est dit sur le bulletin',
        },
      ],
    }
  }

  /*  ⚠️ « JE NE SAIS PAS » N'EST PAS UNE IMPASSE, C'EST UNE ÉTAPE.
      On ne saisit pas, et le produit continue de compter : les heures
      complémentaires restent visibles et dues, avec leur motif. Une absence
      de taux ne doit jamais faire disparaître des heures. */
  return {
    marche: MARCHE.MARCHE,
    natureDonnee: null,
    peutSaisirUnTaux: false,
    avertissement:
      'Tant que la convention n’est pas éclaircie, les heures complémentaires '
      + 'seront COMPTÉES et NON VALORISÉES. Elles restent dues et visibles sur '
      + 'le bulletin : le produit n’invente pas de taux pour combler le vide.',
    etapes: [
      { cle: 'chercher', libelle: 'Chercher la convention (contrat, comptable, branche)' },
      { cle: 'compter', libelle: 'En attendant, les heures sont comptées sans être payées' },
      { cle: 'revenir', libelle: 'Revenir saisir le taux dès que la convention est retrouvée' },
    ],
  }
}

/**
 * Le refus de la valeur par défaut — formulé pour être affiché, pas seulement
 * pensé.
 *
 * ⚠️ CE TEXTE A UN DESTINATAIRE : le jour où quelqu'un proposera « mettons
 *    10 %, c'est le plus courant ». Il doit trouver cette réponse avant de le
 *    faire, pas après.
 */
export const PAS_DE_VALEUR_PAR_DEFAUT = Object.freeze({
  refus: true,
  pourquoi: [
    'Un défaut inventé devient un droit : dans deux ans, personne ne saura d’où il vient.',
    'La France applique 10 % puis 25 %, mais son plafond est le TIERS ; le plafond '
      + 'béninois est le DIXIÈME. Importer le taux sans le plafond produit un hybride.',
    'Aucun des quatre voisins étudiés (Côte d’Ivoire, Togo, Sénégal, Cameroun) ne donne '
      + 'de taux lisible : le marché n’a rien à copier sur ce point.',
  ],
  ce_qu_on_fait: 'On compte, on ne verse pas, on le dit, et on demande le taux fondé.',
})

export default {
  REPONSE_CONVENTION, PREMIERE_QUESTION, CE_QUE_DIT_LA_LOI,
  parcoursDeSaisie, PAS_DE_VALEUR_PAR_DEFAUT,
}
