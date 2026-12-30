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
//   VERIFIE       → utilisable (fiche signée, taux tranché)
//   PLANCHE_LEGAL → **utilisable** : la loi fixe elle-même le plancher
//   A_CONFIRMER   → valeurs candidates connues, PAS utilisables
//   CONFLIT       → deux lectures s'opposent, PAS utilisables
//   INCONNU       → aucune valeur établie, PAS utilisables
//
// ⚠️ POURQUOI `PLANCHE_LEGAL` EXISTE (round 149)
//    Le code du travail béninois (loi 98-004, art. 147) ne fixe pas un tarif :
//    il fixe un PLANCHER, et délègue le taux réel à la convention collective.
//    Sans convention, le plancher légal s'applique de plein droit — il n'y a
//    pas de « trou » à combler, donc aucune raison de refuser de calculer.
//
//      Art. 147 : « Les heures supplémentaires sont rémunérées à un taux
//                  majoré fixé par voie de convention ou d'accord collectif
//                  et qui NE PEUT ÊTRE INFÉRIEUR aux pourcentages ci-après. »
//
//    Refuser un calcul faute de convention, c'est refuser d'appliquer la loi.
//    `PLANCHE_LEGAL` dit exactement cela : le chiffre est le minimum certain,
//    et une convention ne peut que l'élever — jamais l'abaisser.
//
// ⚠️ CE QUI RESTE INTERDIT : inventer un taux. `A_CONFIRMER`, `CONFLIT` et
//    `INCONNU` refusent toujours. On ne refuse plus le plancher légal ; on
//    refuse seulement l'inconnu.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Les états de preuve.
 *
 * Deux états autorisent un calcul :
 *   · `VERIFIE`      — fiche signée, taux tranché ;
 *   · `PLANCHE_LEGAL` — la LOI fixe elle-même le minimum (art. 147) : le
 *                       chiffre est certain, et rien ne peut descendre dessous.
 */
export const ETATS = Object.freeze({
  VERIFIE: 'VERIFIE',
  PLANCHE_LEGAL: 'PLANCHE_LEGAL',
  A_CONFIRMER: 'A_CONFIRMER',
  CONFLIT: 'CONFLIT',
  INCONNU: 'INCONNU',
})

/** Les états qui autorisent un calcul à porter au bulletin. */
export const ETATS_UTILISABLES = Object.freeze([ETATS.VERIFIE, ETATS.PLANCHE_LEGAL])

/**
 * LES CITATIONS VERBATIM — la preuve, pas le résumé.
 *
 * ⚠️ POURQUOI CE BLOC EXISTE. Un taux sans son texte est une rumeur. Le
 *    contrôle qualité de ce fichier a montré deux fois de suite que des
 *    sources secondaires se trompent :
 *      · « La Nation » annonçait 30 % au-delà de la 48e heure — aucun texte ;
 *      · un cabinet d'avocats et un cabinet RH annonçaient, pour le BÉNIN,
 *        « 15 % / 50 % / 60 % » et « 75 h par trimestre » — c'est le barème
 *        de la CÔTE D'IVOIRE (décret 2024-898), transposé par erreur.
 *    Le seul rempart est le texte, recopié tel quel, avec sa source.
 *
 * SOURCE : Ministère du Travail et de la Fonction publique du Bénin —
 *   https://www.travail.gouv.bj/download-data/docs/2411050055-881pdf.pdf
 *   (« Code social et jurisprudence », loi 98-004 intégrale)
 * Vérifié le 24/10/2026.
 */
