import { describe, expect, it } from 'vitest'
import { estSessionOuverteARegulariser, LIMITE_SESSION_OUVERTE_MS } from './staleOpenAttendance'

describe('sessions de pointage ouvertes', () => {
  const nowMs = Date.parse('2026-12-23T12:00:00.000Z')
  const pointage = checkTime => ({ openSessionIn: { check_time: checkTime }, lastOut: null })

  it('ne traite pas une entrée récente du jour comme une sortie oubliée', () => {
    expect(estSessionOuverteARegulariser(pointage('2026-12-23T08:00:00.000Z'), { jourCourant: true, nowMs })).toBe(false)
  })

  it('arrête le direct pour une session qui dépasse la limite de sûreté', () => {
    const start = new Date(nowMs - LIMITE_SESSION_OUVERTE_MS - 1).toISOString()
    expect(estSessionOuverteARegulariser(pointage(start), { jourCourant: true, nowMs })).toBe(true)
  })

  it('traite une session historique comme une anomalie à vérifier', () => {
    expect(estSessionOuverteARegulariser(pointage('2026-12-15T08:00:00.000Z'), { jourCourant: false, nowMs })).toBe(true)
  })

  it('ignore les sessions déjà clôturées', () => {
    expect(estSessionOuverteARegulariser({ ...pointage('2026-12-15T08:00:00.000Z'), lastOut: { check_time: nowMs } }, { jourCourant: false, nowMs })).toBe(false)
  })
})
