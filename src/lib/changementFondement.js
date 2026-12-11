// src/lib/changementFondement.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 196 — QUAND LA LOI ARRIVE APRÈS L'ENTREPRISE
// ═══════════════════════════════════════════════════════════════════════════
//
// LA SITUATION, ET POURQUOI ELLE ARRIVE TOUS LES JOURS.
//   Une entreprise fixe sa règle faute de loi ni de convention (marche 5).
//   Un an plus tard, on retrouve le texte — une convention de branche signée
//   entre-temps, un arrêté publié, un article qu'on avait mal cherché.
//   Que devient la règle de l'entreprise ?
//
// ⚠️ LA RÉPONSE FACILE SERAIT DE LA « PROMOUVOIR » : changer sa nature en
//    base, et la voilà devenue du droit. C'est ce qui se fait dans beaucoup
//    d'outils, et c'est FAUX POUR TOUJOURS : la paie de mars 2026 aurait été
//    calculée selon une règle présentée comme conventionnelle alors qu'en mars
//    2026 aucune convention n'existait. On réécrirait le passé, et l'écart ne
//    se verrait plus nulle part.
//
// ⚠️ LA RÉPONSE JUSTE EST UN ACTE, PAS UNE MISE À JOUR.
//   L'acte ne touche AUCUNE ligne existante. Il enregistre qu'à une date
//   donnée, le fondement change ; il produit une NOUVELLE version, datée et
//   chaînée ; et il laisse l'ancienne intacte, avec sa nature d'origine.
//   On peut donc toujours répondre à « pourquoi ce salarié a-t-il été payé
//   ainsi en mars ? ».
//
// ───────────────────────────────────────────────────────────────────────────
// LES TROIS DÉCISIONS DU 24 OCTOBRE 2026, APPLIQUÉES ICI
// ───────────────────────────────────────────────────────────────────────────
//
//   ① QUI DEMANDE. L'administration de l'entreprise fait la demande au
//      superadministrateur. Le superadministrateur peut aussi la susciter.
//
//   ② QUAND ÇA S'APPLIQUE. Le superadministrateur choisit la date d'effet,
//      MAIS LA NOUVELLE RÈGLE NE VAUT JAMAIS POUR LE PASSÉ. Une date
//      antérieure au jour de la décision est refusée — pas corrigée, refusée.
//
//   ③ QUI ACCEPTE. Une hausse comme une baisse passent par une demande de
//      confirmation à l'entreprise ; une fois confirmée, le superadministrateur
//      applique. Le superadministrateur garde la possibilité d'appliquer SANS
//      confirmation — mais alors il doit dire pourquoi, et l'entreprise est
//      informée quand même.
//
// ⚠️ CE QUE LE MODULE NE FAIT PAS : aucune écriture. Il dit si un acte est
//    recevable et pourquoi il ne l'est pas. L'écriture est en base, avec les
//    mêmes règles — et les tests prouvent que les deux disent la même chose.
// ═══════════════════════════════════════════════════════════════════════════

/** Les étapes d'un acte, dans l'ordre où il les traverse. */
export const ETAPE = Object.freeze({
  DEMANDEE: 'demandee',
  A_CONFIRMER: 'a_confirmer',
  CONFIRMEE: 'confirmee',
  REFUSEE: 'refusee',
  APPLIQUEE: 'appliquee',
})

/** Le sens d'un changement : c'est lui qui commande la confirmation. */
export const SENS = Object.freeze({
  HAUSSE: 'hausse',
  BAISSE: 'baisse',
  IDENTIQUE: 'identique',
})

/** Pourquoi un acte est refusé. Chaque motif a SA phrase, pas une générique. */
export const REFUS = Object.freeze({
  PAS_UNE_REGLE_DENTREPRISE: 'pas_une_regle_dentreprise',
  FONDEMENT_INCOMPLET: 'fondement_incomplet',
  DATE_PASSEE: 'date_passee',
  DATE_ABSENTE: 'date_absente',
  ETAPE_INVALIDE: 'etape_invalide',
  MOTIF_ABSENT: 'motif_absent',
  TAUX_IDENTIQUE: 'taux_identique',
  DEJA_APPLIQUEE: 'deja_appliquee',
})

const texte = (v) => (v === null || v === undefined ? '' : String(v).trim())
const nombre = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Le sens du changement, à partir des deux taux.
 *
 * ⚠️ Un écart nul n'est PAS une promotion. Promouvoir une règle sans changer
 *    sa valeur est possible en droit — on change le fondement, pas le montant —
 *    mais alors il n'y a rien à « confirmer » au sens d'un impact financier, et
 *    le dire évite d'inquiéter pour rien.
 */
export function sensDuChangement({ ancienTaux, nouveauTaux } = {}) {
  const avant = nombre(ancienTaux)
  const apres = nombre(nouveauTaux)
  if (avant === null || apres === null) return null
  if (apres > avant) return SENS.HAUSSE
  if (apres < avant) return SENS.BAISSE
  return SENS.IDENTIQUE
}

