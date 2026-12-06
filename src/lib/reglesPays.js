// src/lib/reglesPays.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LES RÈGLES DE TEMPS DE TRAVAIL, PAR PAYS, PAR RÉGIME, PAR PÉRIODE
//
// CE QUE CE FICHIER EST
// ────────────────────────────────────────────────────────────────────────────
// Le MODÈLE de données des règles. Il porte, pour chaque pays :
//   · le régime (légal / conventionnel) et le champ d'application ;
//   · la période d'effet (du … au …) ;
//   · la source et l'article ;
//   · l'état de validation.
//
// CE QUE CE FICHIER N'EST PAS
// ────────────────────────────────────────────────────────────────────────────
// Il n'est PAS branché sur le calcul de paie. Aucune fonction de
// `hoursCalculator.js` ni de `featureService.js` ne l'appelle. Le brancher
// aujourd'hui bloquerait la finalisation de TOUS les bulletins, puisque
// AUCUN pays n'a encore de règle signée (voir `etat`).
//
// LA DOCTRINE — TROIS DÉCISIONS SÉPARÉES
// ────────────────────────────────────────────────────────────────────────────
// Retour de l'IA fiscaliste (24/10/2026) : « Séparer trois décisions : à partir
// de quand le temps devient une heure supplémentaire, combien elle doit être
// payée, et quand le dépassement doit déclencher une alerte ou une
// autorisation. »
//
// Chaque règle porte donc TROIS blocs distincts :
//   `declenchement`  à partir de quand            (seuil hebdo, seuil jour)
//   `montant`        combien c'est payé           (paliers, nuit, dimanche, férié)
//   `alerte`         quand on signale             (plafonds, contingent)
//
// ⚠️ Conséquence importante : un plafond dépassé ne retire JAMAIS une heure du
//    pointage. Il déclenche un signalement. Les heures pointées restent les
//    heures pointées.
//
// POURQUOI UN SEUL TAUX « DIMANCHE/FÉRIÉ » NE SUFFIT PAS
// ────────────────────────────────────────────────────────────────────────────
// Le fiscaliste : « Un seul `dimanche_ferie_pct` ne représente ni le croisement
// nuit × férié, ni la règle de cumul. » D'où quatre champs séparés
// (`nuit`, `dimanche`, `ferie`, `nuit_ferie`) et une règle de `cumul` explicite.
//
// L'ÉTAT DE VALIDATION BLOQUE, IL N'ARRONDIT PAS
// ────────────────────────────────────────────────────────────────────────────
//   VERIFIE      → utilisable (signé par l'IA fiscaliste)
//   A_CONFIRMER  → valeurs candidates connues, PAS utilisables
//   CONFLIT      → deux lectures s'opposent, PAS utilisables
//   INCONNU      → aucune valeur établie, PAS utilisables
//
// ⚠️ AUJOURD'HUI, AUCUN PAYS N'EST `VERIFIE`. C'est volontaire et c'est exact :
//    l'IA fiscaliste a rendu 0 validation sur 22 pays, avec la consigne
//    « pas de feu vert pour charger ces taux en paie réelle ». Toute demande de
//    taux se solde donc par un refus explicite — jamais par 0 %, jamais par
//    15 %, jamais par le taux d'un autre pays.
// ═══════════════════════════════════════════════════════════════════════════

/** Les états de preuve. Seul `VERIFIE` autorise un calcul. */
export const ETATS = Object.freeze({
  VERIFIE: 'VERIFIE',
  A_CONFIRMER: 'A_CONFIRMER',
  CONFLIT: 'CONFLIT',
  INCONNU: 'INCONNU',
})

/** Les régimes. Le légal est un minimum ; le conventionnel peut faire mieux. */
export const REGIMES = Object.freeze({
  LEGAL: 'legal',
  CONVENTIONNEL: 'conventionnel',
})

/** Ce que le calcul doit faire quand il ne peut pas décider. */
export const MOTIFS_REFUS = Object.freeze({
  ABSENTE: 'ABSENTE', // aucune règle enregistrée pour ce pays
  NON_VALIDEE: 'NON_VALIDEE', // règle présente, mais état ≠ VERIFIE
  AMBIGUE: 'AMBIGUE', // deux règles couvrent la même demande
  HORS_PERIODE: 'HORS_PERIODE', // aucune règle ne couvre la date demandée
  PAYS_VIDE: 'PAYS_VIDE',
})

