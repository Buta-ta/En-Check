/**
 * LA CONFORMITÉ DU TEMPS DE TRAVAIL — ce que l'entreprise règle, confronté au plancher
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CE FICHIER NE CONTIENT AUCUN CHIFFRE BÉNINOIS.
 *
 *   Les majorations, le contingent, la plage de nuit et la base de décompte
 *   sont LUS dans la fiche du pays (`src/data/pays/<code>.js`, obligation
 *   `heures_supplementaires` et `temps_travail`). L'écart est calculé, jamais
 *   recopié.
 *
 * ⚠️ LA RÈGLE QUI COMPTE, ET QUI EST LE CŒUR DE CE MODULE
 *
 *   Une majoration inférieure au plancher est ILLÉGALE : la convention peut
 *   élever le plancher, jamais l'abaisser (loi 98-004, art. 122 et 147).
 *   Une majoration supérieure est LÉGALE et fréquente : elle est simplement
 *   plus favorable. Les deux ne doivent pas s'afficher de la même couleur.
 *
 * ⚠️ ET LA RÈGLE QUI PROTÈGE L'EMPLOYEUR
 *
 *   Le décompte JOURNALIER n'est pas le décompte LÉGAL. L'article 147 dit
 *   « 12 % de la 41e à la 48e heure » : il décompte à la SEMAINE. Une
 *   entreprise qui règle une heure dès la 9e heure d'une journée choisit une
 *   règle PLUS FAVORABLE — ce n'est pas une faute, mais ce n'est pas la loi.
 *   Le produit doit le dire, pas le corriger.
 */

import { fichePays, obligationPays } from '../data/pays'
import { PREUVE, SENS_FAVEUR, comparerAuPlancher } from './socleJuridique'

/** Les domaines dont ce module lit les règles. Aucun code pays. */
export const DOMAINE_HS = 'heures_supplementaires'
export const DOMAINE_TEMPS = 'temps_travail'
export const DOMAINE_NUIT = 'travail_nuit'
export const DOMAINE_CONGES = 'conges'

/** Le sens d'un écart : c'est lui qui décide de la formulation. */
export const SENS_ECART = Object.freeze({
  /** En dessous du plancher légal : illégal, sauf convention dérogatoire valide. */
  INFRACTION: 'INFRACTION',
  /** Exactement le plancher : conforme, et c'est le minimum. */
  PLANCHER: 'PLANCHER',
  /** Au-dessus du plancher : plus favorable, donc légal. */
  FAVORABLE: 'FAVORABLE',
  /** L'entreprise n'a rien réglé : ce n'est pas un zéro, c'est une absence. */
  NON_REGLE: 'NON_REGLE',
  /** Le pays ne déclare pas cette règle : on ne compare pas. */
  NON_DECLARE: 'NON_DECLARE',
  /**
   * ⚠️ L'entreprise ne fait pas ce que la LOI impose, sans être pour autant
   *    sous un plancher ni au-dessus d'un plafond.
   *
   *    C'est le cas du mode de décompte : la loi béninoise décompte à la
   *    semaine (art. 147), l'entreprise à la journée. Ce n'est ni « plus
   *    favorable » ni « une infraction » au sens des majorations — c'est un
   *    ÉCART À la règle de décompte, et il doit s'afficher comme tel.
   *
   *    ⚠️ Décision du fondateur (24/10/2026), et elle vaut hiérarchie :
   *       1. la loi, si elle dit quelque chose ;
   *       2. à défaut, la convention ;
   *       3. à défaut, la règle de l'entreprise.
   *    Ranger un écart sous « favorable » revient à faire passer la règle
   *    d'entreprise AVANT la loi. C'est l'inverse de cette hiérarchie.
   */
  ECART_A_LA_LOI: 'ECART_A_LA_LOI',
})

/**
 * La règle du pays, par clé. `null` si la fiche ne la déclare pas.
 *
 * ⚠️ On rend `null`, jamais 0. Un plancher à 0 % ferait passer toute
 *    majoration pour conforme — c'est le pire résultat possible.
 */