/**
 * L'acte peut-il être envoyé pour confirmation ?
 *
 * @param {object} options
 * @param {string} options.natureActuelle      nature de la règle en vigueur
 * @param {number} options.ancienTaux
 * @param {number} options.nouveauTaux
 * @param {string} options.dateEffet           « YYYY-MM-DD », choisie par le superadmin
 * @param {string} options.aujourdhui          « YYYY-MM-DD »
 * @param {object} options.fondement           { nature, reference, preuve, article }
 * @returns {{ok: boolean, refus: string|null, motif: string, sens: string|null}}
 */
export function verifierEnvoi({
  natureActuelle = null,
  ancienTaux = null,
  nouveauTaux = null,
  dateEffet = null,
  aujourdhui = null,
  fondement = null,
} = {}) {
  const refus = (code, phrase) => ({ ok: false, refus: code, motif: phrase, sens: null })

  //  ① On ne « promeut » que ce qui est une règle d'entreprise.
  //  ⚠️ Une convention ne se promeut pas en convention : elle l'est déjà. Et
  //     une règle légale ne se promeut pas du tout — on n'est pas en train de
  //     réécrire la loi, mais de reconnaître qu'elle existe.
  if (natureActuelle !== 'entreprise') {
    return refus(
      REFUS.PAS_UNE_REGLE_DENTREPRISE,
      'Seule une règle fixée par l’entreprise, faute de texte, peut changer de '
      + 'fondement. Celle-ci n’en est pas une : son fondement est déjà établi.',
    )
  }

  //  ② Le fondement doit être COMPLET. C'est la base qui l'exigera de toute
  //     façon (nature convention = article + source lue + référence) ; le dire
  //     ici évite un refus serveur après un accord à l'écran.
  const f = fondement || {}
  if (texte(f.nature) !== 'CONVENTION') {
    return refus(
      REFUS.FONDEMENT_INCOMPLET,
      'Le fondement retrouvé doit être une convention collective. Un texte légal '
      + 'ne se saisit pas ici : il se constate dans la fiche pays.',
    )
  }
  if (!/art(icle|\.)?\s*\d/i.test(texte(f.article))) {
    return refus(
      REFUS.FONDEMENT_INCOMPLET,
      'Citez l’article de la convention retrouvée (« art. 12 »). Une promotion sans '
      + 'article n’est pas opposable : c’est la même exigence que pour toute convention.',
    )
  }
  if (!texte(f.reference)) {
    return refus(
      REFUS.FONDEMENT_INCOMPLET,
      'Nommez la convention retrouvée : sa référence, sa date, et le niveau de preuve '
      + 'de sa lecture. Une promotion sans source serait une décision d’entreprise '
      + 'déguisée en convention.',
    )
  }
  if (!['LU', 'LU_PARTIELLEMENT'].includes(texte(f.preuve))) {
    return refus(
      REFUS.FONDEMENT_INCOMPLET,
      `La convention « ${texte(f.reference)} » n’a pas été lue (niveau : ${texte(f.preuve) || 'inconnu'}). `
      + 'Une source non lue ne fonde rien — y compris une promotion.',
    )
  }

  //  ③ La date. Choisie par le superadministrateur, jamais dans le passé.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(dateEffet).slice(0, 10))) {
    return refus(
      REFUS.DATE_ABSENTE,
      'Choisissez la date à partir de laquelle la règle retrouvée s’applique.',
    )
  }
  if (aujourdhui && texte(dateEffet).slice(0, 10) < texte(aujourdhui).slice(0, 10)) {
    //  ⚠️ LE REFUS LE PLUS IMPORTANT DU MODULE, ET LE CŒUR DE LA DÉCISION.
    //     On ne régularise pas le passé : les bulletins déjà établis le restent
    //     sous leur fondement d'origine.
    return refus(
      REFUS.DATE_PASSEE,
      `La nouvelle règle ne vaut pas pour le passé : la date choisie (${texte(dateEffet).slice(0, 10)}) `
      + `est antérieure à aujourd’hui (${texte(aujourdhui)}). Les bulletins déjà établis `
      + 'gardent leur fondement d’origine.',
    )
  }

  const sens = sensDuChangement({ ancienTaux, nouveauTaux })
  if (sens === null) {
    return refus(REFUS.FONDEMENT_INCOMPLET, 'Le taux actuel ou le nouveau taux est illisible.')
  }

  return { ok: true, refus: null, motif: motifDeLActe({ ancienTaux, nouveauTaux, sens, fondement: f, dateEffet }), sens }
}

