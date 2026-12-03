// src/services/reglesTempsTravail.js
// ═══════════════════════════════════════════════════════════════════════════
// ⏰ RÈGLES DE TEMPS DE TRAVAIL — la porte du client vers la table versionnée
//
// CE QUE CE SERVICE EST
//   Un traducteur mince au-dessus de trois RPC :
//     · `encheck_regle_resolue`   → quelle valeur s'applique, et d'où elle vient ;
//     · `encheck_regle_ecrire`    → une nouvelle version (jamais une réécriture) ;
//     · `encheck_regle_historique`→ qui a décidé, quand, et ce que ça a remplacé.
//
// CE QU'IL N'EST PAS — ET NE DOIT PAS DEVENIR
//   Il ne calcule AUCUNE règle. La résolution vit dans Postgres : c'est le seul
//   endroit où l'on ne peut pas la contourner depuis un navigateur. Ce fichier
//   formate, valide tôt (pour un message clair) et traduit les erreurs.
//
// ⚠️ Aucune de ces valeurs n'est une règle légale : ce sont des paramètres
//    d'entreprise ou des décisions nominatives (§6.3, D5).
// ═══════════════════════════════════════════════════════════════════════════

import { db } from '../lib/db'

/** Les cinq clés connues. Trois seulement se personnalisent (§3.5.a). */
export const CLES = {
  REPOS_MINIMUM: 'repos_minimum_heures',
  ALERTE_HEBDO: 'alerte_hebdo_heures',
  ALERTE_HEBDO_NIVEAU2: 'alerte_hebdo_niveau2_heures',
  DECLENCHEMENT_PAIE_HEBDO: 'declenchement_paie_hebdo_heures',
  PLAFOND_LEGAL: 'plafond_legal_heures',
}

export const CLES_PERSONNALISABLES = [
  CLES.REPOS_MINIMUM,
  CLES.ALERTE_HEBDO,
  CLES.ALERTE_HEBDO_NIVEAU2,
]

/**
 * Bornes techniques, miroir de celles de la RPC.
 * Elles existent ici pour prévenir AVANT l'aller-retour, jamais pour remplacer
 * le contrôle serveur : un client peut mentir, Postgres non.
 *
 * ⚠️ MIROIR EXACT de `encheck_regle_ecrire`. Le plancher d'1 h (V2) et les
 * deux plafonds à 168 h ont été ajoutés côté serveur d'abord ; l'écran a suivi
 * ici, pour qu'il ne propose plus une valeur que la base allait refuser.
 * Un test fige la correspondance : si l'un bouge sans l'autre, il casse.
 */
export const BORNES = {
  [CLES.REPOS_MINIMUM]: { min: 1, max: 24, unite: 'h', raison: 'au-delà de 24 h, ce n’est plus une journée' },
  [CLES.ALERTE_HEBDO]: { min: 1, max: 168, unite: 'h', raison: 'une semaine compte 168 h' },
  [CLES.ALERTE_HEBDO_NIVEAU2]: { min: 1, max: 168, unite: 'h', raison: 'une semaine compte 168 h' },
  [CLES.DECLENCHEMENT_PAIE_HEBDO]: { min: 1, max: 168, unite: 'h', raison: 'une semaine compte 168 h' },
  [CLES.PLAFOND_LEGAL]: { min: 1, max: 168, unite: 'h', raison: 'une semaine compte 168 h' },
}

const ORIGINES = {
  employe: 'valeur personnelle de l’employé',
  contrat: 'valeur prévue au contrat',
  entreprise: 'règle de l’entreprise',
  aucune: 'aucune règle enregistrée',
}

/** Comment nommer l'origine sans jamais laisser croire à une obligation. */
export function libelleOrigine(origine) {
  return ORIGINES[origine] || 'origine non déterminée'
}

/**
 * Valide une valeur avant l'écriture. Pure : testable sans base.
 * @returns {{ok: boolean, message: string|null}}
 */
