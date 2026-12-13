// src/lib/fraicheurDeLaPreuve.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 192 — R7 : L'ÂGE DE LA PREUVE, JUSQUE DANS LE CALCUL
// ═══════════════════════════════════════════════════════════════════════════
//
// CE QUI EXISTAIT, ET CE QUI MANQUAIT
//   `ageDeLaPreuve(jours)` savait déjà écrire « non revérifiée depuis 1 an et
//   2 mois ». Il était utilisé à UN endroit : l'écran du socle, pour un
//   super-administrateur. Un employeur ne l'a jamais vu.
//
//   Depuis le round 191, une valeur du socle entre dans le barème qui calcule
//   la paie. Ce chiffre-là a un âge, et cet âge n'accompagnait pas le calcul.
//   Un barème calculé sur une source lue il y a deux ans n'est pas faux — il
//   est non revérifié, ce qui n'est pas la même chose, et le bulletin ne le
//   disait pas.
//
// ⚠️ CE MODULE NE RÉTROGRADE AUCUNE RÈGLE.
//   Une source ancienne continue de fonder la règle : le droit ne périme pas
//   au bout de douze mois, et retirer une règle parce qu'elle est vieille
//   remplacerait un droit par une politique de maintenance.
//
//   Ce qu'on fait à la place : on COMPTE, on NOMME, et on DIT. Le calcul
//   continue ; l'écran porte la phrase. C'est la même règle de maison que
//   partout ailleurs — le produit compte, cite, et dit son ignorance.
//
// ⚠️ TROIS ÂGES, PAS UN.
//   · `jours === null`        → âge INCONNU (pas « zéro », pas « frais ») ;
//   · `jours <= 365`          → dans l'année : rien à signaler ;
//   · `jours > 365`           → au-delà d'une relecture annuelle : à dire.
//   Confondre les trois ferait passer une date absente pour une relecture
//   récente — le défaut que le round 189 a déjà payé une fois.
// ═══════════════════════════════════════════════════════════════════════════

import { ageDeLaPreuve } from './socleVersionne'

/** Au-delà, on considère qu'une relecture annuelle n'a pas eu lieu. */
export const SEUIL_RELECTURE_JOURS = 365

/** Les tons, du plus rassurant au plus inquiétant. */
export const TONS = Object.freeze({
  FRAIS: 'frais',
  ANCIEN: 'ancien',
  INCONNU: 'inconnu',
  AUCUNE: 'aucune',
})

/**
 * Combien de jours séparent une date de lecture d'une date de référence.
 *
 * ⚠️ ON COMPARE DES JOURS, PAS DES INSTANTS.
 *    Deux dates « YYYY-MM-DD » à midi UTC : sans cela, un décalage de fuseau
 *    ferait basculer d'un jour une source lue hier soir.
 *
 * @returns {number|null} `null` si l'une des dates est illisible
 */
export function joursDepuisLecture(dateLecture, dateReference = null) {
  const lire = (v) => {
    if (!v) return null
    const t = Date.parse(`${String(v).slice(0, 10)}T12:00:00Z`)
    return Number.isFinite(t) ? t : null
  }
  const debut = lire(dateLecture)
  const fin = dateReference ? lire(dateReference) : Date.now()
  if (debut === null || fin === null || !Number.isFinite(fin)) return null
  const jours = Math.floor((fin - debut) / 86400000)
  //  ⚠️ Une date de lecture DANS LE FUTUR n'est pas « −3 jours de fraîcheur ».
  //     C'est une saisie douteuse, et le module le dit plutôt que d'afficher
  //     un nombre négatif que personne ne saurait interpréter.
  return jours < 0 ? null : jours
}

/**
 * L'âge d'une source, prêt à être affiché ET agrégé.
 *
 * @param {object} options
 * @param {string|null} options.dateLecture
 * @param {string|null} [options.dateReference]  par défaut : aujourd'hui
 * @returns {{jours: number|null, ton: string, texte: string}}
 */
export function fraicheurDUneSource({ dateLecture = null, dateReference = null } = {}) {
  if (!dateLecture) {
    return {
      jours: null,
      ton: TONS.INCONNU,
      texte: 'date de lecture inconnue : l’âge de cette preuve n’est pas prouvé',
    }
  }

  const jours = joursDepuisLecture(dateLecture, dateReference)
  if (jours === null) {
    return {
      jours: null,
      ton: TONS.INCONNU,
      texte: 'date de lecture illisible : l’âge de cette preuve n’est pas prouvé',
    }
  }

  const mot = ageDeLaPreuve(jours)
  return {
    jours,
    ton: jours > SEUIL_RELECTURE_JOURS ? TONS.ANCIEN : TONS.FRAIS,
    texte: mot.texte,
  }
}

