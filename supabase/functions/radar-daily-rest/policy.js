const HOUR_MS = 3600000

export function signalConfigEnabled(config) {
  return config?.enabled !== false
}

export function calculerReposQuotidien(pointages, minimumHeures) {
  const minimum = Number(minimumHeures)
  if (!Number.isFinite(minimum) || minimum <= 0 || minimum > 24) {
    return { status: 'unavailable', reason: 'minimum_not_configured', gap: null }
  }
  const events = (Array.isArray(pointages) ? pointages : [])
    .filter((row) => row?.check_time && row.is_auto_closed !== true && !row.estimation_remplacee_le)
    .map((row) => ({ ...row, at: new Date(row.check_time).getTime(), type: String(row.check_type || '').toLowerCase() }))
    .filter((row) => Number.isFinite(row.at))
    .sort((a, b) => a.at - b.at || String(a.id).localeCompare(String(b.id)))
  const priorExit = events.filter((event) => ['out', 'o', 'sortie'].includes(event.type)).at(-1)
  const latestEntry = events.filter((event) => ['in', 'i', 'entree', 'entrée'].includes(event.type)).at(-1)
  if (!priorExit || !latestEntry || latestEntry.at <= priorExit.at) {
    return { status: 'unavailable', reason: 'insufficient_complete_attendance_evidence', gap: null }
  }
  const hours = Math.round(((latestEntry.at - priorExit.at) / HOUR_MS) * 100) / 100
  return {
    status: hours < minimum ? 'violation' : 'compliant',
    reason: null,
    gap: { start: priorExit.check_time, end: latestEntry.check_time, hours, minimum },
  }
}
