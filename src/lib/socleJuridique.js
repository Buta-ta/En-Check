/**
 * L'ÉPINE DORSALE JURIDIQUE — le socle commun à TOUS les pays
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * DÉCISION DU FONDATEUR (round 153) :
 *   « Il faut construire une architecture, et chaque pays aura un peu sa propre
 *     forme (ses spécificités) dans cette architecture là tout en suivant les
 *     règles de base établies pour tout le monde. »
 *
 * ⚠️ CE FICHIER NE CONTIENT AUCUN PAYS. AUCUN ARTICLE. AUCUN CHIFFRE.
 *
 *   C'est sa raison d'être. Il porte ce qui est vrai au Bénin, au Congo, au
 *   Cameroun et ailleurs — et RIEN d'autre. Si une ligne de ce fichier devait
 *   être modifiée pour ajouter un pays, c'est que la ligne n'avait pas sa
 *   place ici.
 *
 *   Le test `architecturePays.test.js` vérifie exactement cela : aucun code
 *   pays, aucun numéro de loi, aucun montant dans le socle.
 *
 * ⚠️ LA DISTINCTION QUI A MANQUÉ AU ROUND 152
 *
 *   J'avais construit un MOULE : 5 colonnes d'en-tête, 13 par travailleur, pour
 *   la déclaration CNSS. Le Congo aurait dû s'y couler. C'est faux — ses
 *   cotisations ne s'appellent même pas CNSS.
 *
 *   La bonne architecture sépare DEUX choses :
 *
 *     1. LE SOCLE dit COMMENT on prouve ce qu'on déclare (ce fichier).
 *        Un texte a un niveau de preuve. Une autorité a une portée. Une
 *        obligation a un déclencheur et des destinataires.
 *
 *     2. LE PAYS dit QUOI déclarer et SOUS QUELLE FORME (src/data/pays/*.js).
 *        Combien de colonnes, lesquelles, dans quel ordre, pour quel organisme.
 *        Le socle ne présume rien de cette forme.
 */

// ═══════════════════════════════════════════════════════════════════════════
// 1. CE QU'ON A RÉELLEMENT FAIT DU TEXTE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Le niveau de preuve d'une source. Du plus fort au plus faible.
 *
 * ⚠️ C'est un FAIT SUR LE TRAVAIL DE RECHERCHE, pas une appréciation.
 *    « LU » veut dire : le texte a été ouvert et lu. Pas « le texte est
 *    connu », pas « tout le monde le cite ».
 */
export const PREUVE = Object.freeze({
  /** Le texte a été lu, article par article, dans une source qui le reproduit. */
  LU: 'LU',
  /** Quelques articles ont été lus, pas le reste du texte. */
  LU_PARTIELLEMENT: 'LU_PARTIELLEMENT',
  /** Seul un résumé d'une base officielle a été consulté. */
  RESUME_SEULEMENT: 'RESUME_SEULEMENT',
  /** L'existence du texte est certaine, son contenu n'a jamais été vu. */
  NON_LU: 'NON_LU',
})

/** Les deux seuls niveaux qui autorisent à énoncer une règle. */
export const PREUVES_UTILISABLES = Object.freeze([
  PREUVE.LU,
  PREUVE.LU_PARTIELLEMENT,
])

// ═══════════════════════════════════════════════════════════════════════════
// 2. DE QUELLE AUTORITÉ VIENT LA RÈGLE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * La nature d'un texte. Commun à tous les droits.
 *
 * ⚠️ `PRATIQUE_ORGANISME` n'est ni une loi ni un décret. C'est ce que fait
 *    l'organisme — utile, mais qui peut changer sans texte. La confondre avec
 *    une règle de droit est une erreur de qualification, pas une imprécision.
 */
export const NATURE = Object.freeze({
  LOI: 'LOI',
  DECRET: 'DECRET',
  ARRETE: 'ARRETE',
  CONVENTION: 'CONVENTION',
  /**
   * Un acte d'une organisation régionale, directement applicable dans l'État.
   *
   * ⚠️ Ce n'est NI une loi nationale, NI un décret : il n'est pas pris par
   *    l'État, il s'impose à lui. Le confondre avec une loi nationale ferait
   *    croire qu'un État peut le modifier seul — et c'est faux.
   *
   *    ⚠️ Et il ne couvre QUE ce que l'organisation a reçu mandat de régler :
   *       le droit des affaires n'est pas le droit du travail. Un acte de
   *       cette nature ne fonde jamais une règle d'embauche, de salaire ou de
   *       congé — seulement ce qu'il dit vraiment.
   */
  SUPRANATIONAL: 'SUPRANATIONAL',
  PRATIQUE_ORGANISME: 'PRATIQUE_ORGANISME',
})

