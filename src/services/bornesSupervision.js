// ═══════════════════════════════════════════════════════════════════════════
// 📟 LES BORNES DE POINTAGE — ce que le serveur sait, et ce qu'il ignore
//
// Le brief de l'app de pointage demande un écran de SUPERVISION : une ligne
// par tablette, son état, sa fraîcheur. Le serveur est prêt — la fonction
// `encheck_bornes_etat(p_enterprise_id)` rend tout ce qu'il faut.
//
// ⚠️ CE QUE LA FONCTION NE DIT PAS, ET QU'IL FAUT DÉDUIRE — PRUDEMMENT.
//   Elle ne rend pas de champ « état ». Elle rend deux dates : `revoque_le`
//   et `expire_le`. Une borne est :
//     · RÉVOQUÉE si `revoque_le` est renseigné — et cela prime sur tout :
//       une borne révoquée ne redevient pas active en renouvelant un bail ;
//     · EXPIRÉE si `expire_le` est dépassé (et non révoquée) ;
//     · ACTIVE sinon.
//   Une date ILLISIBLE n'est pas une date passée : on la déclare « inconnue »
//   au lieu de condamner la borne. Même règle que partout ailleurs ici : une
//   donnée vide ne se suppose jamais.
//
// ⚠️ « EN LIGNE » NE SE RECALCULE PAS.
//   Le serveur compare `dernier_heartbeat` à `now() - 5 minutes` — c'est LUI
//   qui a l'heure juste et le seuil officiel. Recalculer ici, avec l'horloge
//   du navigateur, donnerait un autre vert le même jour sur deux postes.
//   On lit `en_ligne` tel quel, et on n'affiche jamais d'heure de heartbeat
//   à côté : ce serait une seconde vérité.
//
// ⚠️ AUCUN SECRET NI EMPREINTE NE SORT D'ICI.
//   La fonction ne les rend pas ; ce module n'en cherche pas. C'est un
//   contrat de l'écran, et un test le vérifie sur la liste des champs lus.
// ═══════════════════════════════════════════════════════════════════════════

/** Le seuil annoncé par le serveur, en minutes — pour le dire, pas pour calculer. */
export const SEUIL_EN_LIGNE_MIN = 5

/** Moins de 24 h avant la fin du bail : c'est une alerte, pas une information. */
export const SEUIL_BAIL_PROCHE_MS = 24 * 3600 * 1000

export const ETATS = {
  REVOQUEE: 'revoquee',
  EXPIREE: 'expiree',
  ACTIVE: 'active',
  INCONNUE: 'inconnue',
}

/**
 * UN IDENTIFIANT COURT. Un UUID de 36 caractères dans un tableau ne se
 * compare pas à l'œil : il pousse la ligne sur trois et personne ne le lit.
 */
export function abreger(identifiant) {
  const valeur = String(identifiant ?? '').trim()
  if (!valeur) return '—'
  return valeur.length <= 12 ? valeur : `${valeur.slice(0, 8)}…`
}

/** Un champ vide, ou seulement des espaces, vaut `null` — jamais `''`. */
const texte = (v) => {
  const s = String(v ?? '').trim()
  return s || null
}

/** Une date lisible, ou `null`. Une chaîne vide n'est pas le 1er janvier 1970. */
export function instant(valeur) {
  if (!valeur) return null
  const date = new Date(valeur)
  const ms = date.getTime()
  return Number.isFinite(ms) ? date : null
}

/**
 * L'ÉTAT D'UNE BORNE, d'après ses deux dates et l'instant présent.
 *
 * @param {{revoque_le?:string|null, expire_le?:string|null}} borne
 * @param {Date} [maintenant]
 * @returns {{
 *   etat:string,
 *   mot:string,
 *   revoquee:boolean, expiree:boolean,
 *   bailBientotFini:boolean,
 *   finDuBail:Date|null, finDuBailInconnue:boolean
 * }}
 */