// ───────────────────────────────────────────────────────────────────────────
//  LE CATALOGUE
//
//  Chaque ligne : un pays, un régime, un champ d'application, une période.
//  `null` signifie « non établi » — JAMAIS « zéro ».
//
//  Les 14 pays `INCONNU` sont volontairement présents : le catalogue doit être
//  exhaustif pour que le refus soit explicite (« ce pays n'a pas de règle »)
//  plutôt qu'accidentel (« ce pays est absent du code »).
// ───────────────────────────────────────────────────────────────────────────
export const REGLES = [];

/**
 * Déclare une règle. Fonction utilitaire pour que chaque entrée porte tous ses
 * champs, même vides — un champ oublié doit être visible, pas absent.
 */
function regle({
  pays,
  regime = REGIMES.LEGAL,
  champ = 'temps_plein_non_agricole',
  date_debut = null,
  date_fin = null,
  etat = ETATS.INCONNU,
  declenchement = null,
  montant = null,
  alerte = null,
  variantes = [],
  source_url = null,
  source_article = null,
  date_texte = null,
  commentaire = '',
} = {}) {
  return Object.freeze({
    pays,
    regime,
    champ,
    date_debut,
    date_fin,
    etat,
    declenchement,
    montant,
    alerte,
    variantes: Object.freeze(variantes),
    source_url,
    source_article,
    date_texte,
    commentaire,
  })
}

/** Aucune valeur : la forme d'une règle dont on ne sait rien. */
const inconnue = (pays, commentaire) =>
  regle({ pays, etat: ETATS.INCONNU, commentaire })

