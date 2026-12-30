import { describe, expect, it } from 'vitest'
import { totalHeuresDeclarees } from '../situationHeuresDeclarees'

describe('somme isolée des heures déclarées', () => {
  it('additionne sept journées, y compris les jours sans travail', () => {
    expect(totalHeuresDeclarees(['8', '8', '8', '8', '8', '4', '0'])).toEqual({ ok: true, total: 44 })
    expect(totalHeuresDeclarees(['1,5', '1.25', '0', '0', '0', '0', '0']).total).toBe(2.75)
  })
  it('ne convertit pas les inconnues ou les saisies erronées en zéro', () => {
    for (const valeur of ['', ' ', '-1', '25', '1h30', '1,234', 'Infinity']) {
      expect(totalHeuresDeclarees([valeur, '0', '0', '0', '0', '0', '0']).ok).toBe(false)
    }
    expect(totalHeuresDeclarees(['8']).ok).toBe(false)
  })
})
