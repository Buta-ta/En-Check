import { describe, expect, it } from 'vitest'
import { etatMeteo } from '../MeteoVase'

describe('etatMeteo : codes WMO Open-Meteo', () => {
  it('ramène les codes aux états affichés', () => {
    expect(etatMeteo(0)).toBe('degage')
    expect(etatMeteo(1)).toBe('degage')
    expect(etatMeteo(2)).toBe('nuageux')
    expect(etatMeteo(45)).toBe('brouillard')
    expect(etatMeteo(61)).toBe('pluie')
    expect(etatMeteo(81)).toBe('averses')
    expect(etatMeteo(95)).toBe('orage')
  })
})