export function etatDeLaBorne(borne, maintenant = new Date()) {
  const revoque = instant(borne?.revoque_le)
  const expire = instant(borne?.expire_le)
  const reference = instant(maintenant) || new Date()

  //  Une date fournie mais illisible : on ne peut pas décider. On le dit.
  const finDuBailInconnue = Boolean(borne?.expire_le) && !expire

  if (revoque) {
    return {
      etat: ETATS.REVOQUEE,
      mot: 'Révoquée',
      revoquee: true,
      expiree: false,
      bailBientotFini: false,
      finDuBail: expire,
      finDuBailInconnue,
    }
  }

  if (!expire) {
    //  Pas de fin de bail du tout : la borne est active, mais le bail est
    //  inconnu — on ne prétend pas qu'il est valable pour toujours.
    return {
      etat: ETATS.INCONNUE,
      mot: 'Active — fin de bail inconnue',
      revoquee: false,
      expiree: false,
      bailBientotFini: false,
      finDuBail: null,
      finDuBailInconnue,
    }
  }

  const restant = expire.getTime() - reference.getTime()
  if (restant <= 0) {
    return {
      etat: ETATS.EXPIREE,
      mot: 'Bail expiré',
      revoquee: false,
      expiree: true,
      bailBientotFini: false,
      finDuBail: expire,
      finDuBailInconnue: false,
    }
  }

  return {
    etat: ETATS.ACTIVE,
    mot: 'Active',
    revoquee: false,
    expiree: false,
    bailBientotFini: restant < SEUIL_BAIL_PROCHE_MS,
    finDuBail: expire,
    finDuBailInconnue: false,
  }
}

/**
 * LA LIGNE D'UNE BORNE — tout ce que l'écran affiche, déjà décidé.
 *
 * Les champs vides deviennent `null` et leurs libellés « non rapportée » /
 * « non vérifiée » : le brief l'exige, et c'est la même règle que pour le
 * reste de la page — une donnée absente ne s'invente pas.
 */
export function ligneDeBorne(borne, maintenant = new Date()) {
  const etat = etatDeLaBorne(borne, maintenant)
  const enLigne = borne?.en_ligne === true // strictement vrai : jamais « supposé »
  //  ⚠️ JAMAIS PARLÉ N'EST PAS « HORS LIGNE ».
  //  `dernier_heartbeat` à NULL veut dire qu'on n'a jamais eu de ses
  //  nouvelles — pas qu'elle est tombée. Le 7/12 la base ne porte qu'une
  //  borne, créée mais jamais branchée : lui écrire « hors ligne » ferait
  //  chercher une panne réseau là où il n'y a qu'une installation
  //  inachevée. On le dit avec un mot différent, et une action différente.
  const dejaParle = Boolean(instant(borne?.dernier_heartbeat))
  const version = texte(borne?.version_app)
  const synchro = instant(borne?.derniere_synchro)
  //  ⚠️ Une batterie à 0 est une information (déchargée), pas une absence.
  const batterie = Number.isFinite(Number(borne?.batterie_pct))
    && borne?.batterie_pct !== null
    && borne?.batterie_pct !== ''
    ? Math.max(0, Math.min(100, Math.round(Number(borne.batterie_pct))))
    : null

  const lien = etatDuLien(borne)

  return {
    deviceId: texte(borne?.device_id),
    //  ⚠️ LE LIEN, DÈS LA LIGNE. Sans lui, l'écran ne peut pas dire si
    //  « Révoquer » coupera le pointage — et un bouton qui promet plus
    //  qu'il ne fait est le défaut qu'on corrige.
    liee: lien.liee,
    deviceAlias: lien.deviceAlias ?? null,
    coupeLePointage: lien.coupeLePointage,
    lienPromesse: lien.promesse,
    lienAvertissement: lien.avertissement,
    //  ⚠️ UNE SEULE PHRASE, COMPOSÉE ICI. Dans le JSX, un <span> et un <em>
    //  se collent dès qu'aucun style ne les sépare — et le fondateur a lu
    //  « non coupéaucun appareil rattaché ». Le sens ne doit pas dépendre
    //  d'une règle CSS : la phrase se lit entière, même sans feuille de style.
    //  ⚠️ DEUX LIGNES COURTES, ET CHACUNE SE SUFFIT. Ma première version
    //  répétait « cette borne » puis « borne reliée » — deux fois le même
    //  mot, et toujours pas de réponse nette. Ici la première ligne dit
    //  CE QUI SE PASSE, la seconde dit POURQUOI.
    //  ⚠️ CHAQUE LIGNE EST UNE PHRASE FINIE, avec son point. Sans feuille
    //  de style — et il y en a toujours une qui saute — les deux lignes se
    //  suivent alors sans se confondre. C'est la leçon du « non coupéaucun ».
    phrasePointage: lien.liee
      ? 'Les pointages s’arrêtent à la révocation.'
      : 'Les pointages continuent après la révocation.',
    detailPointage: lien.liee
      ? `Borne reliée à cet enregistrement : ${abreger(lien.deviceAlias)}`
      : 'Aucune borne n’est reliée à cet enregistrement.',
    etat: etat.etat,
    etatMot: etat.mot,
    revoquee: etat.revoquee,
    expiree: etat.expiree,
    bailBientotFini: etat.bailBientotFini,
    finDuBail: etat.finDuBail,
    finDuBailInconnue: etat.finDuBailInconnue,
    enLigne,
    dejaParle,
    //  La colonne « En ligne » a trois mots, pas deux.
    presenceMot: enLigne ? 'En ligne' : dejaParle ? 'Hors ligne' : 'muette',
    presenceNote: dejaParle ? null : 'aucun contact depuis son autorisation',
    version,
    versionMot: version || 'non rapportée',
    derniereSynchro: synchro,
    derniereSynchroMot: synchro ? null : 'jamais rapportée',
    batterie,
    batterieMot: batterie === null ? 'non vérifiée' : `${batterie} %`,
  }
}

