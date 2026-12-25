const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function dateValide(value) {
  if (!ISO_DATE.test(String(value || ''))) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day, 12))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function dateAgeRetraite(dateNaissance, age = 60) {
  if (!dateValide(dateNaissance) || !Number.isInteger(Number(age)) || Number(age) < 1 || Number(age) > 120) return null
  const [year, month, day] = dateNaissance.split('-').map(Number)
  const targetYear = year + Number(age)
  const lastDay = new Date(Date.UTC(targetYear, month, 0, 12)).getUTCDate()
  return `${targetYear}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
}

export function dateAvantMois(dateIso, months) {
  if (!dateValide(dateIso) || !Number.isInteger(Number(months)) || Number(months) < 0 || Number(months) > 1200) return null
  const [year, month, day] = dateIso.split('-').map(Number)
  const cursor = new Date(Date.UTC(year, month - 1 - Number(months), 1, 12))
  const lastDay = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0, 12)).getUTCDate()
  cursor.setUTCDate(Math.min(day, lastDay))
  return cursor.toISOString().slice(0, 10)
}

/** Date de prochaine étape de préparation; ne calcule ni admissibilité ni pension. */
export function prochainRappelRetraite({ dateNaissance, age = 60, leadMonths = [12, 6, 3], aujourdHui = new Date() } = {}) {
  const milestone = dateAgeRetraite(dateNaissance, age)
  if (!milestone || !Array.isArray(leadMonths)) return null
  const today = new Date(aujourdHui)
  if (Number.isNaN(today.getTime())) return null
  const todayIso = today.toISOString().slice(0, 10)
  const candidates = [...new Set(leadMonths.map(Number))]
    .filter(n => Number.isInteger(n) && n >= 1 && n <= 24)
    .map(n => dateAvantMois(milestone, n))
    .filter(Boolean)
    .sort()
  const next = candidates.find(date => date >= todayIso)
  if (next) return { milestoneDate: milestone, reminderDate: next, state: next <= todayIso ? 'due' : 'planned' }
  return milestone >= todayIso ? { milestoneDate: milestone, reminderDate: todayIso, state: 'due' } : null
}
