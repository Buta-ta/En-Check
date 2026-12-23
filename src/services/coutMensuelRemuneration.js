// Masse mensuelle d'un salarié, comme la page Rémunérations la calcule
// (« Masse mensuelle »). Copie fidèle de la formule de la page : toute
// modification doit être reportée dans les deux endroits.

export const COMPLEMENTS_REMUNERATION = ['transport_allowance', 'housing_allowance', 'fixed_bonus']

export function nombreRemuneration(v) {
  const n = Number(String(v ?? '').toString().replace(',', '.').replace(/\s/g, ''))
  return Number.isFinite(n) ? n : 0
}

export function coutMensuelRemuneration(f) {
  if (!f) return 0
  const comp = COMPLEMENTS_REMUNERATION.reduce((s, c) => s + nombreRemuneration(f[c]), 0)
  if (f.salary_type === 'hourly') return nombreRemuneration(f.hourly_rate) * nombreRemuneration(f.contract_hours_per_month) + comp
  if (f.salary_type === 'daily') return nombreRemuneration(f.daily_rate) * nombreRemuneration(f.contract_days_per_month) + comp
  return nombreRemuneration(f.base_salary) + comp
}
