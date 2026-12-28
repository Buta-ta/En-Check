const MAX_AGE_MS = 90_000
const RETENTION_MS = 7 * 86400_000

/** Emits only fresh, unread warning/critical Radar notices, once per admin. */
export function emettreToastsRadar(signals, { adminId, now = Date.now(), toastFn, storage = globalThis.localStorage } = {}) {
  if (!adminId || typeof toastFn !== 'function' || !storage) return []
  const key = `radar_toasts_${adminId}`
  let seen = {}
  try { seen = JSON.parse(storage.getItem(key) || '{}') || {} } catch { seen = {} }
  const fresh = (signals || []).filter((n) => n && n.radarSignalId && !n.read && n.priority !== 'low'
    && Number.isFinite(new Date(n.timestamp).getTime()) && now - new Date(n.timestamp).getTime() < MAX_AGE_MS
    && !seen[n.radarSignalId])
  for (const n of fresh) {
    toastFn(n.title, { id: `radar-toast-${n.radarSignalId}`, duration: 7000, icon: '⚠️' })
    seen[n.radarSignalId] = now
  }
  try { storage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries(seen).filter(([, at]) => now - at < RETENTION_MS)))) } catch { /* Storage may be blocked. */ }
  return fresh
}