export function validerValeur(cle, valeur) {
  if (valeur === null) return { ok: true, message: null } //  « non configuré » explicite

  const nombre = Number(valeur)
  if (!Number.isFinite(nombre) || nombre <= 0) {
    return { ok: false, message: 'Une valeur nulle ou négative ne règle rien.' }
  }

  const borne = BORNES[cle]
  //  Le plancher (V2) : sous 1 h, c'est une erreur de saisie, pas un seuil.
  //  ⚠️ `alerte_hebdo_activee` n'a PAS de borne : 0 y est une valeur légitime.
  if (borne && borne.min !== undefined && nombre < borne.min) {
    return {
      ok: false,
      message: `${nombre} ${borne.unite} est sous le minimum de ${borne.min} ${borne.unite} : une valeur plus basse est une erreur de saisie, pas un seuil.`,
    }
  }
  if (borne && nombre > borne.max) {
    return {
      ok: false,
      message: `${nombre} ${borne.unite} dépasse la borne technique de ${borne.max} ${borne.unite} : ${borne.raison}.`,
    }
  }

  return { ok: true, message: null }
}

/** Une ligne de `encheck_regle_resolue` → objet lisible. Pure. */
export function normaliserResolution(ligne) {
  if (!ligne) return { valeur: null, origine: 'aucune', dateEffet: null, majPar: null, majLe: null, verrouille: false, regleId: null }

  return {
    //  `numeric` arrive parfois en chaîne : on convertit, sans arrondir.
    valeur: ligne.valeur === null || ligne.valeur === undefined ? null : Number(ligne.valeur),
    origine: ligne.origine || 'aucune',
    libelle: libelleOrigine(ligne.origine),
    dateEffet: ligne.date_effet || null,
    majPar: ligne.maj_par || null,
    majLe: ligne.maj_le || null,
    verrouille: ligne.verrouille === true,
    regleId: ligne.regle_id || null,
  }
}

/** Les lignes de `encheck_regle_historique` → versions lisibles. Pure. */
export function normaliserHistorique(lignes = []) {
  return lignes.map((l) => ({
    id: l.id,
    cle: l.cle,
    employeId: l.employe_id || null,
    valeur: l.valeur === null || l.valeur === undefined ? null : Number(l.valeur),
    dateEffet: l.date_effet || null,
    verrouille: l.verrouille === true,
    majLe: l.maj_le || null,
    majPar: l.maj_par || null,
    remplaceId: l.remplace_id || null,
  }))
}

function traduireErreur(error) {
  const message = error?.message || ''
  if (/acces refuse/.test(message)) return new Error('Accès refusé à cette entreprise.')
  if (/hors de cette entreprise/.test(message)) return new Error('Cet employé n’appartient pas à cette entreprise.')
  if (/ne se personnalise pas/.test(message)) return new Error('Cette règle ne peut pas être personnalisée par employé.')
  if (/verrouillee/.test(message)) return new Error('Cette valeur personnelle est verrouillée : seul un super-administrateur peut la changer.')
  if (/super-administrateur/.test(message)) return new Error('Cette action est réservée à un super-administrateur.')
  if (/depasser le premier/.test(message)) return new Error('Le second niveau doit dépasser le premier seuil.')
  if (/24 h au plus|168 h au plus|invalide/.test(message)) return new Error(message)
  if (error?.code === 'PGRST202') {
    return new Error('Cette fonction n’est pas encore installée sur ce serveur.')
  }
  return new Error(message || 'La règle n’a pas pu être enregistrée.')
}

/**
 * Quelle valeur s'applique à cette date ? La décision est prise par Postgres.
 * @returns {Promise<ReturnType<typeof normaliserResolution>>}
 */
export async function resoudre({ entrepriseId, employeId = null, cle, date = null }) {
  const { data, error } = await db().rpc('encheck_regle_resolue', {
    p_entreprise: entrepriseId,
    p_employe: employeId,
    p_cle: cle,
    p_date: date,
  })
  if (error) throw traduireErreur(error)

  //  Les RPC `returns table` rendent un tableau : une ligne, ou aucune.
  const ligne = Array.isArray(data) ? data[0] : data
  return normaliserResolution(ligne)
}

/**
 * Écrit une NOUVELLE version. L'ancienne reste dans l'historique.
 * @returns {Promise<string>} identifiant de la version créée
 */
export async function ecrire({
  entrepriseId,
  employeId = null,
  cle,
  valeur,
  dateEffet = null,
  verrouille = false,
}) {
  const controle = validerValeur(cle, valeur)
  if (!controle.ok) throw new Error(controle.message)

  const { data, error } = await db().rpc('encheck_regle_ecrire', {
    p_entreprise: entrepriseId,
    p_employe: employeId,
    p_cle: cle,
    p_valeur: valeur,
    p_date_effet: dateEffet,
    p_verrouille: verrouille === true,
  })
  if (error) throw traduireErreur(error)
  return data
}