REGLES.push(
  // ── BÉNIN ────────────────────────────────────────────────────────────────
  // Le fondateur a tranché le CODE du pays : `BJ`.
  // Le TAUX, lui, n'est PAS tranché. Deux lectures s'opposent sur l'article 147
  // (le PDF du ministère dit +35 %, La Nation rapporte +30 %), et le +35 %
  // pourrait relever de la convention collective générale (art. 66), pas du
  // Code. C'est exactement le genre d'ambiguïté qui doit REFUSER un calcul.
  regle({
    pays: 'BJ',
    regime: REGIMES.LEGAL,
    champ: 'temps_plein_non_agricole',
    date_debut: '1998-01-27',
    etat: ETATS.CONFLIT,
    declenchement: { seuil_hebdo_h: 40, seuil_jour_h: 8 },
    montant: {
      paliers: [
        { jusqu_a_h: 48, majoration_pct: 12 },
        { jusqu_a_h: null, majoration_pct: 35 },
      ],
      nuit_pct: 50,
      plage_nuit: { debut_h: 21, fin_h: 5 },
      dimanche_pct: null,
      ferie_pct: 100,
      nuit_ferie_pct: null,
      cumul: null,
    },
    variantes: [
      {
        lecture: 'Loi 98-004, art. 147 (PDF du ministère du Travail)',
        au_dela_de_48_h_pct: 35,
      },
      {
        lecture: 'La Nation, relecture de l’art. 147',
        au_dela_de_48_h_pct: 30,
      },
      {
        lecture: 'Convention collective générale, art. 66',
        au_dela_de_48_h_pct: 35,
        note: 'Rattache le +35 % au texte conventionnel, pas au Code.',
      },
    ],
    alerte: {
      plafond_jour_h: 12,
      plafond_semaine_h: 60,
      // ⚠️ 240 h n'est PAS un plafond absolu : l'art. 145 subordonne le
      //    dépassement à une AUTORISATION PRÉALABLE de l'inspecteur.
      contingent_annuel_h: 240,
      contingent_est_un_plafond: false,
      autorisation_requise: true,
    },
    source_url:
      'https://preprodmtfp.gouv.bj/pprod-sitewebapi/storage/docs/2411050055-881pdf.pdf',
    source_article: 'Loi 98-004, art. 145 et 147',
    date_texte: '1998-01-27',
    commentaire:
      'Le code pays est tranché (BJ). Le taux ne l’est pas : deux lectures ' +
      'du même article divergent, et le +35 % peut relever du conventionnel. ' +
      'Refus de calcul tant que l’IA fiscaliste n’a pas signé la fiche.',
  }),

  regle({
    pays: 'BJ',
    regime: REGIMES.CONVENTIONNEL,
    champ: 'temps_plein_non_agricole',
    date_debut: null,
    etat: ETATS.A_CONFIRMER,
    declenchement: null,
    montant: {
      paliers: [{ jusqu_a_h: null, majoration_pct: 35 }],
      nuit_pct: null,
      dimanche_pct: null,
      ferie_pct: null,
      nuit_ferie_pct: null,
      cumul: null,
    },
    alerte: null,
    source_article: 'Convention collective générale, art. 66',
    date_texte: null,
    commentaire:
      'Premier palier non établi. Champ d’application de la convention ' +
      'non vérifié pour l’employeur. Date d’effet inconnue.',
  }),

  // ── CÔTE D'IVOIRE ────────────────────────────────────────────────────────
  // ⚠️ CORRECTION DÉCISIVE : le décret 96-203 du 7 mars 1996 est ABROGÉ par le
  //    décret 2024-898 du 16 octobre 2024 (art. 36), en vigueur depuis le
  //    7 février 2025. Le contingent passe de 75 h à 120 h par an.
  regle({
    pays: 'CI',
    regime: REGIMES.LEGAL,
    champ: 'non_agricole',
    date_debut: '2025-02-07',
    etat: ETATS.A_CONFIRMER,
    declenchement: { seuil_hebdo_h: 40, seuil_jour_h: null },
    montant: {
      paliers: [
        { jusqu_a_h: 46, majoration_pct: 15 },
        { jusqu_a_h: null, majoration_pct: 50 },
      ],
      nuit_pct: 75,
      dimanche_pct: 75,
      ferie_pct: 75,
      nuit_ferie_pct: 100,
      cumul: null,
    },
    alerte: {
      plafond_jour_h: null,
      plafond_semaine_h: 15,
      contingent_annuel_h: 120,
      prolongation_jour_max_h: 3,
      contingent_est_un_plafond: true,
      autorisation_requise: null,
    },
    source_url:
      'https://agp.africanlii.org/fr/akn/ci/act/decree/2024/898/fra@2025-03-21/source.pdf',
    source_article: 'Décret 2024-898 du 16/10/2024, art. 2, 26 et 36',
    date_texte: '2024-10-16',
    commentaire:
      'Le seuil réglementaire de 46 h est documenté. Rester à 46 h : appliquer ' +
      'une bascule conventionnelle à 48 h paierait les 47e et 48e heures sous ' +
      'le minimum réglementaire. Ne pas réutiliser le contingent de 75 h/an, ' +
      'qui venait du décret abrogé.',
  }),

  regle({
    pays: 'CI',
    regime: REGIMES.LEGAL,
    champ: 'agricole',
    date_debut: '2025-02-07',
    etat: ETATS.A_CONFIRMER,
    declenchement: { seuil_hebdo_h: 48, seuil_jour_h: null },
    montant: null,
    alerte: { plafond_annuel_heures_travail_h: 2400 },
    source_url:
      'https://agp.africanlii.org/fr/akn/ci/act/decree/2024/898/fra@2025-03-21/source.pdf',
    source_article: 'Décret 2024-898, art. 2',
    date_texte: '2024-10-16',
    commentaire:
      'Le décret distingue le régime agricole (48 h, plafond annuel de ' +
      '2 400 h de travail). Majorations non établies pour ce champ.',
  }),

  // ── SÉNÉGAL ──────────────────────────────────────────────────────────────
  regle({
    pays: 'SN',
    regime: REGIMES.LEGAL,
    champ: 'temps_plein_non_agricole',
    date_debut: null,
    etat: ETATS.A_CONFIRMER,
    declenchement: { seuil_hebdo_h: 40, seuil_jour_h: null },
    montant: {
      paliers: [
        { jusqu_a_h: 48, majoration_pct: 15 },
        { jusqu_a_h: null, majoration_pct: 40 },
      ],
      nuit_pct: 60,
      dimanche_pct: 60,
      ferie_pct: 100,
      nuit_ferie_pct: 100,
      cumul: null,
    },
    alerte: {
      plafond_jour_h: null,
      plafond_semaine_h: null,
      contingent_annuel_h: 500,
      contingent_est_un_plafond: true,
      autorisation_requise: null,
    },
    source_url:
      'https://africapaierh.com/juridique/senegal/heures-supplementaires/',
    source_article: 'Loi 2026-18, art. 241 (ex-loi 97-17) ; décret 2006-1262',
    date_texte: null,
    commentaire:
      'Valeurs issues d’une fiche secondaire. À remonter au texte primaire ' +
      'avant toute activation.',
  }),

  // ── TOGO ─────────────────────────────────────────────────────────────────
  regle({
    pays: 'TG',
    regime: REGIMES.LEGAL,
    champ: 'temps_plein_non_agricole',
    date_debut: null,
    etat: ETATS.A_CONFIRMER,
    declenchement: { seuil_hebdo_h: 40, seuil_jour_h: null },
    montant: {
      paliers: [
        { jusqu_a_h: 48, majoration_pct: 20 },
        { jusqu_a_h: null, majoration_pct: 40 },
      ],
      nuit_pct: 65,
      plage_nuit: { debut_h: 22, fin_h: 5 },
      dimanche_pct: null,
      ferie_pct: 100,
      nuit_ferie_pct: 100,
      cumul: null,
    },
    alerte: {
      plafond_jour_h: null,
      plafond_semaine_h: 20,
      contingent_annuel_h: null,
      contingent_est_un_plafond: true,
      autorisation_requise: null,
    },
    source_url:
      'https://www.lqdd.org/heures-supplementaires-au-togo-que-dit-la-loi-existe-t-il-des-exceptions/',
    source_article: 'Loi 2021-012, art. 180 ; CCIT 2026, art. 36',
    date_texte: '2021-01-01',
    commentaire:
      'La convention collective (art. 36, ex-art. 32 abrogée le 20/05/2026) ' +
      'reste à vérifier, ainsi que son champ et sa limite hebdomadaire.',
  }),

  // ── CAMEROUN ─────────────────────────────────────────────────────────────
  regle({
    pays: 'CM',
    regime: REGIMES.LEGAL,
    champ: 'temps_plein_non_agricole',
    date_debut: null,
    etat: ETATS.A_CONFIRMER,
    declenchement: { seuil_hebdo_h: 40, seuil_jour_h: null },
    montant: {
      // ⚠️ TROIS paliers — illustration directe de « deux paliers ne suffisent
      //    pas ». Un modèle figé à deux tranches ne peut pas représenter le
      //    Cameroun.
      paliers: [
        { jusqu_a_h: 48, majoration_pct: 20 },
        { jusqu_a_h: 56, majoration_pct: 30 },
        { jusqu_a_h: null, majoration_pct: 40 },
      ],
      nuit_pct: 50,
      plage_nuit: { debut_h: 22, fin_h: 6 },
      dimanche_pct: 40,
      ferie_pct: null,
      nuit_ferie_pct: null,
      cumul: null,
    },
    alerte: {
      plafond_jour_h: 10,
      plafond_semaine_h: 60,
      contingent_annuel_h: null,
      contingent_est_un_plafond: true,
      autorisation_requise: null,
    },
    source_url:
      'https://africapaierh.com/juridique/cameroun/heures-supplementaires/',
    source_article: 'Décret 95/677/PM ; Code du travail art. 80',
    date_texte: '1995-01-01',
    commentaire:
      'La source elle-même marque ces valeurs « à confirmer ». Trois paliers, ' +
      'régime de nuit et champ d’application à vérifier séparément.',
  }),

  // ── CONGO-BRAZZAVILLE ────────────────────────────────────────────────────
  regle({
    pays: 'CG',
    regime: REGIMES.LEGAL,
    champ: 'temps_plein_non_agricole',
    date_debut: null,
    etat: ETATS.A_CONFIRMER,
    declenchement: { seuil_hebdo_h: 40, seuil_jour_h: null },
    montant: {
      paliers: [
        { jusqu_a_h: null, majoration_pct: 30, portee: 'six premieres heures' },
      ],
      nuit_pct: null,
      dimanche_pct: null,
      ferie_pct: null,
      repos_hebdo_pct: 100,
      nuit_ferie_pct: null,
      cumul: null,
    },
    alerte: null,
    source_url: null,
    source_article: null,
    date_texte: null,
    commentaire:
      'Paliers et traitement du repos hebdomadaire à vérifier. Aucune source ' +
      'primaire consultée à ce jour.',
  }),

  // ── RD CONGO ─────────────────────────────────────────────────────────────
  regle({
    pays: 'CD',
    regime: REGIMES.LEGAL,
    champ: 'temps_plein_non_agricole',
    date_debut: null,
    etat: ETATS.A_CONFIRMER,
    declenchement: { seuil_hebdo_h: 45, seuil_jour_h: null },
    montant: {
      paliers: [{ jusqu_a_h: null, majoration_pct: 30 }],
      nuit_pct: null,
      dimanche_pct: null,
      ferie_pct: null,
      repos_hebdo_pct: 100,
      nuit_ferie_pct: null,
      cumul: null,
    },
    alerte: {
      plafond_jour_h: null,
      plafond_semaine_h: 5,
      contingent_annuel_h: null,
      contingent_est_un_plafond: true,
      autorisation_requise: true,
    },
    source_url:
      'https://www.oit.org/dyn/natlex/natlex4.detail?p_lang=fr&p_isn=40904',
    source_article: 'Arrêté 68/11 (OIT NATLEX)',
    date_texte: null,
    commentaire:
      'Durée légale, arrêté de majoration et règle d’autorisation à lire dans ' +
      'des textes applicables à la MÊME période.',
  }),

  // ── FRANCE ───────────────────────────────────────────────────────────────
  regle({
    pays: 'FR',
    regime: REGIMES.LEGAL,
    champ: 'temps_plein_non_agricole',
    date_debut: '2016-08-10',
    etat: ETATS.A_CONFIRMER,
    declenchement: { seuil_hebdo_h: 35, seuil_jour_h: null },
    montant: {
      paliers: [
        { jusqu_a_h: 43, majoration_pct: 25 },
        { jusqu_a_h: null, majoration_pct: 50 },
      ],
      nuit_pct: null,
      dimanche_pct: null,
      ferie_pct: null,
      nuit_ferie_pct: null,
      cumul: null,
      plancher_majoration_pct: 10,
    },
    alerte: {
      plafond_jour_h: 10,
      plafond_semaine_h: 48,
      plafond_semaine_autorise_h: 60,
      contingent_annuel_h: 220,
      contingent_est_un_plafond: false,
      autorisation_requise: false,
    },
    source_url:
      'https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006072050/LEGISCTA000006189631/',
    source_article:
      'Code du travail, art. L3121-27 à L3121-40 ; accord de branche',
    date_texte: '2016-08-10',
    commentaire:
      'Documenter SÉPARÉMENT le régime supplétif, l’accord applicable et le ' +
      'contingent. Le 35 h est supplétif : un accord de branche peut fixer autre ' +
      'chose.',
  }),

  // ── LES 14 PAYS SANS DONNÉE ÉTABLIE ──────────────────────────────────────
  // Aucune valeur. Leur présence rend le refus explicite : « ce pays n'a pas de
  // règle », et non « ce pays a été oublié ».
  inconnue('BF', 'Texte primaire sur la durée du travail à établir.'),
  inconnue('CV', 'Texte primaire à établir.'),
  inconnue('CF', 'Texte primaire à établir.'),
  inconnue('GA', 'Texte primaire à établir.'),
  inconnue('GM', 'Texte primaire à établir.'),
  inconnue('GH', 'Texte primaire à établir.'),
  inconnue('GN', 'Texte primaire à établir.'),
  inconnue('GQ', 'Texte primaire à établir.'),
  inconnue('GW', 'Texte primaire à établir.'),
  inconnue('ML', 'Texte primaire à établir.'),
  inconnue('NE', 'Texte primaire à établir.'),
  inconnue('NG', 'Texte du travail à établir ; une référence fiscale ne suffit pas.'),
  inconnue('SL', 'Texte primaire à établir.'),
  inconnue('TD', 'Texte primaire à établir.'),
)

