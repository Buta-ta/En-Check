// src/hooks/useVocabulaireEmploye.js
// ═══════════════════════════════════════════════════════════════════════════
// 🗣️ LE MOT « EMPLOYÉ », TEL QUE LE CLIENT L'A RENOMMÉ
//
// Le renommage existe déjà : un crayon sur l'onglet de la barre écrit dans
// `encheck_libelles_navigation`, et la barre relit. Ce hook ne réinvente rien :
// il LIT la même source et en tire les mots de la page Employés.
//
// ═══ LA RÈGLE QUI COMPTE : UN RENOMMAGE SE RECONNAÎT SANS ACCENT NI CASSE ═══
//
//   Le client tape « Collaborateurs », « collaborateurs », « Collaborateur »,
//   ou « employé » sans accent. Comparer les chaînes telles quelles ferait
//   dépendre le comportement de sa frappe : « Collaborateurs » (pluriel)
//   n'aurait pas été reconnu comme un renommage d'« Employés », et la page
//   aurait continué de dire « employé ».
//
//   On compare donc une forme normalisée : minuscules, sans accents, sans
//   ponctuation. C'est la seule façon d'être prévisible.
//
// ═══ UN SEUL RENOMMAGE, UN SEUL MOT ═══
//
//   La page ne lit QUE la clé de l'onglet Employés (`/employes`). Renommer
//   « Planning » ou « Absences » ne doit pas changer un mot dans la page
//   Employés : ce sont d'autres vocabulaires, d'autres décisions.
//
// ⚠️ NON BLOQUANT, COMME LA BARRE : la page s'affiche d'abord avec les mots du
//    produit, le mot personnalisé arrive ensuite. Un renommage ne vaut pas un
//    écran blanc.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo } from 'react'
import { useLibellesNavigation } from './useLibellesNavigation'

/** La clé de navigation de l'onglet Employés — son chemin, jamais son libellé. */
export const CLE_ONGLET_EMPLOYES = '/employes'

/**
 * Forme comparable d'un mot : minuscules, sans accents, sans ponctuation.
 * Rend `''` pour tout ce qui n'est pas une chaîne exploitable.
 *
 * ⚠️ `normalize('NFD')` puis suppression des diacritiques : « Employés » et
 * « employes » doivent se comparer égaux, sinon un client qui écrit sans
 * accent ne verrait pas son renommage pris en compte.
 */
export function normaliserMot(mot) {
  return String(mot ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Le mot du client est-il encore « employé » (ou « employés ») ?
 * Vrai aussi quand rien n'a été renommé — c'est le cas de figure par défaut.
 */
export function estMotEmploye(mot) {
  const forme = normaliserMot(mot)
  return forme === '' || forme === 'employe' || forme === 'employes'
}

/**
 * Le vocabulaire à employer sur la page Employés.
 *
 * Rend `null` quand le client n'a RIEN renommé : la page garde alors ses mots
 * d'origine, intacts. C'est le comportement d'aujourd'hui, à la lettre — une
 * entreprise qui n'a jamais touché au crayon ne voit aucune différence.
 *
 * Rend `{ mot }` quand un nom personnalisé existe pour cet onglet. Un nom
 * personnalisé qui vaudrait encore « employé » (le client a retapé le mot du
 * produit) n'est PAS un renommage : on rend `null`.
 */
export function vocabulaireDepuisLibelles(libelles) {
  if (!libelles || typeof libelles !== 'object') return null
  const renomme = libelles[CLE_ONGLET_EMPLOYES]
  if (!renomme) return null
  if (estMotEmploye(renomme)) return null
  return { mot: String(renomme).trim() }
}

/**
 * Le hook utilisé par la page Employés et la fiche employé.
 *
 * `entrepriseId` peut être vide (super-admin sans entreprise ouverte) : on
 * rend alors `null`, c'est-à-dire les mots du produit.
 *
 * @returns {{vocabulaire: {mot: string}|null, libelles: object}}
 */
export function useVocabulaireEmploye(entrepriseId) {
  //  Le MÊME hook que la barre : un seul chargement, un seul cache, une seule
  //  vérité. Deux lectures indépendantes pourraient se désynchroniser, et la
  //  barre dirait « Collaborateurs » pendant que la page dirait « employé » —
  //  exactement ce que cette demande corrige.
  const { libelles } = useLibellesNavigation(entrepriseId || null)

  const vocabulaire = useMemo(() => vocabulaireDepuisLibelles(libelles), [libelles])

  return useMemo(() => ({ vocabulaire, libelles }), [vocabulaire, libelles])
}