export function reglePays(code, domaine, cleRegle) {
  const obligation = obligationPays(code, domaine)
  if (!obligation?.forme?.regles) return null
  return obligation.forme.regles.find(r => r.cle === cleRegle) || null
}

/** Toutes les règles d'un domaine, avec leur article. `[]` si non déclaré. */
export function reglesPays(code, domaine) {
  return obligationPays(code, domaine)?.forme?.regles || []
}

/**
 * Ce que le pays déclare NE PAS fixer, sur un domaine.
 *
 * ⚠️ C'est la liste qui empêche le produit d'inventer. L'amplitude
 *    journalière, le cumul nuit + majoration, le report des congés : le
 *    Bénin ne les fixe pas, et l'écran doit pouvoir le dire.
 */
export function nonFixeParLaLoi(code, domaine) {
  return obligationPays(code, domaine)?.forme?.non_fixe_par_la_loi || []
}

/** Le niveau de preuve du texte qui porte le domaine. */
export function preuveDuDomaine(code, domaine) {
  const obligation = obligationPays(code, domaine)
  if (!obligation) return null
  const fiche = fichePays(code)
  const sources = (obligation.sources || [])
    .map(c => (fiche?.sources || []).find(s => s.cle === c))
    .filter(Boolean)
  if (sources.length === 0) return null
  //  ⚠️ Le niveau le PLUS FAIBLE l'emporte : citer un texte lu à côté d'un
  //     texte non lu ne rend pas la règle prouvée.
  const ordre = { [PREUVE.LU]: 0, [PREUVE.LU_PARTIELLEMENT]: 1, [PREUVE.RESUME_SEULEMENT]: 2, [PREUVE.NON_LU]: 3 }
  return sources.reduce((pire, s) => (ordre[s.preuve] > ordre[pire.preuve] ? s : pire), sources[0])
}

/** Le lien local d’une règle est-il assez complet pour autoriser son usage ? */
export function lienRegleUtilisable(code, domaine, cle) {
  const regle = reglePays(code, domaine, cle)
  const liens = regle?.sourcesRegle
  if (!Array.isArray(liens) || liens.length === 0) return { ok: false, code: 'sources_manquantes' }
  const fondements = liens.filter((l) => l.role === 'fondement')
  if (fondements.length !== 1) return { ok: false, code: fondements.length ? 'fondements_ambigus' : 'fondement_absent' }
  const link = fondements[0]
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(link.sourceId || '')) return { ok: false, code: 'uuid_non_resolu' }
  if (link.countryCode !== code) return { ok: false, code: 'pays_incoherent' }
  if (!['official_copy', 'secondary_reproduction', 'transcription', 'bibliographic_notice', 'other'].includes(link.supportType)) return { ok: false, code: 'type_support_inconnu' }
  if (link.supportType === 'bibliographic_notice') return { ok: false, code: 'notice_seule' }
  if (link.supportType === 'secondary_reproduction' && link.independenceStatus !== 'independent_confirmed') return { ok: false, code: 'independance_inconnue' }
  if (link.proofStatus !== 'text_read') return { ok: false, code: 'preuve_insuffisante' }
  if (link.versionStatus !== 'in_force_confirmed') return { ok: false, code: 'version_non_en_vigueur' }
  if (!link.effectiveFrom || (link.effectiveTo && link.effectiveTo < link.effectiveFrom)) return { ok: false, code: 'periode_version_invalide' }
  if (!['none_confirmed', 'reviewed'].includes(link.amendmentStatus)) return { ok: false, code: 'historique_modifications_inconnu' }
  if (link.humanReviewStatus !== 'approved_for_scope' || !link.reviewedBy || !link.reviewedAt || !link.reviewScope) return { ok: false, code: 'revue_humaine_absente' }
  if (link.applicability !== 'established') return { ok: false, code: 'applicabilite_inconnue' }
  if (!link.sourceVersion || !link.article) return { ok: false, code: 'version_ou_article_absent' }
  return { ok: true, link }
}

