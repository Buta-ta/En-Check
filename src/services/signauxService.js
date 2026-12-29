// src/services/signauxService.js
// Contrat de la file de travail Radar : la lecture passe par une RPC
// authentifiée; les actions utilisent des RPC séparées qui dérivent l'admin
// depuis la session et contrôlent entreprise, MFA et rôle.

import { supabase } from '../lib/supabase'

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
 * Lit les signaux ouverts et l'état personnel/livraison via la RPC sécurisée.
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

  const { data, error } = await supabase.rpc('radar_signal_worklist_for_admin', {
    p_enterprise: entrepriseId,
    p_family: famille || null,
    p_severity: severite || null,
    p_limit: Math.max(1, Math.min(200, Number(limite) || 50)),
  })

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

  const signaux = Array.isArray(data) ? data : []
  const employeeIds = [...new Set(signaux
    .filter((signal) => signal?.target_type === 'employee' && signal?.target_id)
    .map((signal) => signal.target_id))]

  if (employeeIds.length === 0) return { ok: true, signaux, motif: null, partiel: false }

  const { data: employees, error: employeeError } = await supabase
    .from('employees')
    .select('id, first_name, last_name, photo_url')
    .eq('enterprise_id', entrepriseId)
    .in('id', employeeIds)

  const byId = new Map((employees || []).map((employee) => [employee.id, employee]))
  const enriched = signaux.map((signal) => {
    if (signal?.target_type !== 'employee' || !signal?.target_id) return signal
    const personne = byId.get(signal.target_id) || null
    return {
      ...signal,
      personne_concernee: personne,
      personne_status: employeeError ? 'unavailable' : personne ? 'available' : 'not_found',
    }
  })

  return { ok: true, signaux: enriched, motif: null, partiel: false }
}

export async function marquerSignalLu(signalId) {
  return supabase.rpc('radar_signal_set_personal_state', { p_signal: signalId, p_action: 'read', p_snoozed_until: null })
}

export async function reporterSignal(signalId, until) {
  return supabase.rpc('radar_signal_set_personal_state', { p_signal: signalId, p_action: 'snooze', p_snoozed_until: until })
}

export async function reactiverSignal(signalId) {
  return supabase.rpc('radar_signal_set_personal_state', { p_signal: signalId, p_action: 'unsnooze', p_snoozed_until: null })
}

export async function resoudreSignal(signalId) {
  return supabase.rpc('radar_signal_resolve', { p_signal: signalId })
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
  const dateContrat = d.contract_end_date || d.echeance
  const joursContrat = d.days_remaining ?? d.jours_restants
  if (dateContrat) lignes.push(`Fin de contrat déclarée : ${dateContrat}${joursContrat != null ? ` (dans ${joursContrat} jour(s))` : ''}`)
  if (d.interpretation) lignes.push(`Contexte : ${d.interpretation}`)
  if (d.salaries_sans_bulletin != null) {
    lignes.push(`${d.salaries_sans_bulletin} salarié(s) sans bulletin sur ${d.salaries_actifs}`)
  }

  return { lignes, limite: d.limite_de_la_preuve || null, budget: d.budget || null }
}

export default { lireSignaux, marquerSignalLu, reporterSignal, reactiverSignal, resoudreSignal, resumer, preuveLisible, budgetAttention, FAMILLES, SEVERITES, HORIZONS }
