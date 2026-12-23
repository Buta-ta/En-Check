export const LIMITE_SESSION_OUVERTE_MS = 18 * 60 * 60 * 1000

/**
 * A lingering open punch should never keep a live counter running indefinitely.
 * Historical dates are not live; current-day open sessions become review items
 * after a conservative maximum of 18 hours.
 */
export function estSessionOuverteARegulariser(pointage, { jourCourant = true, nowMs = Date.now() } = {}) {
  if (!pointage?.openSessionIn || pointage?.lastOut) return false
  if (!jourCourant) return true
  const startMs = new Date(pointage.openSessionIn.check_time || '').getTime()
  if (!Number.isFinite(startMs) || startMs > nowMs) return true
  return nowMs - startMs > LIMITE_SESSION_OUVERTE_MS
}