/**
 * L'aperçu d'impact AVANT d'écrire (protection (a) du §3.3).
 *
 * « L'acte le plus récent gagne » a un prix : un changement d'entreprise peut
 * remplacer des valeurs personnelles plus anciennes. Cet appel dit combien,
 * lesquelles, et si des verrous feront échouer l'écriture — avant, pas après.
 */
export async function apercuImpact({ entrepriseId, cle, valeur, date = null }) {
  const { data, error } = await db().rpc('encheck_regle_impact', {
    p_entreprise: entrepriseId,
    p_cle: cle,
    p_valeur: valeur,
    p_date: date,
  })
  if (error) throw traduireErreur(error)
  return normaliserImpact(data)
}

/** La réponse jsonb de la RPC → objet lisible. Pure. */
export function normaliserImpact(impact) {
  if (!impact || typeof impact !== 'object') {
    return {
      employesConcernes: 0,
      valeursChangees: 0,
      dontVerrouillees: 0,
      ecritureBloquee: false,
      details: [],
    }
  }

  const details = Array.isArray(impact.details) ? impact.details : []

  return {
    employesConcernes: Number(impact.employes_concernes) || 0,
    valeursChangees: Number(impact.valeurs_changees) || 0,
    dontVerrouillees: Number(impact.dont_verrouillees) || 0,
    //  Un booléen explicite, jamais déduit : c'est le serveur qui sait si le
    //  demandeur peut lever un verrou.
    ecritureBloquee: impact.ecriture_bloquee === true,
    details: details.map((d) => ({
      employeId: d.employe_id || null,
      valeurActuelle: d.valeur_actuelle === null || d.valeur_actuelle === undefined ? null : Number(d.valeur_actuelle),
      nouvelleValeur: d.nouvelle_valeur === null || d.nouvelle_valeur === undefined ? null : Number(d.nouvelle_valeur),
      verrouillee: d.verrouillee === true,
    })),
  }
}

/**
 * Revenir à la règle de l'entreprise pour un employé.
 *
 * Ce n'est PAS une suppression : c'est une NOUVELLE version personnelle nulle,
 * qui annule les précédentes et laisse la trace qu'un arrangement a existé.
 */
export async function revenirEntreprise({ entrepriseId, employeId, cle, dateEffet = null }) {
  return ecrire({ entrepriseId, employeId, cle, valeur: null, dateEffet })
}

/**
 * Les informations émises vers un employé quand un réglage personnel a bougé
 * (§3.5.g). Ce n'est pas une notification : c'est la trace de ce qui a été dit.
 */
export async function informations({ entrepriseId, employeId }) {
  const { data, error } = await db().rpc('encheck_informations_regle', {
    p_entreprise: entrepriseId,
    p_employe: employeId,
  })
  if (error) throw traduireErreur(error)
  return normaliserInformations(Array.isArray(data) ? data : [])
}

/** Une ligne de `encheck_informations_regle` → objet lisible. Pure. */
export function normaliserInformations(lignes = []) {
  //  Une réponse nulle n'est pas une information : on rend une liste vide.
  return (Array.isArray(lignes) ? lignes : []).map((l) => ({
    id: l.id,
    cle: l.cle,
    evenement: l.evenement,
    //  Le texte est celui qui a été émis : il ne se recalcule pas.
    contenu: l.contenu,
    valeurAvant: l.valeur_avant === null || l.valeur_avant === undefined ? null : Number(l.valeur_avant),
    valeurApres: l.valeur_apres === null || l.valeur_apres === undefined ? null : Number(l.valeur_apres),
    dateEffet: l.date_effet || null,
    emisLe: l.emis_le || null,
    emisPar: l.emis_par || null,
    consulteLe: l.consulte_le || null,
  }))
}

/** L'historique complet d'une entreprise, d'un employé, ou d'une clé. */
export async function historique({ entrepriseId, employeId = null, cle = null }) {
  const { data, error } = await db().rpc('encheck_regle_historique', {
    p_entreprise: entrepriseId,
    p_employe: employeId,
    p_cle: cle,
  })
  if (error) throw traduireErreur(error)
  return normaliserHistorique(Array.isArray(data) ? data : [])
}

