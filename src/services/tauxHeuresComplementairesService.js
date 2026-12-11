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
import { heuresHebdomadairesDepuisMensuel } from '../lib/contratTravail'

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
    /*  ⚖️ ROUND 195 (A + C) — la trace d'une valeur inspirée du marché.
        ⚠️ `null` par défaut, et jamais une chaîne vide : la colonne doit
           distinguer « aucune origine » (NULL) de « origine vide » saisie par
           inadvertance. */
    p_origine: saisie.origine?.trim() ? saisie.origine.trim() : null,
  })
  if (error) return { ok: false, motif: error.message || 'enregistrement impossible' }
  return { ok: true, id: data }
}

/**
 * Le taux applicable à une PÉRIODE de paie.
 *
 * ⚠️ UNE PÉRIODE N'EST PAS UN JOUR.
 *    La paie établit un bulletin du 1er au 31. Un taux qui entre en vigueur
 *    le 20 ne s'applique pas rétroactivement aux heures du 3 — mais il ne
 *    disparaît pas non plus. On lit donc le taux à la FIN de la période, et
 *    on signale s'il n'était pas en vigueur dès le début : le bulletin porte
 *    alors la date d'effet, et un humain voit qu'il y a deux régimes.
 *
 *    ⚠️ ON NE DÉCOUPE PAS LA PÉRIODE EN DEUX MONTANTS. Ce serait juste, et
 *       c'est ce qu'il faudra faire le jour où une entreprise changera de
 *       convention en cours de mois. Aujourd'hui, découper sans le dire
 *       produirait deux lignes dont personne ne pourrait expliquer la
 *       seconde. On paie au taux de fin de période et on le dit.
 *
 * @returns {Promise<{ok: boolean, taux: object|null, motif: string|null,
 *                    partiel: boolean}>}
 */
export async function tauxPourPeriode({ entrepriseId, debut = null, fin = null } = {}) {
  if (!fin) return { ok: false, taux: null, motif: 'aucune fin de période', partiel: false }

  const aLaFin = await tauxALaDate({ entrepriseId, date: fin })
  if (!aLaFin.ok) return { ...aLaFin, partiel: false }
  if (!aLaFin.taux) return { ok: true, taux: null, motif: null, partiel: false }

  const dateEffet = String(aLaFin.taux.date_effet || '').slice(0, 10)
  const partiel = Boolean(debut && dateEffet && dateEffet > String(debut).slice(0, 10))

  return { ok: true, taux: aLaFin.taux, motif: null, partiel }
}

/**
 * Le contexte d'heures complémentaires d'un LOT de bulletins.
 *
 * ⚠️ CETTE FONCTION EXISTE POUR SORTIR DE LA PAGE, PAS POUR L'ORNER.
 *    La page des fiches de paie a un plafond de 2 000 lignes, et il a une
 *    raison : au-delà, la logique doit être ailleurs. Cette lecture-là —
 *    une période, un échec toléré, un résultat nullable — est de la logique.
 *
 * ⚠️ ELLE NE LÈVE JAMAIS, pour la même raison que `tauxALaDate` : une table
 *    de taux indisponible ne doit pas priver trente salariés de leur bulletin.
 *    Elle rend `null` et la valorisation refusera en disant pourquoi.
 *
 * @returns {Promise<{taux: object|null, motif: string|null, partiel: boolean}>}
 */
export async function contexteHeuresComplementaires({ entrepriseId, debut, fin } = {}) {
  /*  ⚖️ ROUND 193 — L'HISTORIQUE EST LU AVEC LE TAUX, PAS APRÈS.
      ⚠️ Une seule fonction pour le lot : la page n'a pas à savoir qu'il faut
         deux appels, ni dans quel ordre. Et si l'historique manque, on rend
         quand même le taux — le découpage se fera sans lui, comme avant. */
  const historique = await historiqueDesTaux({ entrepriseId })
  try {
    const lu = await tauxPourPeriode({ entrepriseId, debut, fin })
    if (!lu.ok) {
      return {
        taux: null,
        historique: historique.ok ? historique.lignes : [],
        motif: lu.motif || 'lecture impossible',
        partiel: false,
      }
    }
    return {
      taux: lu.taux || null,
      historique: historique.ok ? historique.lignes : [],
      motif: null,
      partiel: lu.partiel === true,
    }
  } catch (e) {
    return {
      taux: null,
      historique: historique.ok ? historique.lignes : [],
      motif: e?.message || 'lecture impossible',
      partiel: false,
    }
  }
}

/**
 * TOUT l'historique d'un taux d'entreprise.
 *
 * ⚠️ POURQUOI L'HISTORIQUE ENTIER, ET PAS SEULEMENT LES VERSIONS DE LA PÉRIODE.
 *    Une semaine de mars peut être régie par un taux de janvier. Filtrer côté
 *    base sur la période ferait manquer ce taux-là, et la semaine serait
 *    déclarée « non couverte » — donc non payée. C'est l'appelant qui sait
 *    quelle date compte (le lundi de chaque semaine) ; la base, non.
 *
 * ⚠️ ELLE NE LÈVE JAMAIS, comme les autres lectures de ce service.
 *
 * @returns {Promise<{ok: boolean, lignes: Array, motif: string|null}>}
 */
export async function historiqueDesTaux({ entrepriseId } = {}) {
  if (!entrepriseId) return { ok: false, lignes: [], motif: 'aucune entreprise' }
  try {
    const { data, error } = await db().rpc('encheck_taux_hc_historique', {
      p_enterprise: entrepriseId,
    })
    if (error) return { ok: false, lignes: [], motif: error.message || 'lecture impossible' }
    return { ok: true, lignes: Array.isArray(data) ? data : [], motif: null }
  } catch (e) {
    return { ok: false, lignes: [], motif: e?.message || 'lecture impossible' }
  }
}

/**
 * Les options d'heures complémentaires à transmettre à la paie, pour un salarié.
 *
 * ⚠️ CETTE FONCTION EXISTE POUR LA MÊME RAISON QUE LE CONTEXTE DU LOT :
 *    la page des fiches de paie a un plafond de lignes, et au-delà la logique
 *    doit sortir. Ici, la conversion mensuel → hebdomadaire et le nom des clés
 *    attendues par le moteur sont de la logique : un appelant qui se tromperait
 *    de nom ne recevrait aucune erreur, il recevrait zéro heure payée.
 *
 * @param {object} options
 * @param {number|null} options.heuresParMois  `contract_hours_per_month`
 * @param {object|null} options.taux
 * @param {Array|null} options.historique
 * @param {string|null} options.countryCode
 * @param {object|null} options.seuils
 */
export function optionsHeuresComplementaires({
  heuresParMois = null,
  taux = null,
  historique = null,
  countryCode = null,
  seuils = null,
} = {}) {
  return {
    countryCode,
    seuils,
    //  ⚠️ La colonne est MENSUELLE en base : passer 86,67 h/mois pour une durée
    //     hebdomadaire ferait d'un temps partiel un temps plein.
    heuresContractuelles: heuresHebdomadairesDepuisMensuel(heuresParMois),
    tauxHeuresComplementaires: taux,
    historiqueTauxHeuresComplementaires: historique,
  }
}

export default {
  tauxALaDate,
  enregistrerTaux,
  tauxPourPeriode,
  contexteHeuresComplementaires,
  historiqueDesTaux,
  optionsHeuresComplementaires,
}
