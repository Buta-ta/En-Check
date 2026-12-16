import { supabase } from '../../lib/supabase'
import { nouveauChoixHoraire, preparerChoixHoraire } from '../../lib/choixHoraireFiche'
import { enregistrerSemaine } from '../../../supabase/preparations/horaires/editeurSemaine'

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

// L'identité n'existe qu'après création de la fiche : l'écriture séparée peut
// échouer et doit alors être signalée comme sauvegarde partielle à l'appelant.
export async function enregistrerBrouillonPlanning(brouillon, enterpriseId, employeeId, versionne) {
  if (!brouillon || !enterpriseId || !employeeId || (brouillon.type === 'versionne') !== versionne) throw new Error('Planning indisponible')
  if (versionne) {
    if (brouillon.enterpriseId !== enterpriseId) throw new Error('Planning indisponible')
    await enregistrerSemaine(supabase, { enterpriseId, employeeId, effet: brouillon.effet, jours: brouillon.jours, version: null })
  } else {
    if (brouillon.payload?.p_enterprise !== enterpriseId) throw new Error('Planning indisponible')
    await enregistrerChoixPlanning(brouillon.payload, employeeId)
  }
}

