// src/services/notificationsEntrepriseService.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔔 ROUND 198 — LES NOTIFICATIONS, CÔTÉ CLIENT
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ MÊME PRINCIPE QUE `tauxHeuresComplementairesService` : ce fichier ne
//    valide rien. Les règles vivent dans `notificationEntreprise.js` (écran)
//    ET dans la migration (base). Ici, on traduit.
//
// ⚠️ LIRE N'EST PAS ÉCHOUER. Zéro notification veut dire « rien à signaler »,
//    le cas normal. Le rendre comme une erreur ferait afficher « panne » sur
//    une entreprise parfaitement à jour.
// ═══════════════════════════════════════════════════════════════════════════

import { db } from '../lib/db'

/**
 * Les notifications que l'administrateur courant n'a pas encore lues.
 *
 * ⚠️ La question posée à la base est « L'AI-JE LUE ? », pas « a-t-elle été
 *    lue ? ». Une entreprise a plusieurs administrateurs : le premier qui
 *    ouvre l'écran ne doit pas faire disparaître l'information pour les autres.
 */
export async function notificationsNonLues({ entrepriseId } = {}) {
  if (!entrepriseId) return { ok: false, motif: 'aucune entreprise', notifications: [] }

  const { data, error } = await db().rpc('encheck_notifications_non_lues', {
    p_enterprise: entrepriseId,
  })
  if (error) return { ok: false, motif: error.message || 'lecture impossible', notifications: [] }

  return { ok: true, notifications: Array.isArray(data) ? data : [] }
}

/** Marque une notification comme lue POUR MOI. */
export async function marquerNotificationLue({ notificationId } = {}) {
  if (!notificationId) return { ok: false, motif: 'aucune notification' }

  const { error } = await db().rpc('encheck_marquer_notification_lue', {
    p_notification: notificationId,
  })
  if (error) return { ok: false, motif: error.message || 'marquage impossible' }
  return { ok: true }
}

/**
 * Applique un acte de changement de fondement **et** prévient l'entreprise.
 *
 * ⚠️ ON APPELLE LA VARIANTE NOTIFIANTE, PAS LA VARIANTE SIMPLE.
 *    `encheck_cf_appliquer` applique en silence — c'est précisément le défaut
 *    que ce round ferme côté voix exceptionnelle. Un écran qui appellerait la
 *    première laisserait un acte régulier et muet.
 *
 * @param {object} options
 * @param {string} options.acteId
 * @param {boolean} [options.sansConfirmation]
 * @param {string} [options.motif]
 */
export async function appliquerEtNotifier({ acteId, sansConfirmation = false, motif = null } = {}) {
  if (!acteId) return { ok: false, motif: 'aucun acte' }

  const { data, error } = await db().rpc('encheck_cf_appliquer_et_notifier', {
    p_acte: acteId,
    p_sans_confirmation: sansConfirmation,
    ...(motif ? { p_motif: motif } : {}),
  })
  if (error) return { ok: false, motif: error.message || 'application impossible' }

  /*  ⚠️ `data` est l'identifiant de la NOUVELLE VERSION produite, pas celui de
      l'acte. Les deux se ressemblent (deux uuid) et les confondre ferait
      pointer l'écran sur la mauvaise ligne : on le nomme. */
  return { ok: true, regleProduiteId: data }
}

/** Confirme ou refuse un acte **et** notifie le superadministrateur du refus. */
export async function confirmerEtNotifier({ acteId, accepter, motif = null } = {}) {
  if (!acteId) return { ok: false, motif: 'aucun acte' }

  const { data, error } = await db().rpc('encheck_cf_confirmer_et_notifier', {
    p_acte: acteId,
    p_accepter: Boolean(accepter),
    ...(motif ? { p_motif: motif } : {}),
  })
  if (error) return { ok: false, motif: error.message || 'confirmation impossible' }

  return { ok: true, etape: data }
}