// ─────────────────────────────────────────────────────────────────────────────
//  L'ACTIVATION DE L'ALERTE (G5-bis)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Les trois états d'une activation, en mots.
 *
 * « Jamais décidée » n'est PAS « désactivée » : le premier dit qu'aucun humain
 * ne s'est prononcé, le second qu'un humain a dit non. Les confondre, c'est
 * prêter un acte à personne — et c'est exactement le mensonge que G5-bis
 * corrige pour la case « m'alerter au-delà de ce seuil ».
 */
export const ETATS_ACTIVATION = {
  activee: 'Activée',
  desactivee: 'Désactivée',
  jamais_decidee: 'Jamais décidée',
}

/** Une ligne de `encheck_activation_alerte` → objet lisible. Pure. */
export function normaliserActivation(ligne) {
  if (!ligne) {
    return {
      active: null,
      etat: 'jamais_decidee',
      libelle: ETATS_ACTIVATION.jamais_decidee,
      dateEffet: null,
      majPar: null,
      majLe: null,
      regleId: null,
    }
  }
  //  Un état que l'on ne sait pas nommer ne devient jamais « activée » : il
  //  retombe sur « jamais décidée », qui est le seul aveu honnête.
  const etat = ETATS_ACTIVATION[ligne.etat] ? ligne.etat : 'jamais_decidee'
  const active = ligne.active === null || ligne.active === undefined ? null : ligne.active === true

  //  ⚠️ Cohérence : un état « activee » avec `active` faux serait contradictoire.
  //  On rend `null` plutôt qu'un mensonge — l'écran dira « jamais décidée ».
  const coherent = (etat === 'activee' && active === true)
    || (etat === 'desactivee' && active === false)
    || etat === 'jamais_decidee'

  //  ⚠️ LE BOOLÉEN SUIT L'ÉTAT RETENU, jamais la ligne brute. Un état inconnu
  //  accompagné d'un `active: true` aurait sinon rendu `true` tout en
  //  s'affichant « jamais décidée » : l'écran aurait allumé une alerte en
  //  disant qu'aucun humain ne l'a décidée. Le test l'a attrapé.
  const etatRetenu = coherent ? etat : 'jamais_decidee'
  const activeRetenu = etatRetenu === 'activee' ? true : (etatRetenu === 'desactivee' ? false : null)

  return {
    //  `null` quand personne n'a décidé : ce n'est pas `false`.
    active: activeRetenu,
    etat: etatRetenu,
    libelle: ETATS_ACTIVATION[etatRetenu],
    dateEffet: ligne.depuis || null,
    majPar: ligne.maj_par || null,
    majLe: ligne.maj_le || null,
    regleId: ligne.regle_id || null,
  }
}

/** L'activation de l'alerte à une date, telle que la base la connaît. */
export async function activationAlerte({ entrepriseId, date = null }) {
  const { data, error } = await db().rpc('encheck_activation_alerte', {
    p_entreprise: entrepriseId,
    p_date: date,
  })
  if (error) throw traduireErreur(error)
  const ligne = Array.isArray(data) ? data[0] : data
  return normaliserActivation(ligne)
}

/**
 * Écrire l'activation : une VERSION d'entreprise, jamais un booléen écrasé.
 *
 * ⚠️ Un booléen est exigé, pas « 0/1 » ni une valeur « fausse mais pas trop » :
 *    `null` voudrait dire « aucune décision », et une décision n'est pas une
 *    absence. Le refus est posé ici, avant l'appel, pour que l'écran ait un
 *    message en français plutôt qu'une erreur SQL.
 */
export async function ecrireActivationAlerte({ entrepriseId, actif, dateEffet = null }) {
  if (typeof actif !== 'boolean') {
    throw new Error('L’activation s’écrit avec un booléen : activée ou désactivée, rien d’autre.')
  }
  const { data, error } = await db().rpc('encheck_regle_ecrire', {
    p_entreprise: entrepriseId,
    p_employe: null,
    p_cle: 'alerte_hebdo_activee',
    p_valeur: actif ? 1 : 0,
    p_date_effet: dateEffet,
    p_verrouille: false,
  })
  if (error) throw traduireErreur(error)
  return data || null
}
