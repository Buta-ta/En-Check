// src/lib/valeurQuiSApplique.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — BRANCHER LE SOCLE, SANS LE LAISSER MENTIR
// ═══════════════════════════════════════════════════════════════════════════
//
// LE PROBLÈME, TEL QU'IL EST
//   `encheck_socle_regles` porte des valeurs datées, sourcées, relues. Aucun
//   calcul ne les lit : le code lit la fiche pays (`bj.js`), qui est la
//   RÉFÉRENCE DE RAISONNEMENT (elle porte l'article, la preuve, et ce que le
//   texte ne dit pas).
//
//   Brancher naïvement — « si la base a une règle, on la prend » — aurait deux
//   façons de mentir :
//
//     ① LA BASE PEUT PORTER UNE VALEUR SANS PREUVE UTILISABLE.
//        Une source `NON_LU` ou un texte abrogé ne fondent rien ; R1 a
//        `sourceFondeRegle` exactement pour ça. Une valeur fondée sur rien ne
//        doit pas écraser une fiche pays qui, elle, cite son article.
//
//     ② LA LECTURE PEUT ÉCHOUER, ET LE SILENCE RESSEMBLE À UN ACCORD.
//        Un temps réseau, un droit refusé, et la base répond « rien ». Ce
//        n'est pas « les deux sources concordent » : c'est « je n'ai pas pu
//        comparer ». L'appelant doit pouvoir le dire.
//
// ⚠️ ET LE CODE RESTE LA RÉFÉRENCE. Ce module ne fait pas de la base la
//    source de vérité : il rend la valeur qui s'applique, avec son origine
//    et la raison. Quand la base et la fiche divergent, on ne choisit pas en
//    silence — on rend `desaccord: true` et l'écran le montre. Un écrasement
//    silencieux serait la pire des deux issues : le calcul changerait sans
//    que personne ne le sache.
//
// ⚠️ CE MODULE EST PUR. Il ne fait aucune requête. L'appelant lui passe les
//    deux lectures (fiche et base) ; c'est ce qui le rend testable, et ce qui
//    empêche un calcul de paie de partir en cascade réseau.
// ═══════════════════════════════════════════════════════════════════════════

import { sourceFondeRegle } from './socleJuridique'

/**
 * Le vocabulaire du résultat.
 *
 * ⚠️ `origine` répond à « d'où vient le chiffre », `etat` à « peut-on s'y
 *    fier ». Les deux sont nécessaires : une valeur de la base non fondée a
 *    pour origine « code » (c'est elle qu'on applique) mais son état est
 *    « desaccord », parce que quelqu'un a écrit dans le socle une règle qui
 *    ne s'applique pas.
 */
export const ORIGINES = Object.freeze({
  CODE: 'code',                 // la fiche pays, seule à parler
  SOCLE: 'socle',               // la base, et elle est fondée
  CODE_FAUTE_DE_SOCLE: 'code_faute_de_socle', // base lue, mais muette
  CODE_SOCLE_NON_FONDE: 'code_socle_non_fonde',
})

export const ETATS = Object.freeze({
  /** Les deux sources disent la même chose, et la base est fondée. */
  ACCORD: 'accord',
  /** Seule la fiche parle. Ce n'est pas un accord : c'est une absence. */
  CODE_SEUL: 'code_seul',
  /** La base dit autre chose, et elle est fondée. La base l'emporte. */
  SOCLE_PRIME: 'socle_prime',
  /** La base dit autre chose, mais elle n'est pas fondée. La fiche l'emporte. */
  DESACCORD: 'desaccord',
  /** La lecture de la base a échoué : on n'a pas pu comparer. */
  NON_LU: 'non_lu',
  /** Ni l'une ni l'autre ne dit rien. */
  AUCUNE: 'aucune',
})