/**
 * Confronte un taux réglé par l'entreprise à un plancher du pays.
 *
 * @param {number|null} regle   ce que l'entreprise applique
 * @param {object|null} plancher  la règle du pays, telle que la fiche la déclare
 * @returns {{sens: string, ecart: number|null, texte: string}}
 */
/*  ⚠️ RENOMMÉE — elle s'appelait `comparerAuPlancher`, comme une fonction du
 *  socle juridique qui prend `(valeur, plancher, sens)` et rend une chaîne.
 *  Deux homonymes aux signatures différentes dans le même dépôt, c'est un
 *  piège à import : on importait l'un en croyant l'autre, et le compilateur
 *  ne dit rien. Celle-ci rend un OBJET avec son sens et sa phrase, d'où
 *  `comparerMajorationAuPlancher`. Le plafond journalier, lui, ne passe PAS
 *  par ici : il s'inverse (voir `controlerConfiguration`). */
export function comparerMajorationAuPlancher(regle, plancher) {
  if (!plancher || typeof plancher.valeur !== 'number') {
    return {
      sens: SENS_ECART.NON_DECLARE,
      ecart: null,
      texte:
        `Le pays ne déclare pas de plancher pour « ${plancher?.libelle || 'cette règle'} ». `
        + "Le produit ne compare pas : il n'a pas de référence.",
    }
  }
  if (regle === null || regle === undefined || regle === '') {
    return {
      sens: SENS_ECART.NON_REGLE,
      ecart: null,
      texte:
        `Aucune valeur réglée pour « ${plancher.libelle} ». Ce n'est pas zéro : `
        + "c'est une règle absente, et elle doit être fixée.",
    }
  }

  const valeur = Number(regle)
  const minimum = plancher.valeur
  const ecart = Number((valeur - minimum).toFixed(2))

  if (ecart < 0) {
    return {
      sens: SENS_ECART.INFRACTION,
      ecart,
      texte:
        `${valeur} % est INFÉRIEUR au plancher de ${minimum} % `
        + `(${plancher.article || 'sans article'}). Une convention peut élever ce `
        + "plancher, jamais l'abaisser : c'est un minimum d'ordre public.",
    }
  }
  if (ecart === 0) {
    return {
      sens: SENS_ECART.PLANCHER,
      ecart: 0,
      texte: `${valeur} % est exactement le plancher légal (${plancher.article || '—'}).`,
    }
  }
  return {
    sens: SENS_ECART.FAVORABLE,
    ecart,
    texte:
      `${valeur} % est ${ecart} point(s) AU-DESSUS du plancher de ${minimum} %. `
      + 'Plus favorable, donc légal — et cela doit se voir dans le bulletin.',
  }
}

/**
 * Le décompte des heures supplémentaires : la loi dit-elle la même chose
 * que le réglage de l'entreprise ?
 *
 * ⚠️ C'est le contrôle le plus utile du module, parce que c'est celui dont
 *    personne ne se doute. Une entreprise en décompte journalier n'est pas
 *    hors la loi : elle applique une règle plus généreuse, souvent sans le
 *    savoir, et parfois sans pouvoir la payer.
 */