export const CITATIONS_BJ = Object.freeze({
  'art. 142': {
    texte:
      'Dans tous les établissements soumis au présent code, à l’exception des ' +
      'établissements agricoles, la durée légale du travail des salariés, quels ' +
      'que soient leur sexe et leur mode de rémunération est fixée à quarante ' +
      'heures par semaine. Cette durée peut être dépassée par application des ' +
      'règles relatives aux équivalences, aux heures supplémentaires, à la ' +
      'récupération des heures de travail perdues et à la modulation. Des ' +
      'décrets pris après avis du Conseil national du travail fixent les ' +
      'modalités de la répartition de la durée du travail sur les différents ' +
      'jours de la semaine ainsi que l’amplitude maximale journalière du travail.',
    retenu: { seuil_hebdo_h: 40 },
  },
  'art. 143': {
    texte:
      'Dans les établissements agricoles, la durée légale du travail des ' +
      'salariés […] est fixée à deux mille quatre cents heures par an.',
    retenu: { champ: 'agricole', seuil_annuel_h: 2400 },
  },
  'art. 145': {
    texte:
      'L’employeur peut, par sa seule décision, sous réserve des procédures ' +
      'd’affichage et de communication à l’inspecteur du travail, imposer aux ' +
      'salariés l’accomplissement d’heures supplémentaires dans une limite qui ' +
      'ne peut excéder deux cent quarante heures par année civile et par ' +
      'salarié. […] Au-delà, l’accomplissement d’heures supplémentaires est ' +
      'subordonné à l’autorisation préalable de l’inspecteur du travail.',
    retenu: { contingent_annuel_h: 240, autorisation_requise: true },
  },
  'art. 146': {
    texte:
      'Sauf dérogations fixées par arrêté du ministre chargé du Travail […], ' +
      'l’accomplissement d’heures supplémentaires ne peut avoir pour effet de ' +
      'porter la durée effective du travail à plus de soixante heures par ' +
      'semaine, ni plus de douze heures par jour.',
    retenu: { plafond_semaine_h: 60, plafond_jour_h: 12 },
  },
  'art. 147': {
    texte:
      'Les heures supplémentaires sont rémunérées à un taux majoré fixé par voie ' +
      'de convention ou d’accord collectif et qui ne peut être inférieur aux ' +
      'pourcentages ci-après : a) Heures supplémentaires de jour : - 12 pour ' +
      'cent du taux horaire de la 41e à la 48e heure ; - 35 pour cent du taux ' +
      'horaire au-delà de la 48e heure ; - 50 pour cent du taux horaire les ' +
      'dimanches et jours fériés. b) Heures supplémentaires de nuit ; - 50 pour ' +
      'cent du taux horaire en semaine ; - 100 pour cent du taux horaire les ' +
      'dimanches et jours fériés. Les heures supplémentaires de nuit sont ' +
      'celles accomplies entre 21 heures et 5 heures.',
    retenu: {
      paliers: [12, 35],
      nuit_pct: 50,
      dimanche_ferie_jour_pct: 50,
      nuit_ferie_pct: 100,
      plage_nuit: '21 h → 5 h',
    },
    //  ⚠️ « fixé par voie de convention […] et qui ne peut être inférieur » :
    //     la loi ne fixe pas un tarif, elle fixe un PLANCHER et délègue le
    //     taux. C'est la base juridique de l'état `PLANCHE_LEGAL`.
  },
  'art. 148': {
    texte:
      'Les règles relatives à la récupération sont fixées par arrêté du ' +
      'ministre chargé du Travail […]. Les heures ainsi récupérées ne sont pas ' +
      'considérées comme des heures supplémentaires. Toutefois, elles ne ' +
      'peuvent justifier un dépassement des durées maximales fixées à ' +
      'l’article 146 du présent code.',
    retenu: { recuperation_hors_heures_sup: true },
  },
  'art. 154': {
    texte:
      'Les heures pendant lesquelles le travail est considéré comme travail de ' +
      'nuit se situent dans la période comprise entre 21 heures et 05 heures.',
    retenu: { plage_nuit: '21 h → 5 h' },
  },
  'art. 156': {
    texte:
      'Le repos hebdomadaire est obligatoire. Il est au minimum de vingt-quatre ' +
      'heures consécutives. Il a lieu en principe le dimanche.',
    retenu: { repos_hebdo_h: 24 },
  },
  'art. 7': {
    texte:
      'Les travailleurs définis à l’article 2 conservent les droits consentis ' +
      'par décision unilatérale patronale, convention collective, contrat ' +
      'individuel de travail ou usage lorsque ces droits sont supérieurs à ' +
      'ceux que leur reconnaît le présent code.',
    retenu: { hierarchie: 'la norme supérieure ne peut pas être abaissée' },
  },
  'art. 122': {
    texte:
      'La convention collective peut prévoir, au profit des salariés, des ' +
      'dispositions plus favorables que celles des lois et règlements en ' +
      'vigueur. Elle ne peut déroger aux dispositions d’ordre public définies ' +
      'par ces lois et règlements.',
    retenu: { hierarchie: 'convention ≥ loi, jamais l’inverse' },
  },
})