/**
 * Le texte que portera l'acte — et qu'on montrera à l'entreprise.
 *
 * ⚠️ On y met le CHIFFRE et le SENS, pas seulement « le fondement change ».
 *    Une entreprise qui confirme doit savoir de combien sa paie bouge ; un
 *    consentement donné sur une abstraction n'en est pas un.
 */
export function motifDeLActe({ ancienTaux, nouveauTaux, sens, fondement, dateEffet } = {}) {
  const f = fondement || {}
  const direction = sens === SENS.HAUSSE ? 'hausse' : sens === SENS.BAISSE ? 'baisse' : 'sans changement de montant'
  return `Fondement retrouvé : « ${texte(f.reference)} », ${texte(f.article)}. `
    + `Taux de ${nombre(ancienTaux)} % → ${nombre(nouveauTaux)} % (${direction}), `
    + `à partir du ${texte(dateEffet).slice(0, 10)}. `
    + 'Les bulletins antérieurs gardent le fondement d’entreprise.'
}

/**
 * L'acte peut-il être appliqué — avec ou sans confirmation ?
 *
 * @param {object} options
 * @param {string} options.etape
 * @param {boolean} options.confirmeParLEntreprise
 * @param {boolean} options.sansConfirmation     voie exceptionnelle du superadmin
 * @param {string} options.motifSansConfirmation ce qu'il doit dire s'il l'emprunte
 * @param {string} options.dateEffet
 * @param {string} options.aujourdhui
 * @param {string} options.sens
 */
export function verifierApplication({
  etape = null,
  confirmeParLEntreprise = false,
  sansConfirmation = false,
  motifSansConfirmation = null,
  dateEffet = null,
  aujourdhui = null,
  sens = null,
} = {}) {
  const refus = (code, phrase) => ({ ok: false, refus: code, motif: phrase, avertissement: null })

  if (etape === ETAPE.APPLIQUEE) {
    return refus(REFUS.DEJA_APPLIQUEE, 'Cet acte est déjà appliqué : il ne s’applique pas deux fois.')
  }
  if (etape === ETAPE.REFUSEE) {
    return refus(
      REFUS.ETAPE_INVALIDE,
      'L’entreprise a refusé cet acte. Il faut une nouvelle demande, pas une application forcée.',
    )
  }

  //  ⚠️ LA DATE EST REVÉRIFIÉE ICI, PAS SEULEMENT À L'ENVOI.
  //     Entre la demande de confirmation et l'application, des jours ont passé :
  //     une date qui était future peut être devenue passée. L'acte n'est pas
  //     appliqué « de travers », il est refusé et on redemande une date.
  if (aujourdhui && texte(dateEffet).slice(0, 10) < texte(aujourdhui).slice(0, 10)) {
    return refus(
      REFUS.DATE_PASSEE,
      `La date d’effet (${texte(dateEffet).slice(0, 10)}) est désormais passée. `
      + 'Renvoyez l’acte avec une date à partir d’aujourd’hui : on ne régularise pas le passé.',
    )
  }

  /*  ⚠️ LA VOIE EXCEPTIONNELLE EST OUVERTE, MAIS ELLE SE PAIE D'UN MOTIF.
      Le superadministrateur peut passer outre le refus de l'entreprise — il y
      a des cas où une règle légale ne se négocie pas. Mais il doit dire
      POURQUOI, et l'entreprise est informée quand même : une règle changée en
      silence serait indistinguable d'une erreur. */
  if (sansConfirmation) {
    if (texte(motifSansConfirmation).length < 20) {
      return refus(
        REFUS.MOTIF_ABSENT,
        'Appliquer sans confirmation exige un motif d’au moins 20 caractères. '
        + 'Une règle changée sans accord et sans raison est indistinguable d’une erreur.',
      )
    }
    return {
      ok: true,
      refus: null,
      motif: `Appliqué sans confirmation de l’entreprise : ${texte(motifSansConfirmation)}.`,
      /*  ⚠️ L'AVERTISSEMENT N'EST PAS DÉCORATIF : c'est ce qui sera affiché à
          l'entreprise, et il doit dire qu'elle n'a pas consenti. Une baisse
          imposée sans accord, même fondée en droit, se dit. */
      avertissement:
        'Cette règle a été changée sans votre confirmation. '
        + `Motif du superadministrateur : ${texte(motifSansConfirmation)}.`,
    }
  }

  if (etape !== ETAPE.CONFIRMEE || !confirmeParLEntreprise) {
    return refus(
      REFUS.ETAPE_INVALIDE,
      'L’entreprise n’a pas encore confirmé. Envoyez la demande de confirmation, '
      + 'ou appliquez par la voie exceptionnelle en la motivant.',
    )
  }

  return {
    ok: true,
    refus: null,
    motif: 'Appliqué après confirmation de l’entreprise.',
    avertissement: null,
  }
}

export default {
  ETAPE, SENS, REFUS,
  sensDuChangement, verifierEnvoi, verifierApplication, motifDeLActe,
}