export function decompteConforme(code, modeEntreprise) {
  const regle = reglePays(code, DOMAINE_HS, 'decompte')
  if (!regle) {
    return {
      sens: SENS_ECART.NON_DECLARE,
      texte: `Le pays ne déclare pas sa base de décompte : aucune comparaison.`,
    }
  }
  const legal = String(regle.valeur)
  /**
   * ⚠️ LES DEUX VOCABULAIRES — trouvé par un test, pas par une relecture.
   *
   *    La fiche dit `hebdomadaire` (français, comme le texte). Le réglage
   *    d'entreprise dit `weekly` (anglais, comme la colonne en base). Comparer
   *    les chaînes telles quelles classait donc « weekly » en ÉCART À LA LOI,
   *    alors que c'était exactement la loi appliquée — et l'écran aurait
   *    signalé une faute à une entreprise parfaitement en règle.
   */
  const MODES = {
    hebdomadaire: ['hebdomadaire', 'weekly', 'semaine'],
    journalier: ['journalier', 'daily', 'jour'],
    mensuel: ['mensuel', 'monthly', 'mois'],
  }
  const normaliser = (m) => {
    const v = String(m || '').trim().toLowerCase()
    for (const [canonique, alias] of Object.entries(MODES)) {
      if (alias.includes(v)) return canonique
    }
    return v
  }
  const legalNorm = normaliser(legal)
  if (!modeEntreprise) {
    return {
      sens: SENS_ECART.NON_REGLE,
      texte: `Aucun mode de décompte réglé. La loi décompte ${legal}.`,
    }
  }
  if (normaliser(modeEntreprise) === legalNorm) {
    return {
      sens: SENS_ECART.PLANCHER,
      texte: `Décompte ${legal} : c'est la base légale (${regle.article || '—'}).`,
    }
  }
  return {
    sens: SENS_ECART.ECART_A_LA_LOI,
    texte:
      `L'entreprise décompte « ${modeEntreprise} », la loi décompte « ${legal} » `
      + `(${regle.article || '—'}). `
      + "Ce n'est pas une infraction : aucun texte n'interdit de décompter "
      + "autrement. Mais ce n'est PAS la loi, et le produit ne le présente "
      + "pas comme une règle plus favorable. La hiérarchie est : la loi "
      + "d'abord, la convention ensuite, la règle de l'entreprise à défaut.",
  }
}

/**
 * Le contingent annuel : attention, ce n'est pas un plafond.
 *
 * ⚠️ L'article 145 du code béninois n'interdit pas de dépasser 240 h : il
 *    exige l'autorisation préalable de l'inspecteur du travail. Présenter
 *    240 h comme un maximum ferait refuser des heures légales.
 */
export function contingent(code) {
  const regle = reglePays(code, DOMAINE_HS, 'contingent_annuel')
  if (!regle) return null
  return {
    valeur: regle.valeur,
    unite: regle.unite,
    article: regle.article,
    est_un_plafond: regle.nature !== 'contingent_pas_plafond',
    texte:
      regle.nature === 'contingent_pas_plafond'
        ? `${regle.valeur} ${regle.unite} : au-delà, l'accomplissement n'est pas `
          + "interdit, il est subordonné à l'AUTORISATION PRÉALABLE de l'inspecteur "
          + `du travail (${regle.article || '—'}). Ce n'est pas un plafond.`
        : `${regle.valeur} ${regle.unite} (${regle.article || '—'}).`,
  }
}

/**
 * Le barème complet d'un pays, prêt à afficher.
 *
 * ⚠️ Rend un objet VIDE pour un pays qui ne déclare rien — pas un barème à
 *    zéro. Un pays non étudié n'a pas de majorations « de 0 % ».
 */
export function baremePays(code) {
  const hs = reglesPays(code, DOMAINE_HS)
  const temps = reglesPays(code, DOMAINE_TEMPS)
  const nuit = reglesPays(code, DOMAINE_NUIT)
  const conges = reglesPays(code, DOMAINE_CONGES)

  return {
    pays: code,
    declare: hs.length > 0 || temps.length > 0,
    duree: {
      hebdomadaire: temps.find(r => r.cle === 'duree_hebdomadaire') || null,
      plafond_journalier: temps.find(r => r.cle === 'plafond_journalier') || null,
      plafond_hebdomadaire: temps.find(r => r.cle === 'plafond_hebdomadaire') || null,
      repos_hebdomadaire: temps.find(r => r.cle === 'repos_hebdomadaire') || null,
      non_fixe: nonFixeParLaLoi(code, DOMAINE_TEMPS),
    },
    majorations: hs.filter(r => r.cle.startsWith('majoration_')),
    contingent: contingent(code),
    decompte: reglePays(code, DOMAINE_HS, 'decompte'),
    non_fixe_hs: nonFixeParLaLoi(code, DOMAINE_HS),
    nuit: {
      plage: nuit.find(r => r.cle === 'plage_nuit') || null,
      interdiction_mineurs: nuit.find(r => r.cle === 'interdiction_mineurs') || null,
      non_fixe: nonFixeParLaLoi(code, DOMAINE_NUIT),
    },
    conges: conges.length > 0 ? {
      acquisition_mensuelle: conges.find(r => r.cle === 'acquisition_mensuelle') || null,
      plafond_total: conges.find(r => r.cle === 'plafond_total') || null,
      periode_reference: conges.find(r => r.cle === 'periode_reference') || null,
      allocation: conges.find(r => r.cle === 'allocation') || null,
      regles: conges,
    } : null,
    preuve: preuveDuDomaine(code, DOMAINE_HS),
  }
}

