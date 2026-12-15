// Résumé volontairement conservateur d'un horaire HABITUEL enregistré.
// Ne préjuge pas des absences ni des dérogations locales aux journées.
const HEURE = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/
const indisponible = 'Horaire habituel à vérifier dans Planning.'
const joursNoms = ['', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.']

function complet(plan) {
  return plan && HEURE.test(plan.start_time || '') && HEURE.test(plan.end_time || '') &&
    plan.start_time.slice(0, 5) !== plan.end_time.slice(0, 5) &&
    Array.isArray(plan.work_days) && plan.work_days.length > 0 &&
    plan.work_days.every(j => Number.isInteger(j) && j >= 1 && j <= 7) &&
    (plan.has_break === false || (plan.has_break === true && HEURE.test(plan.break_start || '') && HEURE.test(plan.break_end || '')))
}
function message(type, nom, plan) {
  const jours = [...new Set(plan.work_days)].sort((a, b) => a - b).map(j => joursNoms[j]).join(', ')
  return `${type}${nom ? ` · ${nom}` : ''} : ${jours}, ${plan.start_time.slice(0, 5)}–${plan.end_time.slice(0, 5)}`
}
export function resumerHoraireHabituel(data) {
  if (!data || data.enabled !== true) return data?.enabled === false ? 'Planning non activé pour cette entreprise.' : indisponible
  if (!Array.isArray(data.assignments) || !Array.isArray(data.models)) return indisponible
  if (data.assignments.some(a => a.is_active !== true && a.is_active !== false)) return indisponible
  const affectations = data.assignments.filter(a => a.is_active === true)
  if (affectations.length > 1) return indisponible
  const affectation = affectations[0]
  if (affectation?.use_custom_hours === true) {
    const plan = { start_time: affectation.custom_start_time, end_time: affectation.custom_end_time,
      work_days: affectation.custom_work_days, has_break: affectation.custom_has_break,
      break_start: affectation.custom_break_start, break_end: affectation.custom_break_end }
    return complet(plan) ? message('Horaire personnel habituel', null, plan) : 'Horaire personnel incomplet : à vérifier dans Planning.'
  }
  const plans = data.models.filter(p => p.is_active === true)
  let plan
  let type
  if (affectation?.schedule_id) {
    plan = plans.find(p => p.id === affectation.schedule_id)
    type = 'Modèle attribué'
  } else {
    // Les lecteurs existants n'ordonnent pas tous les modèles de la même
    // manière : un seul modèle général non daté est le seul cas non ambigu.
    if (plans.length === 0) return 'Aucun horaire habituel confirmé.'
    if (plans.length !== 1 || plans[0].is_default !== true) return indisponible
    plan = plans[0]
    type = 'Planning général'
  }
  if (!plan || plan.valide_du || plan.valide_au || !complet(plan)) return indisponible
  return message(type, plan.name, plan)
}
