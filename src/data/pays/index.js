/**
 * LE REGISTRE DES PAYS
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Ajouter un pays = ajouter une ligne ici, et un fichier à côté.
 * Rien d'autre. Pas de `if (pays === 'BJ')` ailleurs dans le produit.
 *
 * ⚠️ CHAQUE FICHE CHARGE SES PROPRES FORMES. Le socle ne sait pas ce que
 *    contient une fiche : il sait seulement quoi en faire. C'est la condition
 *    pour que « chaque pays ait un peu sa propre forme ».
 */

import { FICHE_BJ } from './bj'
import { FICHE_CG } from './cg'

/** Les fiches disponibles, par code pays. */
export const FICHES = Object.freeze({
  BJ: FICHE_BJ,
  CG: FICHE_CG,
})

/**
 * Les pays dont on a LU au moins un texte.
 *
 * ⚠️ Un pays présent dans `FICHES` n'est pas un pays établi. Le Congo y est, et
 *    pourtant rien n'a été lu. Confondre les deux ferait passer une fiche vide
 *    pour une base solide.
 */
export const PAYS_AVEC_TEXTE_LU = Object.freeze(['BJ'])

/** La fiche d'un pays, ou null. Ne lève jamais : un pays inconnu n'est pas une erreur. */
export function fichePays(code) {
  const cle = String(code || '').trim().toUpperCase()
  return FICHES[cle] || null
}

/** Les codes des pays disposant d'une fiche. */
export function codesPays() {
  return Object.keys(FICHES)
}

/**
 * Les pays disposant D'UNE FICHE, mais SANS AUCUN TEXTE LU.
 *
 * ⚠️ C'est la liste à montrer sur un écran de suivi : ce sont les pays pour
 *    lesquels le produit ne doit RIEN calculer et RIEN déclarer.
 */
export function paysSansTexteLu() {
  return codesPays().filter(c => !PAYS_AVEC_TEXTE_LU.includes(c))
}

/**
 * Une obligation, par pays et par domaine.
 *
 * ⚠️ Rend `null` si le pays n'a pas de fiche, et l'obligation `INCONNU` si le
 *    domaine est déclaré sans être renseigné. Les deux cas sont DIFFÉRENTS :
 *    le premier dit « on ne connaît pas ce pays », le second « on ne connaît
 *    pas cette règle dans ce pays ».
 */
export function obligationPays(code, domaine) {
  const f = fichePays(code)
  if (!f) return null
  return (f.obligations || []).find(o => o.domaine === domaine) || null
}

/** La source d'une fiche, par clé. */
export function sourcePays(code, cleSource) {
  const f = fichePays(code)
  if (!f) return null
  return (f.sources || []).find(s => s.cle === cleSource) || null
}

/**
 * Résout les clés de sources d'une obligation en objets source.
 *
 * ⚠️ Une clé non résolue n'est PAS ignorée en silence : elle est signalée. Une
 *    obligation qui cite « art. 57 » sans source résolvable est une citation
 *    sans preuve, et c'est exactement ce qu'il faut voir.
 */
export function sourcesDeLObligation(code, obligation) {
  const cles = obligation?.sources || []
  const resolues = []
  const introuvables = []
  for (const c of cles) {
    const s = sourcePays(code, c)
    if (s) resolues.push(s)
    else introuvables.push(c)
  }
  return { resolues, introuvables }
}
