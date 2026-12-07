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

  return {
    deviceId: texte(borne?.device_id),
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
