// src/services/signauxService.js
// ═══════════════════════════════════════════════════════════════════════════
// 🛡️ ROUND 194 — LIRE LES SIGNAUX DU RADAR (R1-fin, LECTURE SEULE)
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUE CE SERVICE A LE DROIT DE FAIRE, ET RIEN DE PLUS.
//
//   LECTURE. L'audit est formel : « aucune interface » — `radar_signals`
//   n'apparaît dans aucun fichier de `src/` hors test. Sept détecteurs
//   produisent maintenant des signaux que PERSONNE NE LIT. Une bouteille à la
//   mer mieux remplie reste une bouteille à la mer.
//
//   Ce service ouvre la bouteille. Il ne la remplit pas : aucun détecteur n'est
//   appelé depuis le navigateur. Les détecteurs sont `SECURITY DEFINER` et
//   révoqués pour `authenticated` — un écran qui pourrait les déclencher
//   produirait des signaux à volonté, et le Radar deviendrait un générateur de
//   bruit.
//
// ⚠️ ET LE BUDGET D'ATTENTION (D4) N'EST PAS TRANCHÉ. On le DIT à l'écran,
//   pas dans un commentaire que personne ne lit. Trois alertes par mois est un
//   chiffre de travail, pas une décision produit. L'écran doit l'afficher
//   comme provisoire — sinon il présente une décision non prise comme un
//   acquis, exactement ce que l'audit reproche à la v1.
//
// ⚠️ POURQUOI PAS DE `select('*')`. Le `data` d'un signal porte sa preuve
//   (dates, écarts, identifiants). `SELECT *` ferait transiter des champs qu'on
//   n'affiche pas et qui pourraient dériver. On nomme les colonnes : ce qui
//   n'est pas nommé ne changera pas sous les pieds de l'écran.
// ═══════════════════════════════════════════════════════════════════════════

import { supabase } from '../lib/supabase'

const COLONNES = [
  'id',
  'signal_code',
  'family',
  'horizon',
  'severity',
  'target_type',
  'target_id',
  'title',
  'detail',
  'recommended_action',
  'detected_at',
  'valid_until',
  'status',
  'feedback',
  'data',
].join(', ')

/**
 * Les familles, telles que la base les contraint.
 * ⚠️ Cette liste vient du `CHECK` de `radar_signals`, pas d'une envie d'écran :
 *    une famille ajoutée en base sans être ajoutée ici disparaîtrait de
 *    l'interface sans que personne ne le voie.
 */
export const FAMILLES = [
  { code: 'presence', label: 'Présence' },
  { code: 'charge', label: 'Charge' },
  { code: 'rh', label: 'Ressources humaines' },
  { code: 'cout', label: 'Coût' },
]

export const SEVERITES = [
  { code: 'critical', label: 'Critique' },
  { code: 'warning', label: 'À surveiller' },
  { code: 'info', label: 'Information' },
]

export const HORIZONS = [
  { code: 'now', label: 'Maintenant' },
  { code: 'soon', label: 'Bientôt' },
  { code: 'month', label: 'Ce mois' },
]

/** Le budget d'attention, tel que la base le déclare (D4 non tranchée). */
export function budgetAttention() {
  return {
    parMois: 3,
    statut: 'provisoire',
    motif:
      'Le budget d’attention n’est pas tranché : trois alertes par mois est la valeur de travail, pas une décision.',
  }
}

/**
 * Lit les signaux ouverts d'une entreprise.
 *
 * @param {object} options
 * @param {string} options.entrepriseId
 * @param {string} [options.famille]  filtre par famille
 * @param {string} [options.severite] filtre par sévérité
 * @param {number} [options.limite]
 * @returns {Promise<{ok: boolean, signaux: Array, motif: string|null, partiel: boolean}>}
 */