/**
 * Le contrôle complet d'une configuration d'entreprise.
 *
 * @param {string} code  le pays de l'entreprise
 * @param {object} config  { rate_normal, rate_major, rate_sunday, rate_holiday,
 *                           calculation_mode, weekly_threshold, daily_threshold }
 */
export function controlerConfiguration(code, config = {}) {
  const controles = []

  const appariements = [
    ['rate_normal', 'majoration_41_48', 'Majoration de la 41e à la 48e heure'],
    ['rate_major', 'majoration_au_dela_48', 'Majoration au-delà de la 48e heure'],
    ['rate_sunday', 'majoration_dimanche_ferie_jour', 'Majoration du dimanche (jour)'],
    ['rate_holiday', 'majoration_dimanche_ferie_jour', 'Majoration du jour férié (jour)'],
  ]

  for (const [cleConfig, cleRegle, libelle] of appariements) {
    const plancher = reglePays(code, DOMAINE_HS, cleRegle)
    const verdict = comparerMajorationAuPlancher(config[cleConfig], plancher)
    controles.push({
      cle: cleConfig,
      libelle,
      regle_entreprise: config[cleConfig] ?? null,
      plancher: plancher?.valeur ?? null,
      article: plancher?.article || null,
      ...verdict,
    })
  }

  const decompte = decompteConforme(code, config.calculation_mode)
  controles.push({
    cle: 'calculation_mode',
    libelle: 'Base de décompte des heures supplémentaires',
    regle_entreprise: config.calculation_mode ?? null,
    plancher: reglePays(code, DOMAINE_HS, 'decompte')?.valeur ?? null,
    article: reglePays(code, DOMAINE_HS, 'decompte')?.article || null,
    ...decompte,
  })

  //  ⚠️ Le plafond journalier est un PLAFOND, pas un plancher : le sens de la
  //     comparaison s'INVERSE. Une entreprise à 10 h est sous le plafond de
  //     12 h ; une entreprise à 14 h le dépasse. Le même comparateur
  //     aurait dit l'inverse.
  const plafondJour = reglePays(code, DOMAINE_TEMPS, 'plafond_journalier')
  if (plafondJour && config.daily_threshold_major !== undefined) {
    const valeur = Number(config.daily_threshold_major)
    const depasse = valeur > plafondJour.valeur
    controles.push({
      cle: 'daily_threshold_major',
      libelle: 'Durée journalière maximale réglée',
      regle_entreprise: valeur,
      plancher: plafondJour.valeur,
      plafond: plafondJour.valeur,
      article: plafondJour.article,
      //  ⚠️ ICI, LE SENS S'INVERSE : dépasser un plafond n'est pas plus
      //     favorable, c'est une infraction. On réutilise donc le comparateur
      //     du SOCLE (qui prend un sens explicite), pas celui des majorations.
      sens: comparerAuPlancher(valeur, plafondJour.valeur, SENS_FAVEUR.PLUS_PETIT)
        === 'FAVORABLE'
        ? SENS_ECART.PLANCHER
        : SENS_ECART.INFRACTION,
      ecart: Number((valeur - plafondJour.valeur).toFixed(2)),
      texte: depasse
        ? `${valeur} h DÉPASSE le plafond de ${plafondJour.valeur} h de `
          + `${plafondJour.article}. Ce plafond borne la durée EFFECTIVE, heures `
          + "supplémentaires comprises : le dépasser est une infraction, pas un réglage."
        : `${valeur} h reste sous le plafond de ${plafondJour.valeur} h `
          + `(${plafondJour.article}).`,
    })
  }

  const infractions = controles.filter(c => c.sens === SENS_ECART.INFRACTION)
  const favorables = controles.filter(c => c.sens === SENS_ECART.FAVORABLE)
  const nonRegles = controles.filter(c => c.sens === SENS_ECART.NON_REGLE)
  const nonDeclares = controles.filter(c => c.sens === SENS_ECART.NON_DECLARE)
  const ecarts = controles.filter(c => c.sens === SENS_ECART.ECART_A_LA_LOI)

  /*  ⚠️ LE DÉFAUT LE PLUS GRAVE DU MODULE, TROUVÉ EN LE MONTANT SUR LE CONGO.
   *
   *  La première version rendait « Conforme au plancher légal » pour un pays
   *  qui ne déclare AUCUNE règle. Zéro infraction, donc « conforme » — un
   *  raisonnement parfaitement valide sur des données vides, et le pire
   *  résultat possible : l'employeur congolais lisait que sa configuration
   *  était légale, alors que le produit n'avait rien à comparer.
   *
   *  Corrigé : si AUCUN plancher n'a pu être lu, la réponse est « NON
   *  VÉRIFIABLE », et `conforme` vaut `null` — ni vrai ni faux. Ce n'est pas
   *  une conformité, c'est une ignorance, et les deux ne s'affichent pas
   *  pareil. */
  const aucunPlancher = nonDeclares.length === controles.length

  if (aucunPlancher) {
    return {
      pays: code,
      controles,
      infractions: [],
      favorables: [],
      ecarts: [],
      non_regles: nonRegles,
      non_declares: nonDeclares,
      conforme: null,
      complet: false,
      verdict:
        `NON VÉRIFIABLE — le pays « ${code} » ne déclare aucune règle de temps `
        + 'de travail. Ce n\'est pas une conformité : c\'est une ignorance.',
    }
  }

  return {
    pays: code,
    controles,
    infractions,
    favorables,
    /**
     * ⚠️ LES ÉCARTS À LA LOI, DISTINCTS DES FAVEURS.
     *
     *    Une majoration de 60 % là où la loi dit 50 % est une FAVEUR : le
     *    salarié reçoit plus, la loi est un minimum.
     *    Un décompte journalier là où la loi dit hebdomadaire est un ÉCART :
     *    l'entreprise ne fait pas ce que la loi impose, sans que ce soit
     *    pour autant une infraction.
     *
     *    Les mélanger ferait passer la règle d'entreprise pour un bonus.
     */
    ecarts,
    non_regles: nonRegles,
    non_declares: nonDeclares,
    /**
     * ⚠️ `conforme` n'est vrai que s'il n'y a AUCUNE infraction. Une règle
     *    absente ne rend pas conforme : elle rend INCOMPLET, ce qui n'est pas
     *    la même chose et ne doit pas s'afficher pareil.
     */
    conforme: infractions.length === 0,
    complet: nonRegles.length === 0,
    verdict:
      infractions.length > 0
        ? `${infractions.length} réglage(s) SOUS le plancher légal.`
        : nonRegles.length > 0
          ? `Aucune infraction, mais ${nonRegles.length} réglage(s) non renseigné(s).`
          : ecarts.length > 0 && favorables.length > 0
            ? `Conforme au plancher, ${favorables.length} réglage(s) plus `
              + `favorable(s) que la loi, et ${ecarts.length} écart(s) à la `
              + 'règle de décompte légale.'
            : ecarts.length > 0
              ? `Conforme au plancher, mais ${ecarts.length} écart(s) à la `
                + 'règle légale de décompte : la loi décompte à la semaine.'
              : favorables.length > 0
                ? `Conforme, et ${favorables.length} réglage(s) plus favorable(s) que la loi.`
            : 'Conforme au plancher légal.',
  }
}

