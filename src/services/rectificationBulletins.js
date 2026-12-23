// ═══════════════════════════════════════════════════════════════════════════
// 🔁 RECTIFIER UN BULLETIN — la même logique que la remise, mais nommée
//
// CE MODULE NE CALCULE RIEN. Il prend un bulletin recalculé (par
// `PayrollService.buildPayrollSlip`, dans l'application, avec les règles du
// pays) et l'écrit À CÔTÉ de l'original.
//
// ⚠️ POURQUOI IL EXISTE SÉPARÉMENT DE `payrollDelivery`
//    `publishPayrollBatch` sert le cas NORMAL : la première remise d'une
//    période. Il tolère désormais la rectification, mais son vocabulaire est
//    celui de l'envoi (« ce lot part aux salariés »). Une correction d'un
//    document déjà remis est un acte différent : elle doit être nommée, et
//    elle doit pouvoir dire POURQUOI. On ne réutilise pas le bouton « Envoyer »
//    pour ça — c'est comme ça qu'on écrase un bulletin en croyant l'envoyer.
//
// ⚠️ CE QUE CETTE FONCTION REFUSE, ET POURQUOI
//    · Un bulletin qui n'est pas vivant : on ne corrige pas un document déjà
//      remplacé. La chaîne de preuve deviendrait un empilement.
//    · Un bulletin qui est déjà une rectification : la base le refuse aussi
//      (déclencheur), mais on le dit ici avant d'écrire.
//    · Un motif vide : une rectification sans motif est un écart sans
//      explication, donc invérifiable.
// ═══════════════════════════════════════════════════════════════════════════

import { supabase } from '../lib/supabase'

export class RectificationRefusee extends Error {
  constructor(message) { super(message); this.name = 'RectificationRefusee' }
}

/**
 * Écrit une rectification à côté de son original.
 *
 * @param {string} originalId  le bulletin remis à corriger
 * @param {object} champs      les montants recalculés (mêmes clés que la ligne)
 * @param {{motif: string}} options  le motif est OBLIGATOIRE
 */
export async function rectifierBulletin(originalId, champs = {}, { motif } = {}) {
  if (!motif || !String(motif).trim()) {
    throw new RectificationRefusee(
      'Une rectification doit dire pourquoi (motif). Sans motif, l’écart est invérifiable dans six mois.',
    )
  }

  const { data: original, error: lectureError } = await supabase
    .from('employee_payslips')
    .select('id, enterprise_id, employee_id, period_start, period_end, is_rectification, est_vivant, slip_number')
    .eq('id', originalId)
    .single()

  if (lectureError || !original) {
    throw new RectificationRefusee(
      `Bulletin d’origine introuvable (${lectureError?.message || 'aucune ligne'}). Aucune rectification n’a été écrite.`,
    )
  }

  if (original.is_rectification) {
    throw new RectificationRefusee(
      'Ce bulletin est déjà une rectification : corrigez l’original, pas une correction.',
    )
  }

  if (original.est_vivant === false) {
    throw new RectificationRefusee(
      `Ce bulletin a déjà été remplacé${original.slip_number ? ` (${original.slip_number})` : ''}. Corrigez celui qui occupe la période aujourd’hui.`,
    )
  }

  // L'écriture passe par une RPC transactionnelle, sous RLS ; l'identité et
  // l'original sont vérifiés de nouveau par le serveur.
  const { data, error } = await supabase.rpc('encheck_paie_rectification_historique_v1', {
    p_original: original.id, p_champs: champs, p_motif: String(motif).trim(),
  })
  if (error) throw new RectificationRefusee(error.message)
  if (!data) throw new RectificationRefusee('Rectification non confirmée.')
  return data
}
