// src/lib/tauxHeuresComplementaires.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE TAUX DES HEURES COMPLÉMENTAIRES, AVEC SES GARDE-FOUS
// ═══════════════════════════════════════════════════════════════════════════
//
// LA QUESTION, ET CE QUE LA LOI RÉPOND
//   Combien paie-t-on une heure complémentaire d'un temps partiel béninois ?
//
//   Aucun texte NATIONAL lu ne le dit. L'arrêté n° 469 du 31/12/2004 (art. 5)
//   fixe le PLAFOND (le dixième), le MUR (la durée légale) et le droit de
//   refus — pas la majoration. La loi 98-004, art. 147, ne parle que des
//   heures SUPPLÉMENTAIRES (12 %, 35 %, 50 %, 100 %).
//
//   La réponse est donc : **la convention collective de branche**, et à défaut
//   la décision de l'employeur. Pas le produit.
//
// ⚠️ CE MODULE NE FIXE AUCUN TAUX. IL VALIDE CELUI QU'ON LUI DONNE.
//   Il existe pour que le taux soit saisi AVEC les garde-fous de R1, et pour
//   qu'un taux sans preuve soit REFUSÉ plutôt que deviné. Un défaut à 10 %
//   (le droit français, L3123-29) serait un chiffre inventé, appliqué à des
//   bulletins béninois, et introuvable dans un texte.
//
// ⚠️ LES TROIS NATURES DE R1, ICI APPLIQUÉES
//   · `legale`      — impossible pour ce taux : aucun texte national ne le fixe.
//                     Une saisie qui prétendrait le contraire est refusée.
//   · `convention`  — la voie normale : une convention de branche le fixe, et
//                     il faut sa référence, son article et sa date de lecture.
//   · `entreprise`  — à défaut de convention, l'employeur décide. Il doit le
//                     MOTIVER : une décision sans motif est indiscernable
//                     d'une faute de frappe.
// ═══════════════════════════════════════════════════════════════════════════

import { PREUVES_UTILISABLES } from './socleJuridique'

/** Les natures admises pour fonder un taux de majoration conventionnel. */
export const NATURES_TAUX = Object.freeze({
  /** Une convention collective de branche le fixe. La voie normale. */
  CONVENTION: 'convention',
  /** Aucune convention : l'employeur fixe. Doit être motivé. */
  ENTREPRISE: 'entreprise',
})

/** Les motifs de refus, en clair — jamais un code que personne ne relit. */
export const REFUS_TAUX = Object.freeze({
  AUCUN: 'aucun_taux',
  NATURE_INCONNUE: 'nature_inconnue',
  LOI_NE_FIXE_PAS: 'loi_ne_fixe_pas',
  SOURCE_ABSENTE: 'source_absente',
  SOURCE_NON_LUE: 'source_non_lue',
  ARTICLE_ABSENT: 'article_absent',
  MOTIF_ABSENT: 'motif_absent',
  VALEUR_HORS_BORNES: 'valeur_hors_bornes',
  DATE_ABSENTE: 'date_absente',
})

/**
 * Le taux de majoration est-il acceptable, et à quelles conditions ?
 *
 * @param {object} options
 * @param {number|string|null} options.valeur        le pourcentage (ex. 10)
 * @param {string} [options.nature]                  `convention` | `entreprise`
 * @param {object|null} [options.source]
 *        la source enregistrée : `{ reference, preuve, nature, lu_le, url }`
 * @param {string} [options.article]                 l'article de la convention
 * @param {string} [options.motif]                   pourquoi cette valeur
 * @param {string} [options.dateEffet]               « YYYY-MM-DD »
 * @returns {{ok: boolean, refus: string|null, motif: string, valeur: number|null}}
 */