/**
 * LES ALERTES À REMONTER EN TÊTE.
 *
 * Trois pastilles, dans cet ordre de gravité :
 *   · rouge  « Bail expiré »            — la borne ne peut plus se connecter ;
 *   · orange « Bail expire dans moins de 24 h » — il est encore temps d'agir ;
 *   · orange « Jamais connectée »       — autorisée, mais qu'on n'a jamais vue.
 *
 * ⚠️ La gravité du BAIL passe avant la nouveauté : une borne dont l'accès
 * expire demain est une urgence datée ; une borne muette est un chantier à
 * reprendre. Les deux sont orange, la première a une échéance.
 *
 * ⚠️ Une borne RÉVOQUÉE n'est ni « expirée » ni « à renouveler » : elle a été
 * coupée volontairement. La remonter comme une urgence ferait courir après
 * une panne qui n'existe pas.
 */
export function alertesDesBornes(lignes = []) {
  const expirees = (lignes || []).filter((l) => l.expiree && !l.revoquee)
  const proches = (lignes || []).filter((l) => l.bailBientotFini && !l.revoquee)
  //  Une borne autorisée qui n'a JAMAIS parlé : le bail court, mais rien
  //  n'est branché. C'est l'état exact de la base le 7/12 — « Borne 1 »
  //  créée le 7, bail jusqu'au 6 janvier, aucun heartbeat. Sans cette
  //  alerte, on croit superviser une flotte alors qu'on regarde un
  //  formulaire rempli.
  const muettes = (lignes || []).filter((l) => !l.revoquee && !l.dejaParle)
  //  ⚠️ UNE BORNE NON LIÉE N'EST PAS UNE PANNE, C'EST UN MENSONGE EN PUISSANCE.
  //  Son bouton « Révoquer » ne coupera rien : il faut le dire AVANT que
  //  quelqu'un s'en serve, pas après. Une borne déjà révoquée est exclue —
  //  il n'y a plus rien à couper.
  const alertes = []
  if (expirees.length) {
    alertes.push({
      cle: 'expiree',
      ton: 'erreur',
      nombre: expirees.length,
      libelle: 'Bail expiré',
      appareils: expirees.map((l) => l.deviceId).filter(Boolean),
    })
  }
  if (proches.length) {
    alertes.push({
      cle: 'bientot',
      ton: 'attention',
      nombre: proches.length,
      libelle: 'Bail expire dans moins de 24 h',
      appareils: proches.map((l) => l.deviceId).filter(Boolean),
    })
  }
  if (muettes.length) {
    alertes.push({
      cle: 'muette',
      ton: 'attention',
      nombre: muettes.length,
      libelle: 'Jamais connectée',
      appareils: muettes.map((l) => l.deviceId).filter(Boolean),
    })
  }
  const nonLiees = (lignes || []).filter((l) => !l.liee && !l.revoquee)
  if (nonLiees.length) {
    alertes.push({
      cle: 'non_liee',
      ton: 'attention',
      nombre: nonLiees.length,
      libelle: 'Révoquer ne coupera pas le pointage',
      appareils: nonLiees.map((l) => l.deviceId).filter(Boolean),
      detail: 'aucun appareil rattaché',
    })
  }
  return alertes
}