// ───────────────────────────────────────────────────────────────────────────
//  LA LECTURE
// ───────────────────────────────────────────────────────────────────────────

/**
 * Toutes les règles d'un pays, quel que soit leur état. Sert à l'écran de
 * suivi — PAS au calcul.
 */
export function reglesDuPays(pays) {
  const code = String(pays || '').trim().toUpperCase()
  if (!code) return []
  return REGLES.filter((r) => r.pays === code)
}

/** La date demandée tombe-t-elle dans la période d'effet de la règle ? */
function couvreDate(regle_, date) {
  if (!date) {
    // Sans date demandée, une règle sans date de début ne peut pas être datée
    // de façon certaine : on l'accepte comme candidate, l'appelant décidera.
    return true
  }
  const jour = String(date).slice(0, 10)
  if (regle_.date_debut && jour < regle_.date_debut) return false
  if (regle_.date_fin && jour > regle_.date_fin) return false
  return true
}

/**
 * La règle utilisable pour ce pays, ce régime, ce champ et cette date.
 *
 * @returns {{ regle: object|null, motif: string|null, candidats: object[] }}
 *
 * ⚠️ `regle` n'est non-null QUE si UNE SEULE règle correspond ET qu'elle est
 *    `VERIFIE`. Dans tous les autres cas, `regle` vaut `null` et `motif` dit
 *    pourquoi. Il n'existe AUCUN chemin qui rende une valeur par défaut.
 */