export function validerTauxComplementaires({
  valeur = null,
  nature = null,
  source = null,
  article = null,
  motif = null,
  dateEffet = null,
} = {}) {
  const refus = (code, phrase) => ({ ok: false, refus: code, motif: phrase, valeur: null })

  //  ── ① Une valeur existe-t-elle ? ───────────────────────────────────────
  const brut = valeur === null || valeur === undefined || valeur === '' ? null : Number(valeur)
  if (brut === null || !Number.isFinite(brut)) {
    return refus(
      REFUS_TAUX.AUCUN,
      'Aucun taux n’est fixé : les heures complémentaires sont comptées et non '
      + 'valorisées. C’est l’état actuel du droit national béninois, pas un oubli.',
    )
  }

  //  ── ② La nature ────────────────────────────────────────────────────────
  if (nature === 'legale') {
    //  🔴 LE REFUS LE PLUS IMPORTANT DE CE MODULE.
    //     Si quelqu'un saisit « legale », c'est qu'il croit qu'un texte fixe
    //     ce taux. Aucun texte national lu ne le fait. Accepter cette nature
    //     ferait entrer dans le calcul un chiffre présenté comme du droit.
    return refus(
      REFUS_TAUX.LOI_NE_FIXE_PAS,
      'Aucun texte national béninois lu ne fixe le taux de majoration des heures '
      + 'complémentaires. Ce taux ne peut pas être déclaré « légal » : il relève '
      + 'd’une convention collective, ou d’une décision d’entreprise motivée.',
    )
  }
  if (!nature || !Object.values(NATURES_TAUX).includes(nature)) {
    return refus(
      REFUS_TAUX.NATURE_INCONNUE,
      'La nature du taux doit être « convention » (une convention de branche le '
      + 'fixe) ou « entreprise » (l’employeur le fixe, faute de convention).',
    )
  }

  //  ── ③ Les bornes ───────────────────────────────────────────────────────
  //  ⚠️ Un taux négatif n'a pas de sens ; au-delà de 200 % il ne s'agit plus
  //     d'une majoration mais d'un autre montant, saisi au mauvais endroit.
  //     Ces bornes ne jugent pas le droit : elles attrapent une faute de
  //     frappe. Le droit, lui, est dit par la source et l'article.
  if (brut < 0 || brut > 200) {
    return refus(
      REFUS_TAUX.VALEUR_HORS_BORNES,
      `Un taux de ${brut} % n’est pas une majoration plausible (attendu : entre 0 et 200 %). `
      + 'Vérifiez la valeur : il s’agit peut-être d’un montant saisi au mauvais endroit.',
    )
  }

  //  ── ④ La source ────────────────────────────────────────────────────────
  if (!source || !source.reference) {
    return refus(
      REFUS_TAUX.SOURCE_ABSENTE,
      'Un taux sans source est une opinion. Indiquez la convention collective '
      + '(ou, à défaut, la décision d’entreprise) qui le fixe : référence, date, '
      + 'et le niveau de preuve de sa lecture.',
    )
  }
  if (!PREUVES_UTILISABLES.includes(source.preuve)) {
    return refus(
      REFUS_TAUX.SOURCE_NON_LUE,
      `La source « ${source.reference} » n’a pas été lue (niveau : ${source.preuve || 'inconnu'}). `
      + 'Elle peut être signalée à l’utilisateur, jamais invoquer un taux.',
    )
  }

  //  ── ⑤ L'article ────────────────────────────────────────────────────────
  if (!article || String(article).trim() === '') {
    return refus(
      REFUS_TAUX.ARTICLE_ABSENT,
      'Citez l’article de la convention qui fixe ce taux. Une valeur sans '
      + 'article n’est pas opposable à un contrôle.',
    )
  }

  //  🔴 ROUND 191 — « voir la convention » N'EST PAS UN ARTICLE.
  //
  //  ⚠️ CE DÉFAUT A ÉTÉ VU, PAS IMAGINÉ. La base refusait déjà ces valeurs
  //     (`article_cite ~* '(article|art\.?)[[:space:]]*[0-9]'`) ; le module
  //     JS, lui, se contentait d'un texte non vide. L'écran affichait donc
  //     « Taux de 10 % fixé par … » sur une référence que Postgres aurait
  //     rejetée à l'enregistrement : un accord à l'écran suivi d'un refus
  //     serveur, exactement le genre de promesse qu'on ne tient pas.
  //
  //  ⚠️ LA FORME SEULE N'EST PAS LE FOND, mais elle attrape le cas courant :
  //     une référence qui ne nomme aucun numéro d'article. Le regex est celui
  //     de la contrainte SQL, pour que les deux ne divergent pas.
  if (!/art(icle|\.)?\s*\d/i.test(String(article))) {
    return refus(
      REFUS_TAUX.ARTICLE_ABSENT,
      'L’article doit être cité par son numéro (« art. 66 », « article 12 »). '
      + '« ' + String(article).trim() + ' » n’identifie aucun article : il ne '
      + 'permettra pas de retrouver la règle citée.',
    )
  }

  //  ── ⑥ Le motif, et seulement pour une décision d'entreprise ────────────
  //  ⚠️ UNE CONVENTION N'A PAS BESOIN D'UN MOTIF : elle s'applique parce
  //     qu'elle existe. Une DÉCISION D'ENTREPRISE, si : sans motif, elle est
  //     indiscernable d'une faute de frappe, et rien ne dit pourquoi ce
  //     salarié est payé autrement que son voisin.
  if (nature === NATURES_TAUX.ENTREPRISE) {
    if (!motif || String(motif).trim().length < 10) {
      return refus(
        REFUS_TAUX.MOTIF_ABSENT,
        'Une décision d’entreprise sans motif est indiscernable d’une faute de '
        + 'frappe. Expliquez, en dix caractères au moins, pourquoi ce taux '
        + 's’applique ici.',
      )
    }
  }

  //  ── ⑦ La date d'effet ──────────────────────────────────────────────────
  //  ⚠️ UN TAUX SANS DATE EST UN TAUX QU'ON NE PEUT PAS DATER. Recalculer un
  //     bulletin de mars avec le taux de septembre produirait un montant que
  //     personne ne peut justifier.
  if (!dateEffet || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateEffet).slice(0, 10))) {
    return refus(
      REFUS_TAUX.DATE_ABSENTE,
      'Indiquez la date à partir de laquelle ce taux s’applique : sans elle, '
      + 'aucun recalcul de bulletin passé ne peut être justifié.',
    )
  }

  return {
    ok: true,
    refus: null,
    valeur: brut,
    motif:
      nature === NATURES_TAUX.CONVENTION
        ? `Taux de ${brut} % fixé par « ${source.reference} », ${article}.`
        : `Taux de ${brut} % fixé par l’entreprise : ${String(motif).trim()}`,
  }
}