/**
 * Les congés : ce que l'entreprise doit vérifier, employé par employé.
 *
 * ⚠️ DEUX CHOSES QUE LA LOI IMPOSE ET QUE LE PRODUIT PEUT VOIR :
 *
 *    1. La période de référence d'un an avant JOUISSANCE (art. 160). Un solde
 *       calculé sans date d'embauche ne sait pas si ce droit est ouvert.
 *    2. L'ancienneté porte les MAJORATIONS (art. 158). Les seuils viennent de
 *       la fiche : 20 / 25 / 30 ans au Bénin, pas 15 / 20 / 25.
 */
export function controlerConges(code, salaries = [], soldes = {}) {
  const obligations = reglePays(code, DOMAINE_CONGES, 'periode_reference')
  const majorations = obligationPays(code, DOMAINE_CONGES)?.forme?.majorations_anciennete || []
  const plafond = reglePays(code, DOMAINE_CONGES, 'plafond_total')

  const lignes = salaries.map(s => {
    const solde = soldes[s.id] || {}
    const embauche = s.hire_date ? new Date(s.hire_date) : null
    const ancienneteAns = embauche
      ? Math.floor((Date.now() - embauche.getTime()) / (365.25 * 24 * 3600 * 1000))
      : null

    const manques = []
    if (!embauche) {
      manques.push({
        cle: 'date_embauche',
        texte:
          "Date d'embauche absente : ni la période de référence "
          + `(${obligations?.valeur || 1} an) ni les majorations d'ancienneté ne `
          + 'peuvent être vérifiées. Un solde calculé sans elle repose sur une hypothèse.',
      })
    }

    //  Les majorations DÉCLARÉES par le pays, appliquées dans l'ordre croissant.
    let majorationDue = 0
    if (ancienneteAns !== null) {
      for (const m of majorations) {
        if (ancienneteAns >= m.apres_annees) majorationDue = m.jours
      }
    }

    const acquis = solde.acquired ?? solde.jours_acquis ?? null
    const attenduSansMajoration = reglePays(code, DOMAINE_CONGES, 'acquisition_annuelle')?.valeur ?? null
    const attendu = attenduSansMajoration !== null
      ? Math.min(attenduSansMajoration + majorationDue, plafond?.valeur ?? Infinity)
      : null

    return {
      salarie: `${s.last_name || ''} ${s.first_name || ''}`.trim() || s.id,
      embauche: s.hire_date || null,
      anciennete_ans: ancienneteAns,
      majoration_due: majorationDue,
      acquis,
      attendu,
      /**
       * ⚠️ `null` quand on ne peut pas conclure — jamais `0`.
       *
       *    La première version calculait l'écart dès que le solde et l'attendu
       *    existaient : Emma BAYLE ressortait à « écart 0 », donc CONFORME,
       *    alors qu'aucune date d'embauche ne permet de dire si son droit est
       *    seulement ouvert (art. 160). Un zéro dit « tout va bien » ; `null`
       *    dit « je ne sais pas ». Il faut le second.
       */
      ecart: (acquis !== null && attendu !== null && manques.length === 0)
        ? Number((acquis - attendu).toFixed(2))
        : null,
      manques,
    }
  })

  const nonVerifiables = lignes.filter(l => l.manques.length > 0)
  const enEcart = lignes.filter(l => l.ecart !== null && l.ecart < 0)

  return {
    pays: code,
    lignes,
    non_verifiables: nonVerifiables,
    en_ecart: enEcart,
    majorations_declarees: majorations,
    verdict: [
      nonVerifiables.length > 0
        ? `${nonVerifiables.length} salarié(s) dont le droit ne peut pas être vérifié`
        : null,
      enEcart.length > 0 ? `${enEcart.length} salarié(s) sous le droit acquis` : null,
      nonVerifiables.length === 0 && enEcart.length === 0
        ? 'Droits acquis conformes au plancher déclaré'
        : null,
    ].filter(Boolean).join(' · ') + '.',
  }
}
