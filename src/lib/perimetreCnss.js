// Périmètre indicatif des données visibles, non preuve d'exhaustivité RLS.
export function analyserPerimetreCnss({ salaries, bulletins, selection, debut, fin }) {
  const visiblePeriode = b => b.is_deleted !== true && (!b.period_start || !b.period_end || (b.period_start <= fin && b.period_end >= debut))
  const concernes = salaries.filter(s => bulletins.some(b => b.employee_id === s.id && visiblePeriode(b)) ||
    !((s.hire_date && s.hire_date > fin) || (s.date_depart_effectif && s.date_depart_effectif < debut)))
  const ids = new Set(selection.map(s => s.id))
  const exclus = concernes.filter(s => !ids.has(s.id))
  const bulletinSansFiche = bulletins.some(b => visiblePeriode(b) && !salaries.some(s => s.id === b.employee_id))
  return { concernes, exclus, bulletinSansFiche, partiel: exclus.length > 0 || bulletinSansFiche }
}
