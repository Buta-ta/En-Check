// src/services/tauxHeuresComplementairesService.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE TAUX, CÔTÉ CLIENT
// ═══════════════════════════════════════════════════════════════════════════
//
// Deux appels, deux RPC, et aucune logique de validation ici : les garde-fous
// vivent dans `validerTauxComplementaires` (écran) ET dans la base
// (`encheck_taux_hc_ecrire`). Ce fichier ne fait que traduire.
//
// ⚠️ LIRE N'EST PAS ÉCHOUER.
//   Zéro ligne veut dire « aucun taux fixé » — le cas normal d'une entreprise
//   qui n'a pas encore rempli le champ. Le rendre comme une erreur ferait
//   afficher « panne » là où il faut afficher « à saisir ».
//
// ⚠️ ÉCRIRE REMONTE LE REFUS DE LA BASE, TEL QUEL.
//   Postgres écrit déjà en français ce qu'il refuse (« une source non lue ne
//   peut pas fonder un taux »). Le remplacer par « erreur lors de
//   l'enregistrement » perdrait la seule phrase qui dit quoi corriger.
// ═══════════════════════════════════════════════════════════════════════════

import { db } from '../lib/db'

/**
 * Le taux applicable à une date, pour une entreprise.
 *
 * @param {object} options
 * @param {string} options.entrepriseId
 * @param {string} [options.date]  « YYYY-MM-DD » ; défaut : aujourd'hui côté serveur
 * @returns {Promise<{ok: true, taux: object|null}|{ok: false, motif: string}>}
 */
export async function tauxALaDate({ entrepriseId, date = null } = {}) {
  if (!entrepriseId) return { ok: false, motif: 'aucune entreprise' }

  const { data, error } = await db().rpc('encheck_taux_hc_a_la_date', {
    p_enterprise: entrepriseId,
    ...(date ? { p_date: date } : {}),
  })
  if (error) return { ok: false, motif: error.message || 'lecture impossible' }

  const ligne = Array.isArray(data) ? data[0] : data
  //  ⚠️ Pas de ligne = pas de taux. Ce n'est PAS un taux à zéro : c'est
  //     l'absence de valeur, et l'écran doit pouvoir le dire ainsi.
  return { ok: true, taux: ligne || null }
}

/**
 * Enregistre une nouvelle version du taux.
 *
 * @param {object} options
 * @param {string} options.entrepriseId
 * @param {object} options.saisie  le payload validé par `validerTauxComplementaires`
 * @returns {Promise<{ok: true, id: string}|{ok: false, motif: string}>}
 */
export async function enregistrerTaux({ entrepriseId, saisie } = {}) {
  if (!entrepriseId) return { ok: false, motif: 'aucune entreprise' }

  const { data, error } = await db().rpc('encheck_taux_hc_ecrire', {
    p_enterprise: entrepriseId,
    p_taux: saisie.taux,
    p_nature: saisie.nature,
    p_source_reference: saisie.source_reference,
    p_source_nature: saisie.source_nature,
    p_source_preuve: saisie.source_preuve,
    p_article_cite: saisie.article_cite,
    p_date_effet: saisie.date_effet,
    p_motif: saisie.motif ?? null,
    p_source_url: saisie.source_url ?? null,
    p_source_lu_le: saisie.source_lu_le ?? null,
  })
  if (error) return { ok: false, motif: error.message || 'enregistrement impossible' }
  return { ok: true, id: data }
}

export default { tauxALaDate, enregistrerTaux }