/**
 * ⚠️ CE QUE CES TEXTES NE DISENT PAS — et qu'il ne faut pas leur faire dire.
 *
 *  · Aucun seuil JOURNALIER de déclenchement. L'art. 146 plafonne la journée
 *    à 12 h, il ne dit pas qu'au-delà de 8 h une heure est supplémentaire.
 *    Le décompte légal est HEBDOMADAIRE (« de la 41e à la 48e heure »).
 *    Un réglage `calculation_mode: 'daily'` est donc un choix d'entreprise,
 *    pas une obligation légale — et il faut le savoir avant de s'y fier.
 *  · Aucune limite d'heures supplémentaires par semaine. Les « 15 h/semaine »
 *    et « 75 h/trimestre » citées par plusieurs sources secondaires sont
 *    ivoiriennes (décret 96-203, abrogé) ou mal attribuées. Le droit béninois
 *    pose 240 h/an (art. 145), avec autorisation de l'inspecteur au-delà.
 *  · Aucun cumul nuit × dimanche. Le Code ne tranche pas la combinaison :
 *    c'est un `null` assumé, jamais un 0 %.
 */
export const LIMITES_BJ = Object.freeze({
  decompte_legal: 'hebdomadaire',
  seuil_journalier_legal: null,
  limite_hebdo_heures_sup: null,
  source_des_chiffres_ivoiriens:
    'décret ivoirien 2024-898 (15/50/75/100) et 96-203 abrogé (15 h/sem, 75 h)',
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
  PLANCHER_ABSENT: 'PLANCHER_ABSENT', // convention trouvée, mais plancher légal non établi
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
  citations = [],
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
    //  ⚠️ Les articles VERBATIM (voir CITATIONS_BJ). Un champ non déclaré
    //  ici serait silencieusement perdu : ce factory ne recopie que ce qu'il
    //  liste, et c'est voulu — un champ oublié doit être visible.
    citations: Object.freeze(citations),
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
  //
  // LE « CONFLIT » À 30 % N'EXISTAIT PAS (round 149). L'ancienne fiche
  // opposait deux lectures de l'article 147 : +35 % (PDF du ministère) et
  // +30 % (relecture de « La Nation »). Le texte primaire tranche :
  //
  //   · Loi 98-004, art. 147 — « rémunérées à un taux majoré fixé par voie de
  //     convention ou d'accord collectif et qui ne peut être inférieur aux
  //     pourcentages ci-après : 12 % de la 41e à la 48e heure ; 35 % au-delà
  //     de la 48e heure ; 50 % les dimanches et jours fériés ; nuit : 50 % en
  //     semaine, 100 % les dimanches et jours fériés. »
  //
  //   · Convention collective générale du 30/12/2005, art. 66 — texte lu
  //     intégralement, il RECOPIE la loi à l'identique : 12 %, 35 %, 50 %,
  //     nuit 50 % / 100 %, « décomptées par semaine », taux horaire =
  //     salaire mensuel / 173,33.
  //
  //   · Convention collective générale du 17/05/1974, art. 36 (abrogée par
  //     celle de 2005) — disait déjà 12 % / 35 % / 50 %.
  //
  // Trois textes, trois époques, le même chiffre. Le +30 % ne vient d'aucun
  // texte : c'était une coquille de presse. Il n'y avait donc pas d'ambiguïté
  // à refuser, mais une erreur à corriger.
  //
  // ⚠️ LA LOI N'IMPOSE PAS UN TARIF, ELLE IMPOSE UN PLANCHER. C'est pourquoi
  //    l'état est `PLANCHE_LEGAL` et non `VERIFIE` : le chiffre est le minimum
  //    certain, applicable même sans convention (art. 147), et une convention
  //    ne peut que l'élever.
  regle({
    pays: 'BJ',
    regime: REGIMES.LEGAL,
    champ: 'temps_plein_non_agricole',
    date_debut: '1998-01-27',
    etat: ETATS.PLANCHE_LEGAL,
    declenchement: { seuil_hebdo_h: 40, seuil_jour_h: 8 },
    montant: {
      paliers: [
        { jusqu_a_h: 48, majoration_pct: 12 },
        { jusqu_a_h: null, majoration_pct: 35 },
      ],
      //  Nuit en semaine : +50 % (art. 147 / CCT art. 66 b).
      nuit_pct: 50,
      plage_nuit: { debut_h: 21, fin_h: 5 },
      //  Dimanche / jour férié (jour) : +50 %. L'ancienne fiche portait `null`
      //  ici et 100 % sur `ferie_pct` — or l'art. 147 range ensemble « les
      //  dimanches et jours fériés » à 50 % le jour, et 100 % la NUIT. Les
      //  avoir inversés aurait payé un dimanche de jour au double du légal.
      dimanche_pct: 50,
      ferie_pct: 50,
      //  Nuit d'un dimanche ou d'un jour férié : +100 %.
      nuit_ferie_pct: 100,
      //  ⚠️ Le Code ne dit RIEN du cumul nuit × supplémentaire. La question
      //     se pose à la Côte d'Ivoire (« la majoration de l'heure de nuit est
      //     appliquée sur le montant déjà majoré ») ; au Bénin elle n'est pas
      //     tranchée. On ne l'invente pas : `null` = à décider, jamais « 0 ».
      cumul: null,
    },
    variantes: [
      {
        lecture: 'Loi 98-004, art. 147 (PDF du ministère du Travail)',
        au_dela_de_48_h_pct: 35,
        retenue: true,
      },
      {
        lecture: 'Convention collective générale 30/12/2005, art. 66',
        au_dela_de_48_h_pct: 35,
        retenue: true,
        note:
          'Texte lu intégralement : recopie la loi (12 / 35 / 50 / nuit 50-100), ' +
          'décompte par semaine, taux horaire = salaire mensuel / 173,33.',
      },
      {
        lecture: 'Convention collective générale 17/05/1974, art. 36',
        au_dela_de_48_h_pct: 35,
        retenue: true,
        note: 'Abrogée par celle de 2005 ; citée comme preuve de continuité.',
      },
      {
        lecture: 'La Nation, relecture de l’art. 147',
        au_dela_de_48_h_pct: 30,
        retenue: false,
        note:
          'Écartée : aucun texte ne porte 30 %, et les deux conventions ' +
          '(1974 et 2005) disent 35 %. Coquille de presse, pas une lecture.',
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
    citations: Object.freeze([
      'art. 142',
      'art. 145',
      'art. 146',
      'art. 147',
      'art. 154',
      'art. 156',
    ]),
    source_url:
      'https://www.travail.gouv.bj/download-data/docs/2411050055-881pdf.pdf',
    source_article:
      'Loi 98-004, art. 142 (40 h), 145 (contingent 240 h), 146 (12 h / 60 h), ' +
      '147 (majorations) ; attestés à l’identique par le PDF preprod du ' +
      'ministère et par la CCT 30/12/2005, art. 66',
    date_texte: '1998-01-27',
    commentaire:
      'PLANCHER LÉGAL, pas un tarif négocié. L’art. 147 fixe un minimum et ' +
      'délègue le taux à la convention ; la CCT 2005 recopie ce minimum à ' +
      'l’identique. Sans convention, c’est ce plancher qui s’applique. ' +
      'Une convention ne peut que l’élever.',
  }),

  // ── BÉNIN · EMPLOYÉS DE MAISON (BRANCHE) ─────────────────────────────────
  //  ⚠️ LE CAS QUI PROUVE QUE L'EXCEPTION EST LÉGALE — et qu'elle ne baisse
  //     jamais un taux, elle décale le SEUIL.
  //
  //  Arrêté n° 026/MFPTRA/DC/SGM/DT/SRT du 14 avril 1998 : la durée des
  //  employés de maison est fixée « par application du principe des
  //  équivalences à 200 heures par mois correspondant à un travail effectif
  //  mensuel de 173,33 heures, soit une durée hebdomadaire de 50 heures ».
  //
  //  Conséquence : chez eux, l'heure supplémentaire commence à la 51e heure,
  //  pas à la 41e. Les majorations sont IDENTIQUES (12 % / 35 % / 50 %, nuit
  //  50 % / 100 %) : c'est le déclenchement qui bouge.
  //
  //  C'est exactement pourquoi le modèle sépare `declenchement` de `montant`.
  //  Un moteur qui n'aurait qu'un taux par pays ne saurait pas exprimer ça.
  regle({
    pays: 'BJ',
    regime: REGIMES.CONVENTIONNEL,
    champ: 'employes_de_maison',
    date_debut: '1998-04-14',
    etat: ETATS.VERIFIE,
    //  50 h/semaine par équivalence, soit 8,66 h/jour ouvrable sur 6 jours.
    //  ⚠️ Pas de seuil journalier dans l'arrêté : `null`, jamais 8.
    declenchement: { seuil_hebdo_h: 50, seuil_jour_h: null },
    montant: {
      paliers: [
        { jusqu_a_h: 58, majoration_pct: 12 },
        { jusqu_a_h: null, majoration_pct: 35 },
      ],
      nuit_pct: 50,
      plage_nuit: { debut_h: 21, fin_h: 5 },
      dimanche_pct: 50,
      ferie_pct: 50,
      nuit_ferie_pct: 100,
      cumul: null,
    },
    alerte: {
      plafond_jour_h: null,
      plafond_semaine_h: 60,
      contingent_annuel_h: 240,
      contingent_est_un_plafond: false,
      autorisation_requise: true,
    },
    source_url:
      'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/arr-te-n-026-mfptra-dc-sgm-dt-srt-du-14-avril-1998-fixant-les-conditions-generales-d-emploi-des-employes-de-maison-en-republique-du-benin',
    source_article: 'Arrêté 026/MFPTRA/DC/SGM/DT/SRT du 14/04/1998',
    date_texte: '1998-04-14',
    commentaire:
      'Branche des employés de maison. Le SEUIL est décalé à 50 h par ' +
      'équivalence (200 h/mois pour 173,33 h effectives), les TAUX sont ' +
      'identiques à l’art. 147. Champ applicable seulement aux salariés ' +
      'concernés : à l’employeur de désigner ses salariés de maison.',
  }),

  regle({
    pays: 'BJ',
    regime: REGIMES.CONVENTIONNEL,
    champ: 'temps_plein_non_agricole',
    date_debut: '2005-12-30',
    etat: ETATS.VERIFIE,
    declenchement: { seuil_hebdo_h: 40, seuil_jour_h: 8 },
    montant: {
      paliers: [
        { jusqu_a_h: 48, majoration_pct: 12 },
        { jusqu_a_h: null, majoration_pct: 35 },
      ],
      nuit_pct: 50,
      plage_nuit: { debut_h: 21, fin_h: 5 },
      dimanche_pct: 50,
      ferie_pct: 50,
      nuit_ferie_pct: 100,
      cumul: null,
    },
    alerte: {
      plafond_jour_h: 12,
      plafond_semaine_h: 60,
      contingent_annuel_h: 240,
      contingent_est_un_plafond: false,
      autorisation_requise: true,
    },
    source_url: 'https://www.tagumjoel.com/wp-content/uploads/2020/02/benin-cct.pdf',
    source_article: 'Convention collective générale du 30/12/2005, art. 66',
    date_texte: '2005-12-30',
    commentaire:
      'TEXTE LU INTÉGRALEMENT (round 149). Art. 66 : « Les heures ' +
      'supplémentaires sont celles accomplies au-delà de la durée légale […] ' +
      '12 % de la 41e à la 48e heure ; 35 % au-delà de la 48e ; 50 % les ' +
      'dimanches et jours fériés ; nuit 50 % en semaine, 100 % dimanches et ' +
      'fériés. Les heures supplémentaires sont décomptées par semaine. » ' +
      'Taux horaire = salaire mensuel / 173,33. ' +
      'La convention ne majore donc RIEN par rapport à la loi : elle la ' +
      'recopie. Une convention de branche plus favorable reste possible.',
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
  if (!ETATS_UTILISABLES.includes(candidate.etat)) {
    return { regle: null, motif: MOTIFS_REFUS.NON_VALIDEE, candidats }
  }

  return { regle: candidate, motif: null, candidats }
}

/**
 * La règle à appliquer RÉELLEMENT, en tenant compte de la hiérarchie des
 * normes : le légal est un plancher, le conventionnel peut seulement mieux
 * faire, et le contrat encore mieux.
 *
 * ────────────────────────────────────────────────────────────────────────────
 *  POURQUOI CETTE FONCTION (round 149)
 *
 *  Le fichier ne savait dire qu'une chose : « la règle de ce pays », sans
 *  jamais comparer. Or trois textes peuvent coexister, et ils ne sont pas
 *  interchangeables — ils s'empilent :
 *
 *      loi 98-004, art. 147        → plancher, jamais franchi vers le bas
 *      convention de branche       → peut dépasser le plancher
 *      accord d'entreprise/contrat → peut dépasser la convention
 *
 *  L'art. 7 du Code le dit expressément : les droits consentis par
 *  convention, contrat ou usage sont conservés « lorsque ces droits sont
 *  SUPÉRIEURS à ceux que leur reconnaît le présent code ». Et l'art. 122 :
 *  la convention « peut prévoir des dispositions plus favorables […] elle ne
 *  peut déroger aux dispositions d'ordre public ».
 *
 *  ⚠️ CE QUE CETTE FONCTION NE FAIT PAS : elle ne choisit pas entre deux
 *     lectures d'une même norme. S'il y a deux règles utilisables au même
 *     niveau, elle refuse (`AMBIGUE`) plutôt que de deviner laquelle est la
 *     plus favorable — comparer deux textes contradictoires n'est pas un
 *     calcul, c'est une décision juridique.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * @returns {{ regle: object|null, motif: string|null, motifRefus: string|null,
 *             candidats: object[], surcharge: boolean, comparee: object|null }}
 *   `surcharge` vaut `true` quand la règle retenue n'est pas le plancher
 *   légal, c'est-à-dire quand une norme supérieure a joué.
 */
/** Fail-closed guard: a convention cannot be selected before its legal floor is known. */
export function refuserConventionSansPlancherLegal(legal, conventionnel) {
  if (legal?.regle || !conventionnel?.regle) return null
  return {
    ...legal,
    regle: null,
    motif: MOTIFS_REFUS.PLANCHER_ABSENT,
    motifRefus: 'La convention est identifiée, mais le plancher légal applicable n’est pas établi. Vérifiez le droit impératif avant tout calcul.',
    candidats: conventionnel.candidats || [conventionnel.regle],
    candidatConventionnel: conventionnel.regle,
    surcharge: false,
    comparee: null,
  }
}

export function regleApplicableAvecHierarchie({
  pays,
  paysEntreprise = pays,
  champ = 'temps_plein_non_agricole',
  date = null,
} = {}) {
  const juridiction = String(paysEntreprise || '').trim().toUpperCase()
  const legal = regleApplicable({ pays: juridiction, regime: REGIMES.LEGAL, champ, date })
  const conventionnel = regleApplicable({
    pays: juridiction,
    regime: REGIMES.CONVENTIONNEL,
    champ,
    date,
  })
  const avecContexte = (decision) => ({
    ...decision,
    paysEntreprise: juridiction || null,
    plancherLegal: legal.regle || null,
    candidatConventionnel: conventionnel.regle || decision.candidatConventionnel || null,
    limites: {
      legal: legal.regle?.alerte || null,
      conventionnelle: conventionnel.regle?.alerte || null,
    },
  })

  // 1. Deux lectures au même niveau : on refuse, on ne devine pas.
  if (legal.motif === MOTIFS_REFUS.AMBIGUE) return avecContexte({ ...legal, surcharge: false })
  if (conventionnel.motif === MOTIFS_REFUS.AMBIGUE) {
    return avecContexte({ ...conventionnel, surcharge: false })
  }

  const legalOk = Boolean(legal.regle)
  const convOk = Boolean(conventionnel.regle)

  // 2. Rien d'utilisable : on remonte le motif le plus parlant (le légal).
  if (!legalOk && !convOk) {
    return avecContexte({ ...legal, surcharge: false })
  }

  // 3. Une convention seule ne suffit jamais à établir le minimum légal.
  //    Sans plancher légal applicable (ou constat documenté qu'il n'en existe
  //    pas), on ne peut garantir que la convention ne passe pas sous une règle
  //    impérative inconnue. La règle conventionnelle reste consultable dans
  //    `candidats`, mais aucune valeur n'est autorisée au calcul.
  if (!legalOk && convOk) {
    return avecContexte(refuserConventionSansPlancherLegal(legal, conventionnel))
  }

  // 4. Seul le légal est utilisable : c'est le plancher qui s'applique.
  if (legalOk && !convOk) {
    return avecContexte({ ...legal, surcharge: false, comparee: null })
  }

  // 5. Les deux sont utilisables : la plus favorable au salarié l'emporte.
  //    On ne peut PAS simplement prendre la conventionnelle : elle pourrait
  //    être en dessous du plancher (convention signée avant la loi, ou
  //    erreur de transcription). On compare palier par palier.
  const plusFavorable = comparerMontants(legal.regle.montant, conventionnel.regle.montant)
  if (plusFavorable === 0) {
    // Égalité : on garde la conventionnelle, elle est plus spécifique au
    // secteur et c'est elle que l'employeur doit pouvoir citer.
    return avecContexte({ ...conventionnel, surcharge: true, comparee: legal.regle })
  }
  if (plusFavorable > 0) {
    return avecContexte({ ...conventionnel, surcharge: true, comparee: legal.regle })
  }
  return avecContexte({ ...legal, surcharge: false, comparee: conventionnel.regle })
}

/**
 * Compare deux blocs `montant` du point de vue du SALARIÉ.
 *
 * @returns {number} `1` si `a` est plus favorable, `-1` si `b` l'est, `0` à égalité.
 *
 * ⚠️ On ne compare PAS des totaux : une convention peut mieux payer la nuit
 *    et moins bien le dimanche. Le premier écart tranche ; à défaut d'écart,
 *    c'est l'égalité. On ne résout jamais un mélange en faisant une moyenne —
 *    ce serait inventer une règle que personne n'a écrite.
 */
export function comparerMontants(a, b) {
  if (!a) return b ? -1 : 0
  if (!b) return 1

  // Les paliers d'abord, dans l'ordre : le premier écart décide.
  const pa = Array.isArray(a.paliers) ? a.paliers : []
  const pb = Array.isArray(b.paliers) ? b.paliers : []
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const va = numberOrNull(pa[i]?.majoration_pct)
    const vb = numberOrNull(pb[i]?.majoration_pct)
    if (va === null && vb === null) continue
    if (va === null) return -1
    if (vb === null) return 1
    if (va !== vb) return va > vb ? 1 : -1
  }

  // Puis les taux spéciaux, un par un.
  const champs = ['nuit_pct', 'dimanche_pct', 'ferie_pct', 'nuit_ferie_pct']
  for (const cle of champs) {
    const va = numberOrNull(a[cle])
    const vb = numberOrNull(b[cle])
    if (va === null && vb === null) continue
    if (va === null) return -1
    if (vb === null) return 1
    if (va !== vb) return va > vb ? 1 : -1
  }

  return 0
}

/** Un nombre utilisable, ou `null`. Ne confond jamais `null` et `0`. */
function numberOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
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
    case MOTIFS_REFUS.PLANCHER_ABSENT:
      return `Une convention est référencée pour ${code}, mais le plancher légal applicable n’est pas établi. Aucun taux conventionnel n’est utilisable avant cette vérification.`
    case MOTIFS_REFUS.NON_VALIDEE:
    default:
      return `Règles de majoration non validées pour ce régime et cette période (${code || 'pays non renseigné'})${quand}.`
  }
}

/**
 * Ce qui MANQUE, nommé — pour l'écran d'administration.
 *
 * ⚠️ `messageRefus` dit pourquoi le calcul ne peut pas se faire ; cette
 *    fonction dit ce qu'il faut fournir. On ne s'en sert jamais pour calculer :
 *    seulement pour afficher une liste de tâches à un humain.
 */
export function manquesParPays(pays) {
  const code = String(pays || '').trim().toUpperCase()
  if (!code) return ['Rattacher l’entreprise à un pays.']

  const regles = reglesDuPays(code)
  if (regles.length === 0) {
    return [`Aucune règle enregistrée pour ${code} : établir la fiche.`]
  }

  const manques = []
  if (!regles.some((r) => ETATS_UTILISABLES.includes(r.etat))) {
    manques.push(
      `Aucune règle utilisable pour ${code} : la fiche est ` +
        `${[...new Set(regles.map((r) => r.etat))].join(' / ')}.`,
    )
  }
  if (!regles.some((r) => r.montant?.paliers?.length)) {
    manques.push('Les paliers de majoration ne sont pas établis.')
  }
  if (!regles.some((r) => numberOrNull(r.montant?.nuit_pct) !== null)) {
    manques.push('Le taux de nuit n’est pas établi.')
  }
  if (!regles.some((r) => numberOrNull(r.montant?.dimanche_pct) !== null)) {
    manques.push('Le taux du dimanche n’est pas établi.')
  }
  if (!regles.some((r) => r.alerte?.plafond_jour_h != null)) {
    manques.push('Le plafond journalier légal n’est pas établi.')
  }
  return manques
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

/**
 * Combien de pays par état — pour un écran de suivi, jamais pour un calcul.
 *
 * ⚠️ Un pays est compté dans son MEILLEUR état : un pays qui a une règle
 *    conventionnelle `VERIFIE` ET une règle légale `INCONNU` est utilisable,
 *    donc il ne doit pas être compté comme manquant.
 */
export function bilanParEtat() {
  const RANG = {
    [ETATS.VERIFIE]: 0,
    [ETATS.PLANCHE_LEGAL]: 1,
    [ETATS.A_CONFIRMER]: 2,
    [ETATS.CONFLIT]: 3,
    [ETATS.INCONNU]: 4,
  }
  const meilleur = new Map()
  for (const r of REGLES) {
    const actuel = meilleur.get(r.pays)
    if (actuel === undefined || RANG[r.etat] < RANG[actuel]) {
      meilleur.set(r.pays, r.etat)
    }
  }
  const compte = {
    total: meilleur.size,
    VERIFIE: 0,
    PLANCHE_LEGAL: 0,
    A_CONFIRMER: 0,
    CONFLIT: 0,
    INCONNU: 0,
    exploitables: 0,
  }
  for (const etat of meilleur.values()) {
    compte[etat] += 1
    if (ETATS_UTILISABLES.includes(etat)) compte.exploitables += 1
  }
  return compte
}