/**
 * La portée d'une autorité, en droit du travail.
 *
 * ⚠️ Le principe de faveur (une convention peut faire MIEUX que la loi, jamais
 *    MOINS) est commun aux droits francophones d'Afrique de l'Ouest et
 *    centrale. C'est du socle, pas du droit national.
 */
export const AUTORITE = Object.freeze({
  [NATURE.SUPRANATIONAL]: {
    libelle: 'Acte supranational',
    /**
     * ⚠️ PORTÉE VIDE, ET C'EST VOULU. Un acte de cette nature ne dit pas
     *    « opposable à tous » : il ne dit RIEN du contrat de travail. Sa portée
     *    dépend entièrement de la matière qu'il couvre — et c'est la fiche pays
     *    qui la décrit, pas le socle. Mettre ici « s'applique à tous » serait
     *    exact pour une procédure de saisie et faux pour un congé.
     */
    portee: '',
    /**
     * ⚠️ RANG 0, AVANT LA LOI — et ce n'est pas un détail de classement.
     *    L'acte s'applique « nonobstant toute disposition contraire de droit
     *    interne, antérieure ou postérieure ». Une loi béninoise qui dirait le
     *    contraire ne l'emporterait pas. C'est la seule autorité de cette table
     *    qui prime sur une loi nationale.
     */
    rang: 0,
  },
  [NATURE.LOI]: {
    libelle: 'Loi',
    portee: 'Opposable à tous. Ne peut être écartée par aucune convention.',
    rang: 1,
  },
  [NATURE.DECRET]: {
    libelle: 'Décret',
    portee: "Pris en application d'une loi. Opposable à tous.",
    rang: 2,
  },
  [NATURE.ARRETE]: {
    libelle: 'Arrêté',
    portee: "Pris en application d'une loi ou d'un décret. Opposable à tous.",
    rang: 2,
  },
  [NATURE.CONVENTION]: {
    libelle: 'Convention collective',
    portee:
      "Ne s'applique qu'aux entreprises dans son champ. Peut faire PLUS favorable "
      + 'que la loi, jamais moins.',
    rang: 3,
  },
  [NATURE.PRATIQUE_ORGANISME]: {
    libelle: "Pratique de l'organisme",
    portee:
      "Ni loi ni décret : c'est le format ou le délai qu'applique l'organisme. "
      + 'Il peut changer sans texte. À suivre en pratique, à ne pas citer comme règle de droit.',
    rang: 4,
  },
})

// ═══════════════════════════════════════════════════════════════════════════
// 3. LES TROIS NIVEAUX DE RÈGLE, ET CE QU'EN FAIT LE PRODUIT
// ═══════════════════════════════════════════════════════════════════════════

export const NIVEAU_REGLE = Object.freeze({
  LEGAL: 'LEGAL',
  CONVENTIONNEL: 'CONVENTIONNEL',
  ABSENT: 'ABSENT',
})

/**
 * La doctrine du round 152, en une table.
 *
 * ⚠️ Le niveau ABSENT est le plus important : il n'existait pas avant. Quand
 *    aucun texte ne fixe la règle, le produit n'invente pas et ne bloque pas.
 *    Il informe, et laisse l'entreprise fixer sa règle — en la traçant.
 */
export const CONDUITE = Object.freeze({
  [NIVEAU_REGLE.LEGAL]: {
    controle: true,
    bloque: true,
    message: 'Règle légale : En-Check contrôle et bloque en cas d\'écart.',
  },
  [NIVEAU_REGLE.CONVENTIONNEL]: {
    controle: true,
    bloque: true,
    message:
      'Règle conventionnelle (et non légale) : En-Check l\'applique et le dit. '
      + 'Elle peut être plus favorable que la loi, jamais moins.',
  },
  [NIVEAU_REGLE.ABSENT]: {
    controle: false,
    bloque: false,
    message:
      'Aucun texte légal ne fixe cette règle. En-Check n\'en invente pas : '
      + 'l\'entreprise fixe la sienne, et elle est enregistrée avec son auteur et sa date.',
  },
})