/**
 * LE TEXTE D'UNE LIGNE POUR LE LECTEUR D'ÉCRAN.
 * La couleur ne parle jamais seule : ce qui est vert, orange ou rouge doit
 * aussi être écrit, sinon l'écran ne dit rien à qui ne voit pas les couleurs.
 */
export function descriptionDeLaBorne(ligne) {
  const morceaux = [
    ligne.etatMot,
    ligne.enLigne ? 'en ligne' : 'hors ligne',
    `version ${ligne.versionMot}`,
    `batterie ${ligne.batterieMot}`,
  ]
  return morceaux.join(' · ')
}

/**
 * LIT LA RÉPONSE DU SERVEUR SANS LA RÉINTERPRÉTER.
 *
 * `encheck_bornes_etat` rend `{ ok: true, bornes: [...] }`. Un `ok` faux, une
 * liste absente ou une réponse illisible donnent `null` — l'écran dira
 * « lecture impossible » au lieu d'afficher « aucune borne », qui est une
 * information toute différente (et fausse quand il y en a).
 */
export function bornesDeLaReponse(reponse) {
  if (!reponse || reponse.ok !== true) return null
  if (!Array.isArray(reponse.bornes)) return null
  return reponse.bornes.map((borne) => ligneDeBorne(borne))
}

// ═══════════════════════════════════════════════════════════════════════════
// 🔗 LE LIEN BORNE ↔ APPAREIL — ce que « Révoquer » fait vraiment
// ═══════════════════════════════════════════════════════════════════════════
//
// LE DÉFAUT DU 7 DÉCEMBRE
//
//   `encheck_borne_revoquer` pose `revoque_le` sur `pointage_bornes`.
//   `encheck_punch` lit `employee_sessions`. Les deux noms n'ont jamais été
//   reliés : « Borne 1 » d'un côté, un UUID de l'autre. Révoquer coupait la
//   télémétrie, pas le pointage.
//
//   Le lien existe désormais (`pointage_bornes.device_alias`), et un
//   déclencheur refuse tout pointage venu d'une borne révoquée. Mais le lien
//   se pose à la main : tant qu'il est vide, le bouton ne coupe RIEN.
//
// ⚠️ CE MODULE EXISTE POUR QUE L'ÉCRAN NE PROMETTE JAMAIS PLUS.
//   Un bouton « Révoquer » qui affirme une coupure qu'il ne fait pas est
//   précisément le mensonge qu'on corrige. Chaque libellé ci-dessous est
//   écrit dans cet esprit, et trois tests les verrouillent.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * CE QUE LA RÉVOCATION FERA VRAIMENT, pour cette borne.
 *
 * Trois cas, et le troisième est le piège : une borne DÉJÀ révoquée n'a plus
 * rien à couper — annoncer « ne coupera pas » serait inquiétant pour rien.
 *
 * @param {{device_alias?:string|null, revoque_le?:string|null}} borne
 * @returns {{liee:boolean, dejaRevoquee:boolean, coupeLePointage:boolean,
 *            promesse:string, avertissement:string|null,
 *            allowHref:string|null, allowHrefMot:string|null}}
 */