export function regleApplicable({
  pays,
  regime = REGIMES.LEGAL,
  champ = 'temps_plein_non_agricole',
  date = null,
} = {}) {
  const code = String(pays || '').trim().toUpperCase()
  if (!code) return { regle: null, motif: MOTIFS_REFUS.PAYS_VIDE, candidats: [] }

  const duPays = REGLES.filter((r) => r.pays === code)
  if (duPays.length === 0) {
    return { regle: null, motif: MOTIFS_REFUS.ABSENTE, candidats: [] }
  }

  const candidats = duPays.filter(
    (r) => r.regime === regime && r.champ === champ && couvreDate(r, date),
  )

  if (candidats.length === 0) {
    // Un pays connu, mais pas pour ce régime/ce champ : c'est toujours un refus,
    // on précise seulement que la période ou le régime est en cause.
    const memeChamp = duPays.some((r) => r.champ === champ)
    return {
      regle: null,
      motif: memeChamp ? MOTIFS_REFUS.HORS_PERIODE : MOTIFS_REFUS.ABSENTE,
      candidats: [],
    }
  }

  if (candidats.length > 1) {
    return { regle: null, motif: MOTIFS_REFUS.AMBIGUE, candidats }
  }

  const candidate = candidats[0]
  if (candidate.etat !== ETATS.VERIFIE) {
    return { regle: null, motif: MOTIFS_REFUS.NON_VALIDEE, candidats }
  }

  return { regle: candidate, motif: null, candidats }
}