/** L'état d'avancement d'un domaine de règles pour un pays. */
export const ETAT_PAYS = Object.freeze({
  /** Le texte est lu et fixe la valeur. Calcul autorisé. */
  PROUVE: 'PROUVE',
  /** Le texte fixe un MINIMUM, pas un tarif. Calcul autorisé, au plancher. */
  PLANCHER_LEGAL: 'PLANCHER_LEGAL',
  /** Le texte existe, la valeur est douteuse. Refus. */
  A_CONFIRMER: 'A_CONFIRMER',
  /** Deux lectures s'opposent. Refus. */
  CONFLIT: 'CONFLIT',
  /** Rien. Refus, et on dit ce qu'il faut fournir. */
  INCONNU: 'INCONNU',
})

export const ETATS_UTILISABLES = Object.freeze([ETAT_PAYS.PROUVE, ETAT_PAYS.PLANCHER_LEGAL])

/**
 * La liste des domaines qu'un pays peut — doit — renseigner.
 *
 * ⚠️ Un domaine ABSENT du pays n'est pas « pas de règle » : c'est « on ne sait
 *    pas encore ». La distinction est faite par `etat: INCONNU`, jamais par
 *    l'absence de la clé. Une clé manquante est un défaut de la fiche, pas une
 *    information sur le droit.
 */
export const DOMAINES_OBLIGATION = Object.freeze([
  'temps_travail',
  'heures_supplementaires',
  'conges',
  'registre_employeur',
  'declaration_sociale',
  'accident_travail',
  'bulletin_paie',
  'retenue_sur_salaire',
  'jeunes_travailleurs',
  'travail_nuit',
  'femmes_enceintes',
  'rupture_contrat',
  'representation_syndicale',
  /*  🚧 ROUND 188 — LE DOMAINE AJOUTÉ AU ROUND 187, ET QU'ON AVAIT OUBLIÉ ICI.
      ⚠️ `paiement_salaire` a été déclaré dans `bj.js` sans être inscrit au
         socle. Conséquence silencieuse : `domainesManquants` ne le voyait pas,
         `comparerPays` l'ignorait, et `couverturePays` comptait « 13 domaines »
         pour une fiche qui en porte 14. Un domaine hors socle n'est pas un
         domaine en plus : c'est un domaine que l'architecture ne surveille pas.
      ⚠️ L'ordre suit celui du Code du travail : après le salaire vient sa
         retenue, le contrat, puis la représentation. */
  'paiement_salaire',
  /*  🚧 ROUND 188 — LE CONTRAT DE TRAVAIL, PAR EMPLOYÉ.
      ⚠️ POURQUOI CE DOMAINE ENTRE MAINTENANT.
         Le produit stockait déjà `contract_type` (CDI/CDD/Stage/Intérim/
         Apprentissage/Freelance), `hire_date` et `contract_end_date` — sans
         AUCUNE règle derrière. Même défaut que `preferred_payment_day` avant
         le round 187 et que `daily_threshold` avant le 185 : une donnée qu'on
         saisit et que rien ne confronte au droit.
      ⚠️ C'EST LE DOMAINE DONT DÉPEND LE SEUIL HEURES SUP.
         Un temps partiel à 20 h/semaine ne produit pas d'heures
         supplémentaires à 20 h : il produit des heures COMPLÉMENTAIRES. Sans
         le contrat, le produit applique 40 h à tout le monde et se tait.
      ⚠️ Il précède `rupture_contrat` dans l'ordre : on ne rompt pas ce qui
         n'a pas été conclu. */
  'contrat_travail',
])

// ═══════════════════════════════════════════════════════════════════════════
// 4. LES TYPES DE CHAMP — ce qu'une forme peut demander
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Un champ de formulaire ou de fichier. Commun à tous les pays.
 *
 * ⚠️ `requis: false` NE VEUT PAS DIRE « facultatif ». Cela veut dire :
 *    le pays ne l'exige pas. L'utilisateur peut le laisser vide, et le produit
 *    ne le signalera pas comme manquant.
 */