/**
 * Ouvre un acte de changement de fondement.
 *
 * ⚠️ AUCUNE VALIDATION ICI, ET C'EST VOULU : `verifierEnvoi` garde l'écran,
 *    la fonction SQL garde la base. Recopier les règles une troisième fois
 *    créerait une troisième vérité.
 *
 * @param {object} options
 * @param {string} options.entrepriseId
 * @param {string} options.regleId            la version d'entreprise à promouvoir
 * @param {string} options.fondementReference
 * @param {string} options.fondementArticle
 * @param {string} [options.fondementPreuve]
 * @param {number} options.nouveauTaux
 * @param {string} options.dateEffet          « YYYY-MM-DD », jamais passée
 */
export async function demanderChangementFondement({
  entrepriseId,
  regleId,
  fondementReference,
  fondementArticle,
  fondementPreuve = 'LU',
  nouveauTaux,
  dateEffet,
} = {}) {
  if (!entrepriseId) return { ok: false, motif: 'aucune entreprise' }
  if (!regleId) return { ok: false, motif: 'aucune règle à promouvoir' }

  const { data, error } = await db().rpc('encheck_cf_demander', {
    p_enterprise: entrepriseId,
    p_regle: regleId,
    p_fondement_reference: fondementReference,
    p_fondement_article: fondementArticle,
    p_fondement_preuve: fondementPreuve,
    p_nouveau_taux: nouveauTaux,
    p_date_effet: dateEffet,
  })
  if (error) return { ok: false, motif: error.message || 'demande impossible' }
  return { ok: true, acteId: data }
}

/**
 * Les actes de changement de fondement d'une entreprise.
 *
 * ⚠️ `notifiee_le` est lu : c'est lui qui distingue un acte appliqué d'un acte
 *    appliqué ET annoncé. Sans cette colonne, l'écran ne pourrait pas dire
 *    « l'entreprise n'a pas encore été prévenue ».
 */
export async function actesDeChangementFondement({ entrepriseId } = {}) {
  if (!entrepriseId) return { ok: false, motif: 'aucune entreprise', actes: [] }

  const { data, error } = await db()
    .from('encheck_changements_fondement')
    .select('*')
    .eq('enterprise_id', entrepriseId)
    .order('demandee_le', { ascending: false })

  if (error) return { ok: false, motif: error.message || 'lecture impossible', actes: [] }
  return { ok: true, actes: Array.isArray(data) ? data : [] }
}

/**
 * Le taux d'entreprise en vigueur, avec son identifiant.
 *
 * ⚠️ C'EST LUI QU'ON « PROMEUT » : l'acte a besoin de `regle_id`, pas d'un
 *    montant. Chercher la règle par son taux conduirait à promouvoir la
 *    mauvaise version si deux règles portent le même pourcentage.
 */
export async function regleEntrepriseEnVigueur({ entrepriseId, date = null } = {}) {
  if (!entrepriseId) return { ok: false, motif: 'aucune entreprise', regle: null }

  const { data, error } = await db().rpc('encheck_taux_hc_a_la_date', {
    p_enterprise: entrepriseId,
    ...(date ? { p_date: date } : {}),
  })
  if (error) return { ok: false, motif: error.message || 'lecture impossible', regle: null }

  const ligne = Array.isArray(data) ? data[0] : data
  if (!ligne) return { ok: true, regle: null }
  //  ⚠️ Une convention ne se promeut pas en convention : elle l'est déjà.
  if (ligne.nature !== 'entreprise') {
    return { ok: true, regle: ligne, promouvable: false }
  }
  return { ok: true, regle: ligne, promouvable: true }
}

export default {
  demanderChangementFondement,
  notificationsNonLues,
  marquerNotificationLue,
  appliquerEtNotifier,
  confirmerEtNotifier,
  actesDeChangementFondement,
  regleEntrepriseEnVigueur,
}