export function etatDuLien(borne) {
  const alias = texte(borne?.device_alias)
  const liee = Boolean(alias)
  const dejaRevoquee = Boolean(instant(borne?.revoque_le))

  //  Le serveur ne rend pas l'URL ; on la compose ici, à un seul endroit,
  //  pour que le message et l'écran ne divergent jamais.
  const allowHref = liee
    ? null
    : borne?.enterprise_id
      ? `/?entreprise=${encodeURIComponent(borne.enterprise_id)}#pointage`
      : null

  if (dejaRevoquee) {
    return {
      liee,
      deviceAlias: alias,
      dejaRevoquee: true,
      coupeLePointage: liee,
      promesse: liee
        ? 'Déjà révoquée : les pointages de cette borne sont arrêtés.'
        : 'Déjà révoquée, mais aucune borne n’y était reliée : ses pointages n’ont jamais été arrêtés.',
      avertissement: null,
      allowHref: null,
      allowHrefMot: null,
    }
  }

  if (liee) {
    return {
      liee: true,
      deviceAlias: alias,
      dejaRevoquee: false,
      coupeLePointage: true,
      promesse: 'Révoquer arrêtera aussi les pointages de cette borne.',
      avertissement: null,
      allowHref: null,
      allowHrefMot: null,
    }
  }

  return {
    liee: false,
    deviceAlias: null,
    dejaRevoquee: false,
    coupeLePointage: false,
    promesse: 'Révoquer n’arrêtera PAS les pointages de cette borne.',
    avertissement:
      'Aucune borne n’est reliée à cet enregistrement. Révoquer arrête sa remontée, mais la borne continuera de pointer : elle s’identifie sous un autre nom que celui-ci.',
    allowHref,
    allowHrefMot: "Rattacher l'appareil",
  }
}

/**
 * LA LIGNE DU REGISTRE SUPER-ADMIN — le lien, et ce qu'il permet.
 *
 * `encheck_bornes_lister` rend `device_alias` et `liee`. On ne relit pas la
 * date de révocation ici : `AdminBornes` la lit déjà pour son tampon, et
 * deux lectures d'une même vérité finissent toujours par diverger.
 */