export const TYPES_CHAMP = Object.freeze({
  TEXTE: 'texte',
  NOMBRE: 'nombre',
  MONTANT: 'montant',
  DATE: 'date',
  DATE_HEURE: 'date_heure',
  CHOIX: 'choix',
  BOOLEEN: 'booleen',
})

// ═══════════════════════════════════════════════════════════════════════════
// 5. LES FORMES DE DÉCLARATION — le vocabulaire, pas le contenu
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Les trois formes qu'une déclaration périodique peut prendre.
 *
 * ⚠️ CE SONT DES FORMES GÉNÉRIQUES. Aucune ne dit combien de colonnes, ni
 *    lesquelles. Le Bénin choisit `FICHIER_TABULAIRE` : il déclarera ensuite
 *    5 colonnes d'en-tête et 13 par travailleur. Le Congo pourra choisir
 *    `FORMULAIRE` et un autre nombre de champs. L'architecture ne les juge pas.
 */
export const FORME_DECLARATION = Object.freeze({
  /** Un fichier au format fixe, avec des colonnes numérotées. */
  FICHIER_TABULAIRE: 'FICHIER_TABULAIRE',
  /** Un formulaire à champs nommés, déposé en ligne. */
  FORMULAIRE: 'FORMULAIRE',
  /** Un état libre, signé, sans format imposé. */
  DOCUMENT_LIBRE: 'DOCUMENT_LIBRE',
})

/**
 * La périodicité possible d'une obligation.
 *
 * ⚠️ Volontairement des constantes et pas des nombres : « tous les 3 mois » et
 *    « trimestriel » ne se comparent pas de la même façon selon qu'on compte
 *    en jours ou en mois. Le pays dit lequel ; le calcul le respecte.
 */
export const PERIODICITE = Object.freeze({
  MENSUEL: 'MENSUEL',
  TRIMESTRIEL: 'TRIMESTRIEL',
  ANNUEL: 'ANNUEL',
  EVENEMENTIEL: 'EVENEMENTIEL',
})

/**
 * Le déclencheur d'une obligation.
 *
 * ⚠️ Un délai n'a de sens que par rapport à un déclencheur. « 48 heures » ne
 *    dit rien tant qu'on ne dit pas : 48 heures À PARTIR DE QUOI. L'erreur est
 *    classique et coûteuse — un accident du travail se déclare à partir de
 *    l'INFORMATION de l'employeur, pas de l'accident.
 */
export const DECLENCHEUR = Object.freeze({
  EVENEMENT: 'EVENEMENT',
  PERIODE_ECOULEE: 'PERIODE_ECOULEE',
  EMBAUCHE: 'EMBAUCHE',
  DEPART: 'DEPART',
  SANS_OBJET: 'SANS_OBJET',
})

// ═══════════════════════════════════════════════════════════════════════════
// 6. LES FONCTIONS DU SOCLE — elles ne connaissent aucun pays
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Le délai exprimé dans l'unité la plus petite, pour comparer sans ambiguïté.
 *
 * ⚠️ On ne convertit JAMAIS un mois en jours ici. Un mois de 30 jours et un
 *    mois calendaire ne sont pas la même chose, et les confondre décalerait une
 *    échéance. Les mois restent des mois ; `null` dit « non comparable en heures ».
 *
 * @returns {number|null} des heures, ou null si l'unité n'est pas convertible
 */
export function delaiEnHeures(delai) {
  if (!delai || typeof delai.valeur !== 'number') return null
  switch (delai.unite) {
    case 'heures': return delai.valeur
    case 'jours': return delai.valeur * 24
    case 'semaines': return delai.valeur * 24 * 7
    // Un mois n'est pas un nombre de jours. Ni une année.
    case 'mois':
    case 'annees':
    default:
      return null
  }
}

/**
 * Ce délai est-il exprimable en heures — donc comparable à un chronomètre ?
 *
 * ⚠️ C'est la question qui distingue « 48 heures » (une urgence) de « 3 mois »
 *    (une échéance). Les traiter pareil serait pratique et faux.
 */
export function delaiEstUrgent(delai) {
  return delaiEnHeures(delai) !== null
}