/**
 * La valeur qui s'applique à (pays, domaine, clé), et pourquoi.
 *
 * @param {object} options
 * @param {object|null} options.duCode
 *        `{ valeur, unite, article, cle }` — la règle de la fiche pays, ou null.
 * @param {object|null} options.duSocle
 *        la ligne d'`encheck_socle_regles` telle que `socleJuridique.lignes`
 *        la normalise : `{ valeur, unite, articleCite, source, cle, domaine }`.
 * @param {object|null} options.sourceSocle
 *        la source enregistrée (`{ cle, reference, preuve, abroge_par }`), si
 *        l'appelant l'a chargée. Sans elle, la valeur du socle est traitée
 *        comme NON FONDÉE — on ne suppose jamais qu'un lien existe.
 * @param {'ok'|'erreur'} [options.lectureSocle]
 *        `'erreur'` quand la lecture de la base a échoué. Ne pas le dire
 *        reviendrait à présenter une panne comme un accord.
 * @returns {object}
 */
export function valeurQuiSApplique({
  duCode = null,
  duSocle = null,
  sourceSocle = null,
  lectureSocle = 'ok',
} = {}) {
  const valeurCode = valeurNumerique(duCode)
  const valeurSocle = valeurNumerique(duSocle)

  //  ── ① La base n'a pas pu être lue ──────────────────────────────────────
  //  ⚠️ AVANT TOUT LE RESTE. Si la lecture a échoué, tout ce qu'on dirait sur
  //     un « accord » serait faux — même si la fiche seule suffit à calculer.
  if (lectureSocle === 'erreur') {
    return {
      valeur: valeurCode,
      unite: duCode?.unite || null,
      article: duCode?.article || duSocle?.articleCite || null,
      origine: valeurCode === null ? null : ORIGINES.CODE,
      etat: valeurCode === null ? ETATS.AUCUNE : ETATS.NON_LU,
      desaccord: false,
      motif:
        'La lecture du socle a échoué : le produit applique la fiche pays et '
        + 'ne peut pas dire si les deux concordent. Ce n’est pas un accord.',
      phrase: valeurCode === null
        ? 'Ni la fiche pays ni le socle n’ont pu être lus : aucune valeur ne s’applique.'
        : 'La fiche pays donne la valeur appliquée ; la base n’a pas pu être lue.',
    }
  }

  //  ── ② Ni l'une ni l'autre ──────────────────────────────────────────────
  if (valeurCode === null && valeurSocle === null) {
    return {
      valeur: null,
      unite: null,
      article: null,
      origine: null,
      etat: ETATS.AUCUNE,
      desaccord: false,
      motif: 'Aucune des deux sources ne fixe cette valeur.',
      phrase: 'Aucune valeur : ni la fiche pays, ni le socle ne la fixent.',
    }
  }

  //  ── ③ Seule la fiche parle ─────────────────────────────────────────────
  if (valeurSocle === null) {
    return {
      valeur: valeurCode,
      unite: duCode?.unite || null,
      article: duCode?.article || null,
      origine: ORIGINES.CODE,
      //  ⚠️ « CODE_SEUL » N'EST PAS « ACCORD ». Une base muette ne confirme
      //     rien : elle n'a simplement rien à dire.
      etat: ETATS.CODE_SEUL,
      desaccord: false,
      motif: 'Le socle ne porte pas cette clé : la fiche pays est la seule source.',
      phrase:
        'La valeur vient de la fiche pays. Le socle ne la reprend pas — ce '
        + 'n’est pas une confirmation, c’est une absence.',
    }
  }

  //  ── ④ La base parle. Est-elle fondée ? ─────────────────────────────────
  const fondation = sourceFondeRegle(sourceSocle)
  const fondee = fondation.ok === true

  if (!fondee) {
    //  La base a une valeur, mais elle ne peut pas la fonder.
    //  ⚠️ ON NE L'APPLIQUE PAS — et si elle diffère de la fiche, on le dit.
    const different = valeurCode !== null && !memeValeur(valeurCode, valeurSocle)
    return {
      valeur: valeurCode ?? valeurSocle,
      unite: duCode?.unite || duSocle?.unite || null,
      article: duCode?.article || duSocle?.articleCite || null,
      origine: ORIGINES.CODE_SOCLE_NON_FONDE,
      etat: ETATS.DESACCORD,
      desaccord: different,
      motif: fondation.motif
        || 'La valeur du socle n’est pas fondée par une source utilisable.',
      phrase:
        'Le socle porte une valeur qu’aucune source utilisable ne fonde : elle '
        + 'n’est pas appliquée. La fiche pays reste la référence.',
    }
  }

  //  ── ⑤ La base est fondée. Concorde-t-elle ? ────────────────────────────
  if (valeurCode === null) {
    //  La fiche ne dit rien, la base dit quelque chose de fondé : elle parle.
    return {
      valeur: valeurSocle,
      unite: duSocle?.unite || null,
      article: duSocle?.articleCite || null,
      origine: ORIGINES.SOCLE,
      etat: ETATS.SOCLE_PRIME,
      desaccord: false,
      motif: 'La fiche pays est muette ; le socle porte une valeur fondée.',
      phrase: 'La valeur vient du socle : la fiche pays ne la fixe pas.',
    }
  }

  if (memeValeur(valeurCode, valeurSocle)) {
    return {
      valeur: valeurCode,
      unite: duCode?.unite || duSocle?.unite || null,
      article: duCode?.article || duSocle?.articleCite || null,
      origine: ORIGINES.SOCLE,
      etat: ETATS.ACCORD,
      desaccord: false,
      motif: 'La fiche pays et le socle portent la même valeur, fondée.',
      phrase: 'Les deux sources concordent, et la source du socle est lue.',
    }
  }

  //  ── ⑥ Divergence, mais la base est fondée : elle prime ─────────────────
  //  ⚠️ LA NOUVELLE VALEUR L'EMPORTE, ET ON LE DIT FORT. C'est le cas d'usage
  //     de R1 : la loi change, le super-admin enregistre la nouvelle valeur,
  //     et le calcul la prend — sans redéploiement. Mais un changement de
  //     calcul qui ne se voit nulle part est un piège : `desaccord: true`
  //     oblige l'écran à le montrer.
  return {
    valeur: valeurSocle,
    unite: duSocle?.unite || duCode?.unite || null,
    article: duSocle?.articleCite || duCode?.article || null,
    origine: ORIGINES.SOCLE,
    etat: ETATS.SOCLE_PRIME,
    desaccord: true,
    motif:
      `Le socle porte ${valeurSocle} et la fiche pays ${valeurCode} : la `
      + 'valeur du socle s’applique (elle est plus récente et fondée).',
    phrase:
      `La base dit ${valeurSocle}, le code dit ${valeurCode}. C’est la base qui `
      + 's’applique — vérifiez que c’est voulu.',
  }
}

/* ─── Les outils ─────────────────────────────────────────────────────────── */

/**
 * Un nombre, ou `null`.
 *
 * ⚠️ `Number('')` vaut 0, et `Number(null)` vaut 0 : les deux
 *    transformeraient « pas de valeur » en « zéro ». C'est exactement le
 *    défaut qu'on veut éviter — un plancher à 0 % rend toute majoration
 *    conforme.
 */
function valeurNumerique(ligne) {
  if (!ligne) return null
  const brute = ligne.valeur
  if (brute === null || brute === undefined || brute === '') return null
  const n = Number(brute)
  return Number.isFinite(n) ? n : null
}

function memeValeur(a, b) {
  //  Les valeurs du socle sont des `numeric` : 0.15 et 15/100 doivent
  //  concorder. On compare à la sixième décimale, sans epsilon flottant.
  return Math.round(Number(a) * 1e6) === Math.round(Number(b) * 1e6)
}