export async function lireSignaux({
  entrepriseId,
  famille = null,
  severite = null,
  limite = 50,
} = {}) {
  if (!entrepriseId) {
    return { ok: false, signaux: [], motif: 'Entreprise non identifiée.', partiel: false }
  }

  let q = supabase
    .from('radar_signals')
    .select(COLONNES)
    .eq('enterprise_id', entrepriseId)
    .eq('status', 'open')
    .order('detected_at', { ascending: false })
    .limit(Math.max(1, Math.min(200, Number(limite) || 50)))

  if (famille) q = q.eq('family', famille)
  if (severite) q = q.eq('severity', severite)

  const { data, error } = await q

  if (error) {
    /*  ⚠️ ON NE REND PAS UNE LISTE VIDE EN CAS D'ERREUR. Une liste vide se lit
        « aucun problème » — c'est le mensonge le plus coûteux de cet écran.
        L'appelant reçoit `ok: false` et peut le dire. */
    return {
      ok: false,
      signaux: [],
      motif: 'Les signaux n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a pas.',
      partiel: false,
    }
  }

  return { ok: true, signaux: Array.isArray(data) ? data : [], motif: null, partiel: false }
}

/**
 * Compte les signaux ouverts par sévérité, pour le résumé d'en-tête.
 * ⚠️ Calculé à partir des lignes lues, pas d'un second appel : deux appels
 *    pourraient diverger entre eux et l'écran afficherait un total qui ne
 *    correspond à aucune liste.
 */
export function resumer(signaux = []) {
  const liste = Array.isArray(signaux) ? signaux : []
  return {
    total: liste.length,
    critiques: liste.filter((s) => s.severity === 'critical').length,
    avertissements: liste.filter((s) => s.severity === 'warning').length,
    informations: liste.filter((s) => s.severity === 'info').length,
  }
}

/**
 * Le texte de la preuve, lisible, pour un signal donné.
 * ⚠️ On n'invente RIEN. `limite_de_la_preuve` est rendue telle quelle : c'est
 *    la phrase par laquelle le détecteur dit ce qu'il ne prouve pas.
 */
export function preuveLisible(signal) {
  const d = signal?.data || {}
  const lignes = []

  if (d.date) lignes.push(`Jour concerné : ${d.date}`)
  if (d.debut && d.fin) lignes.push(`Série : du ${d.debut} au ${d.fin}`)
  if (d.jours_consecutifs != null) lignes.push(`${d.jours_consecutifs} jours consécutifs pour un seuil de ${d.seuil}`)
  if (d.lundi) lignes.push(`Semaine du ${d.lundi}`)
  if (d.heures != null) lignes.push(`${d.heures} h travaillées pour un plafond de ${d.seuil} h`)
  if (d.depassement != null) lignes.push(`Dépassement : ${d.depassement} h`)
  if (d.pointages_incomplets > 0) {
    lignes.push(`${d.pointages_incomplets} pointage(s) incomplet(s), non comptés faute de sortie`)
  }
  if (d.device_id) lignes.push(`Borne : ${d.device_id}`)
  if (d.heures_depuis_expiration != null) lignes.push(`Inactive depuis ${d.heures_depuis_expiration} h`)
  if (d.dernier_pointage) lignes.push(`Dernier pointage : ${d.dernier_pointage}`)
  if (d.jours_silence != null) lignes.push(`${d.jours_silence} jours sans badge`)
  if (d.ecart_secondes != null) lignes.push(`${d.ecart_secondes} s entre les deux badges`)
  if (d.echeance) lignes.push(`Échéance : ${d.echeance} (dans ${d.jours_restants} jour(s))`)
  if (d.salaries_sans_bulletin != null) {
    lignes.push(`${d.salaries_sans_bulletin} salarié(s) sans bulletin sur ${d.salaries_actifs}`)
  }

  return { lignes, limite: d.limite_de_la_preuve || null, budget: d.budget || null }
}

export default { lireSignaux, resumer, preuveLisible, budgetAttention, FAMILLES, SEVERITES, HORIZONS }