/**
 * Une source peut-elle fonder une règle ?
 *
 * ⚠️ C'est LE verrou. Il refuse tout ce qui n'a pas été lu. Il est ici, dans le
 *    socle, pour que tous les pays héritent du même — et pas d'une version
 *    assouplie par commodité.
 *
 * @returns {{ok:boolean, motif?:string}}
 */
export function sourceFondeRegle(src) {
  if (!src) return { ok: false, motif: 'Aucune source fournie.' }

  /*  ⚠️ UN TEXTE ABROGÉ NE FONDE RIEN, MÊME PARFAITEMENT LU.
   *
   *    Trouvé au round 159, et pas par le code : par le site du ministère. Un
   *    arrêté qu'on venait d'enregistrer comme LU a vu ses articles 4 à 6
   *    REMPLACÉS par un arrêté plus récent. Le socle le déclarait pourtant
   *    « propre à fonder une règle », parce qu'il ne regardait que le niveau de
   *    preuve.
   *
   *    C'est le pire des deux mondes : un texte LU, donc crédible, dont une
   *    partie n'est plus du droit. Citer ces articles ferait interdire à une
   *    femme un travail que la loi l'autorise à faire.
   *
   *    ⚠️ `abroge_par` ne rend pas la source inutilisable : elle reste citable
   *       pour les articles NON remplacés. C'est le détail de ce qui est abrogé
   *       qui compte, et c'est à l'appelant de ne pas citer les articles
   *       listés dans `articles_remplaces`.
   *
   *    ⚠️ ET LE SOCLE N'A PAS À CONNAÎTRE CE TEXTE. Aucun numéro, aucun
   *       article, aucun code pays ici : il lit un CHAMP, pas une loi. Un
   *       commentaire qui cite le texte ferait de ce fichier une exception de
   *       plus — et le test d'architecture l'attrape, à juste titre. */
  if (src.abroge_par || src.abroge) {
    const remplaces = src.abroge_par?.articles_remplaces
    //  ⚠️ Deux formes, et les deux sont vraies : une LISTE d'articles quand
    //     l'abrogation est partielle, la chaîne 'TOUS' quand l'article abrogatif
    //     emporte le texte entier. C'est le texte qui tranche, pas le produit.
    const estTotale = remplaces === 'TOUS'
    const liste = Array.isArray(remplaces) ? remplaces : []
    let quoi
    if (estTotale) quoi = 'Il est abrogé EN ENTIER : il ne peut plus fonder aucune règle.'
    else if (liste.length) quoi = `Ses articles ${liste.join(', ')} ne sont plus du droit applicable.`
    else quoi = 'Il ne peut plus fonder aucune règle.'
    return {
      ok: false,
      motif:
        `Le texte « ${src.reference || 'sans référence'} » est ABROGÉ`
        + (src.abroge_par?.reference ? ` par « ${src.abroge_par.reference} »` : '')
        + '. ' + quoi
        + " Un texte abrogé peut être SIGNALÉ à l'utilisateur, jamais invoqué "
        + 'comme règle en vigueur.',
    }
  }

  if (!PREUVES_UTILISABLES.includes(src.preuve)) {
    return {
      ok: false,
      motif:
        `Le texte « ${src.reference || 'sans référence'} » n'a pas été lu `
        + `(niveau : ${src.preuve || 'inconnu'}). `
        + "Il peut être SIGNALÉ à l'utilisateur, jamais invoqué comme règle.",
    }
  }
  return { ok: true }
}

/**
 * Le vocabulaire de comparaison de deux règles, pour la hiérarchie.
 *
 * ⚠️ Une convention ne peut jamais être MOINS favorable que la loi. Mais
 *    « moins favorable » dépend du sens : un taux de majoration plus bas est
 *    moins favorable, un délai de repos plus court aussi. Le socle ne tranche
 *    pas : il nomme les trois cas, et laisse la fiche pays dire le sens.
 */
export const SENS_FAVEUR = Object.freeze({
  /** Plus grand = plus favorable (taux de majoration, jours de congé). */
  PLUS_GRAND: 'PLUS_GRAND',
  /** Plus petit = plus favorable (délai de prévenance, durée maximale). */
  PLUS_PETIT: 'PLUS_PETIT',
})