/**
 * L'âge de TOUTES les sources qui ont servi à un calcul.
 *
 * ⚠️ LE PLUS ANCIEN DÉCIDE, ET TOUS SONT COMPTÉS.
 *    Un barème de trois règles fondées sur trois textes n'est pas « frais »
 *    parce que deux le sont. C'est le plus ancien qui donne l'âge du
 *    résultat — c'est lui qui risque d'avoir changé sans qu'on le voie.
 *
 * ⚠️ ET UNE SEULE DATE INCONNUE SUFFIT À RENDRE LE TOUT INCONNU.
 *    Un « 3 sur 4 relus » ne veut pas dire « frais » : il veut dire qu'on ne
 *    sait pas pour le quatrième, donc qu'on ne sait pas pour le calcul.
 *
 * @param {Array<{dateLecture?: string|null, reference?: string|null}>} sources
 * @returns {{ton: string, jours: number|null, plusAncienne: object|null,
 *            total: number, anciennes: number, inconnues: number,
 *            phrase: string|null}}
 */
export function fraicheurDesSources(sources = [], { dateReference = null } = {}) {
  const liste = Array.isArray(sources) ? sources.filter(Boolean) : []
  const total = liste.length

  if (total === 0) {
    return {
      ton: TONS.AUCUNE,
      jours: null,
      plusAncienne: null,
      total: 0,
      anciennes: 0,
      inconnues: 0,
      phrase: null,
    }
  }

  const evaluees = liste.map((s) => ({
    ...fraicheurDUneSource({ dateLecture: s.dateLecture, dateReference }),
    reference: s.reference || null,
  }))

  const inconnues = evaluees.filter((e) => e.jours === null).length
  const anciennes = evaluees.filter((e) => e.ton === TONS.ANCIEN).length
  const connues = evaluees.filter((e) => e.jours !== null)
  const plusAncienne = connues.sort((a, b) => b.jours - a.jours)[0] || null

  //  ⚠️ L'ORDRE DES TESTS EST LE MESSAGE.
  //     « inconnu » passe avant « ancien » : ne pas savoir est plus grave que
  //     savoir que c'est vieux. Et « ancien » passe avant « frais ».
  if (inconnues > 0) {
    return {
      ton: TONS.INCONNU,
      jours: plusAncienne?.jours ?? null,
      plusAncienne,
      total,
      anciennes,
      inconnues,
      phrase:
        `${inconnues} des ${total} sources qui fondent ce calcul n’ont pas de `
        + 'date de lecture prouvée : l’âge de la preuve est inconnu, et cette '
        + 'règle n’est pas plus fraîche pour autant.',
    }
  }

  if (anciennes > 0) {
    return {
      ton: TONS.ANCIEN,
      jours: plusAncienne?.jours ?? null,
      plusAncienne,
      total,
      anciennes,
      inconnues,
      phrase:
        `${anciennes} des ${total} sources de ce calcul n’ont pas été revues `
        + 'depuis plus d’un an'
        + (plusAncienne ? ` (la plus ancienne : ${plusAncienne.texte})` : '')
        + '. La règle s’applique — mais elle mérite une relecture du texte.',
    }
  }

  return {
    ton: TONS.FRAIS,
    jours: plusAncienne?.jours ?? null,
    plusAncienne,
    total,
    anciennes: 0,
    inconnues: 0,
    phrase: null,
  }
}

/**
 * La phrase que le constat peut reprendre telle quelle.
 *
 * ⚠️ `null` VEUT DIRE « RIEN À DIRE », pas « tout va bien ».
 *    Un calcul sans source (fraîcheur `aucune`) n'est pas rassurant : il n'est
 *    pas calculable. On ne fabrique donc pas de phrase verte.
 *
 * @returns {string|null}
 */
export function phraseDeFraicheur(fraicheur) {
  if (!fraicheur || fraicheur.ton === TONS.AUCUNE) return null
  return fraicheur.phrase
}

export default { joursDepuisLecture, fraicheurDUneSource, fraicheurDesSources, phraseDeFraicheur }