/**
 * Le taux applicable à une date, parmi un historique de décisions.
 *
 * ⚠️ LA PLUS RÉCENTE DONT LA DATE D'EFFET EST PASSÉE, jamais la dernière
 *    saisie. Un taux daté de septembre ne s'applique pas à un bulletin de
 *    mars, même s'il a été saisi hier — c'est la même règle que le socle.
 *
 * @returns {{valeur: number|null, ligne: object|null, motif: string}}
 */
export function tauxApplicable({ historique = [], date = null } = {}) {
  const jour = date || new Date().toISOString().slice(0, 10)
  const applicables = (historique || [])
    .filter((l) => l && l.valeur !== null && l.valeur !== undefined)
    .filter((l) => String(l.dateEffet || '').slice(0, 10) <= jour)
    .sort((a, b) => String(b.dateEffet).localeCompare(String(a.dateEffet)))

  if (applicables.length === 0) {
    return {
      valeur: null,
      ligne: null,
      motif:
        'Aucun taux n’est fixé à cette date : les heures complémentaires sont '
        + 'comptées et non valorisées.',
    }
  }

  const ligne = applicables[0]
  return {
    valeur: Number(ligne.valeur),
    ligne,
    motif: ligne.motif || `Taux de ${Number(ligne.valeur)} % applicable au ${jour}.`,
  }
}