/**
 * Compare une valeur conventionnelle à un plancher légal.
 *
 * @returns {'FAVORABLE'|'INFERIEUR_AU_PLANCHER'|'EGAL'|'NON_COMPARABLE'}
 */
export function comparerAuPlancher(valeur, plancher, sens = SENS_FAVEUR.PLUS_GRAND) {
  if (typeof valeur !== 'number' || typeof plancher !== 'number') return 'NON_COMPARABLE'
  if (valeur === plancher) return 'EGAL'
  if (sens === SENS_FAVEUR.PLUS_GRAND) {
    return valeur > plancher ? 'FAVORABLE' : 'INFERIEUR_AU_PLANCHER'
  }
  return valeur < plancher ? 'FAVORABLE' : 'INFERIEUR_AU_PLANCHER'
}

// ═══════════════════════════════════════════════════════════════════════════
// 7. VALIDER UNE FICHE PAYS — le contrôle que chaque pays doit passer
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Une obligation déclarée par un pays est-elle complète et cohérente ?
 *
 * ⚠️ Ce n'est pas un contrôle de VÉRACITÉ — le socle ne peut pas savoir si un
 *    article existe. C'est un contrôle de FORME : chaque obligation a un nom,
 *    une autorité, une source qualifiée, et un déclencheur qui a un sens.
 *
 *    Un pays peut mentir et passer ce contrôle. C'est `sourceFondeRegle` qui
 *    l'empêche — et un humain qui relit le texte.
 *
 * @returns {{ok:boolean, manques:string[]}}
 */
export function validerObligation(obligation = {}) {
  const manques = []

  if (!obligation.cle) manques.push('La clé d\'obligation est absente.')
  if (!obligation.libelle) manques.push(`Obligation « ${obligation.cle || '?'} » : libellé absent.`)
  if (!obligation.autorite || !AUTORITE[obligation.autorite]) {
    manques.push(`Obligation « ${obligation.cle || '?'} » : autorité absente ou inconnue.`)
  }

  // ⚠️ Une obligation INCONNUE n'a, par définition, aucune source lue. Exiger
  //    une source l'y forcerait à mentir — et c'est exactement ce qu'on veut
  //    éviter. En revanche, dès qu'elle prétend être autre chose qu'INCONNU,
  //    il lui faut un texte.
  const estInconnue = obligation.etat === 'INCONNU'
  if (!Array.isArray(obligation.sources) || obligation.sources.length === 0) {
    if (!estInconnue) {
      manques.push(`Obligation « ${obligation.cle || '?'} » : aucune source citée.`)
    }
  } else {
    for (const src of obligation.sources) {
      //  ⚠️ Deux formes coexistent, et c'est voulu :
      //    · une CHAÎNE est une clé, résolue contre `fiche.sources` ;
      //    · un OBJET est une source déjà résolue (ou citée en ligne).
      //  Exiger `reference` et `preuve` sur une clé rejetait TOUTES les fiches
      //  bien formées — le test l'a montré sur le Bénin comme sur le Congo.
      if (typeof src === 'string') {
        if (src.trim() === '') {
          manques.push(`Obligation « ${obligation.cle} » : clé de source vide.`)
        }
        continue
      }
      if (!src || !src.reference) {
        manques.push(`Obligation « ${obligation.cle} » : une source sans référence.`)
      }
      if (!src || !src.preuve) {
        manques.push(`Obligation « ${obligation.cle} » : une source sans niveau de preuve.`)
      }
    }
  }

  // Un délai exige un déclencheur. Un délai sans point de départ n'en est pas un.
  if (obligation.delai) {
    const d = obligation.delai
    if (typeof d.valeur !== 'number' || d.valeur <= 0) {
      manques.push(`Obligation « ${obligation.cle} » : délai sans valeur positive.`)
    }
    if (!['heures', 'jours', 'semaines', 'mois', 'annees'].includes(d.unite)) {
      manques.push(`Obligation « ${obligation.cle} » : unité de délai inconnue (${d.unite}).`)
    }
    if (!d.depuis || d.depuis === DECLENCHEUR.SANS_OBJET) {
      manques.push(
        `Obligation « ${obligation.cle} » : un délai sans déclencheur ne dit rien. `
        + '« 48 heures » à partir de quoi ?',
      )
    }
  }

  // Une déclaration a des destinataires. Sans eux, on ne sait pas à qui on
  // l'adresse — et une déclaration partielle est un manquement.
  //  ⚠️ `forme` est un OBJET. Comparer l'objet à une chaîne est TOUJOURS vrai :
  //  cette ligne exigeait un destinataire même pour un document libre, et le
  //  test l'a attrapée. C'est `forme.type` qu'il faut comparer.
  if (obligation.forme && obligation.forme.type !== FORME_DECLARATION.DOCUMENT_LIBRE) {
    if (!Array.isArray(obligation.destinataires) || obligation.destinataires.length === 0) {
      manques.push(`Obligation « ${obligation.cle} » : aucun destinataire déclaré.`)
    }
  }

  return { ok: manques.length === 0, manques }
}

