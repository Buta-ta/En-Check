import { supabase } from '../../lib/supabase'
import { nouveauChoixHoraire, preparerChoixHoraire } from '../../lib/choixHoraireFiche'

export function choixPlanningPayload(form, enterpriseId, employeeId, models) {
  const choix = { ...nouveauChoixHoraire(), mode: form.mode, portee: 'habituel', date: '2000-01-01', modeleId: form.schedule_id,
    debut: form.custom_start_time, fin: form.custom_end_time, jours: form.custom_work_days,
    pause: form.custom_has_break, pauseDebut: form.custom_break_start, pauseFin: form.custom_break_end }
  const r = preparerChoixHoraire(choix, { enterpriseId, employeeId: employeeId || 'brouillon', modeles: models })
  if (!r.valide) return { erreurs: r.erreurs }
  const details = { ...(r.parametres.p_details || {}), couleur: form.custom_color }
  return { erreurs: [], payload: { p_enterprise: enterpriseId, p_employee: employeeId || null, p_mode: form.mode, p_modele: form.mode === 'modele' ? form.schedule_id : null, p_details: details } }
}
export async function enregistrerChoixPlanning(payload, employeeId) {
  const { error } = await supabase.rpc('encheck_fiche_planning_affecter', { p_enterprise: payload.p_enterprise, p_employee: employeeId, p_mode: payload.p_mode, p_modele: payload.p_modele, p_details: payload.p_details })
  if (error) throw error
}