/**
 * Le message à afficher à l'utilisateur. Jamais un taux, jamais un zéro :
 * on dit ce qui manque, pour quel pays, et ce qu'il faut fournir.
 */
export function messageRefus({ pays, motif, date = null }) {
  const code = String(pays || '').trim().toUpperCase()
  const quand = date ? ` pour la période du ${String(date).slice(0, 10)}` : ''
  switch (motif) {
    case MOTIFS_REFUS.PAYS_VIDE:
      return 'Aucun pays n’est associé à cette entreprise : les majorations ne peuvent pas être calculées.'
    case MOTIFS_REFUS.ABSENTE:
      return `Aucune règle de majoration n’est enregistrée pour ce pays (${code || 'non renseigné'})${quand}.`
    case MOTIFS_REFUS.HORS_PERIODE:
      return `Aucune règle de majoration ne couvre ce pays à cette date${quand}.`
    case MOTIFS_REFUS.AMBIGUE:
      return `Plusieurs lectures de la règle s’opposent pour ce pays (${code}) : elles doivent être tranchées avant tout calcul.`
    case MOTIFS_REFUS.NON_VALIDEE:
    default:
      return `Règles de majoration non validées pour ce régime et cette période (${code || 'pays non renseigné'})${quand}.`
  }
}

/**
 * Peut-on finaliser un bulletin dont le montant dépend d'une majoration ?
 *
 * ⚠️ Ce n'est PAS un calcul : c'est un feu vert. Il vaut `false` tant que la
 *    règle n'est pas `VERIFIE`. Les heures pointées, elles, restent intactes :
 *    ce fichier ne supprime jamais une heure.
 */
export function peutFinaliserBulletin(options = {}) {
  const { regle } = regleApplicable(options)
  if (!regle) return false
  // Une règle validée mais sans aucun montant ne permet pas de payer non plus.
  return Boolean(regle.montant)
}

/** Combien de pays par état — pour un écran de suivi, jamais pour un calcul. */
export function bilanParEtat() {
  const parPays = new Map()
  for (const r of REGLES) {
    if (!parPays.has(r.pays)) parPays.set(r.pays, r.etat)
  }
  const compte = { total: parPays.size, VERIFIE: 0, A_CONFIRMER: 0, CONFLIT: 0, INCONNU: 0 }
  for (const etat of parPays.values()) compte[etat] += 1
  return compte
}