/**
 * Valide une fiche pays entière.
 *
 * ⚠️ On ne vérifie PAS que tous les domaines sont renseignés. Un pays neuf doit
 *    pouvoir dire « je ne sais pas » — c'est même l'état correct du Congo
 *    aujourd'hui. Ce qu'on exige, c'est qu'un domaine renseigné soit COHÉRENT.
 */
export function validerFichePays(fiche = {}) {
  const manques = []

  if (!fiche.pays || !/^[A-Z]{2}$/.test(String(fiche.pays))) {
    manques.push('Code pays absent ou invalide : deux lettres majuscules attendues.')
  }
  if (!fiche.nom) manques.push('Nom du pays absent.')
  if (!fiche.devise) manques.push('Devise absente : sans elle, aucun montant n\'est interprétable.')

  const obligations = Array.isArray(fiche.obligations) ? fiche.obligations : []
  const sourcesConnues = new Set((fiche.sources || []).map(s => s.cle))
  const cles = new Set()

  for (const o of obligations) {
    if (o.cle && cles.has(o.cle)) {
      manques.push(`Obligation « ${o.cle} » déclarée deux fois : laquelle fait foi ?`)
    }
    if (o.cle) cles.add(o.cle)
    manques.push(...validerObligation(o).manques)

    //  ⚠️ Une clé de source qui ne résout rien est une citation sans preuve.
    //  C'est exactement le défaut qu'on veut voir, pas un détail de forme.
    for (const src of o.sources || []) {
      if (typeof src === 'string' && !sourcesConnues.has(src)) {
        manques.push(
          `Obligation « ${o.cle} » : la source « ${src} » n'existe pas dans la fiche.`,
        )
      }
    }
  }

  return { ok: manques.length === 0, manques }
}

/**
 * Les domaines qu'un pays n'a PAS encore renseignés.
 *
 * ⚠️ C'est une liste de travail, pas un reproche. Le Congo doit afficher
 *    dix domaines manquants — et c'est correct : il n'a été ni étudié ni lu.
 */
export function domainesManquants(fiche = {}) {
  const declares = new Set((fiche.obligations || []).map(o => o.domaine).filter(Boolean))
  return DOMAINES_OBLIGATION.filter(d => !declares.has(d))
}

/**
 * Peut-on se servir de cette obligation pour contrôler une saisie ?
 *
 * ⚠️ Non tant que sa source n'a pas été lue, et non tant que son état n'est pas
 *    utilisable. C'est la même règle pour tous les pays — elle n'est pas
 *    négociable pays par pays, sinon elle ne serait pas un socle.
 */
export function obligationOpposable(obligation = {}) {
  if (!ETATS_UTILISABLES.includes(obligation.etat)) {
    return {
      ok: false,
      motif: `État « ${obligation.etat || 'INCONNU'} » : l'obligation ne peut pas fonder un contrôle.`,
    }
  }
  const sources = obligation.sources || []
  if (sources.length === 0) {
    return { ok: false, motif: 'Aucune source : une obligation sans texte n\'est pas opposable.' }
  }
  const lues = sources.filter(s => sourceFondeRegle(s).ok)
  if (lues.length === 0) {
    return {
      ok: false,
      motif: 'Aucune source lue : l\'obligation peut être affichée, pas invoquée.',
    }
  }
  return { ok: true, sources_utilisables: lues }
}