export function lienDeLaBorne(borne) {
  const alias = texte(borne?.device_alias)
  return {
    liee: Boolean(alias),
    deviceAlias: alias,
    aliasMot: alias || 'non reliée',
    //  ⚠️ UNE PHRASE COMPLÈTE, PAS UN MOT. « coupé » ne dit pas coupé QUOI,
    //  et le fondateur a buté dessus : « personne ne comprend ça ».
    pointageMot: alias
      ? 'Les pointages s’arrêtent à la révocation'
      : 'Les pointages continuent après révocation',
    explication: alias
      ? 'La révocation arrêtera aussi les pointages de cette borne.'
      : 'La révocation n’arrêtera pas les pointages : aucune borne n’y est reliée.',
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 🔗 RATTACHER UN APPAREIL SANS SE MENTIR À SOI-MÊME
// ═══════════════════════════════════════════════════════════════════════════
//
// LE 7 DÉCEMBRE AU SOIR, le fondateur a rattaché sa borne à... « Borne 1 » :
// le NOM de la borne, pas l'identifiant que la tablette envoie au pointage.
// Le lien est devenu vert, et il ne couvrait rien.
//
// Pire : deux écrans se contredisaient. Le registre disait « appareil
// rattaché », la supervision disait « aucun appareil rattaché » — parce que
// `encheck_bornes_etat` ne rendait pas le lien. Elle n'affichait pas un fait,
// elle affichait son ignorance.
//
// ⚠️ IL N'EXISTE AUCUNE PREUVE reliant un appareil à une borne.
//   La tablette s'authentifie sous « Borne 1 » et s'annonce au pointage sous
//   un UUID qu'elle tire elle-même. Rien dans les données ne relie les deux.
//   J'ai d'abord cru trouver une preuve (un pointage suivant de près une
//   connexion) : MESURÉ, le délai est de 1 à 7 secondes sur TOUS les
//   appareils. C'est le geste normal de tout le monde. Ce module ne prétend
//   donc pas prouver : il montre les faits, et l'humain reconnaît sa tablette.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * CET IDENTIFIANT PEUT-IL ÊTRE UN APPAREL ? — miroir exact du refus serveur.
 *
 * ⚠️ La même règle est écrite deux fois, ici et dans la migration. C'est
 * volontaire : le serveur doit refuser même si l'écran est contourné, et
 * l'écran doit expliquer AVANT que le serveur refuse. Un test vérifie que
 * les deux textes disent la même chose.
 *
 * @returns {{valide:boolean, raison:string|null, message:string|null}}
 */
export function verifierIdentifiantAppareil(saisie, nomsDesBornes = []) {
  const valeur = String(saisie ?? '').trim()
  if (!valeur) {
    return { valide: false, raison: 'vide', message: 'Saisissez un identifiant.' }
  }
  if (valeur.length > 128) {
    return {
      valide: false,
      raison: 'trop_long',
      message: 'Un identifiant d’appareil fait au plus 128 caractères.',
    }
  }
  //  Le nom d'une borne n'est pas un identifiant d'appareil. C'est
  //  exactement l'erreur commise le 7 décembre.
  const noms = (nomsDesBornes || [])
    .map((n) => String(n ?? '').trim().toLowerCase())
    .filter(Boolean)
  if (noms.includes(valeur.toLowerCase())) {
    return {
      valide: false,
      raison: 'nom_de_borne',
      message:
        'C’est le nom de la borne, pas l’identifiant qu’envoie la tablette. Rattacher à un nom produit un lien qui ne coupe aucun pointage.',
    }
  }
  return { valide: true, raison: null, message: null }
}

/**
 * LES APPAREILS OBSERVÉS, tels qu'on les présente.
 *
 * On ne classe pas par « force de preuve » : il n'y en a pas. On classe par
 * ce qui parle à un patron — celui qui a pointé le plus récemment.
 */
export function appareilsObservés(reponse) {
  if (!reponse || reponse.ok !== true || !Array.isArray(reponse.appareils)) {
    return []
  }
  return reponse.appareils.map((a) => ({
    deviceId: texte(a.device_id),
    pointages30j: Number(a.pointages_30j) || 0,
    dernierPointage: instant(a.dernier_pointage),
    derniereSession: instant(a.derniere_session),
    dejaLieA: texte(a.deja_lie_a),
    //  ⚠️ MÊME RÉSEAU — UN INDICE, PAS UNE PREUVE.
    //  Deux appareils derrière la même box ont la même adresse publique.
    //  C'est utile pour classer, jamais pour décider : on l'écrit comme un
    //  indice, et l'écran doit le dire avec ces mots-là.
    memeReseau: a.meme_reseau === true,
    //  ⚠️ On ne dit jamais « preuve ». On dit ce qu'on a vu.
    description: [
      a.pointages_30j ? `${a.pointages_30j} pointage${a.pointages_30j > 1 ? 's' : ''} sur 30 jours` : null,
      instant(a.dernier_pointage)
        ? `dernier le ${instant(a.dernier_pointage).toLocaleDateString('fr-FR')}`
        : null,
      instant(a.derniere_session) && !a.dernier_pointage ? 'connexion sans pointage' : null,
    ]
      .filter(Boolean)
      .join(' · '),
    utilisable: !texte(a.deja_lie_a),
    //  Ce que l'écran écrit sous l'identifiant. Le mot « indice » est
    //  obligatoire quand on parle du réseau : sans lui, on laisse croire
    //  à une certitude qu'on n'a pas.
    indice: a.meme_reseau === true
      ? 'même réseau que la borne — indice fort, pas une preuve'
      : null,
  }))
}

/**
 * LA PHRASE QUI EXPLIQUE POURQUOI IL N'Y A PAS DE CERTITUDE.
 *
 * ⚠️ Elle est écrite ici et non dans le JSX pour être testable : c'est
 * exactement le genre de texte qu'on « simplifie » six mois plus tard en
 * lui faisant dire plus qu'il ne sait.
 */
export const POURQUOI_PAS_DE_CERTITUDE =
  'Aucun appareil ne peut être prouvé comme étant cette borne : la tablette s’identifie sous un nom à l’authentification et sous un identifiant différent au pointage. Choisissez celui que vous reconnaissez.';
