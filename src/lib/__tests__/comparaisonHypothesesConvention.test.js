import { describe, expect, it } from 'vitest'
import { afficherMontantHypothese, comparerHypothesesConvention } from '../comparaisonHypothesesConvention'

describe('comparaison manuelle isolée', () => {
  it('soustrait les montants en centièmes sans préjuger du sens', () => {
    const positif = comparerHypothesesConvention({ actuel: '0,10', hypothese: '0.30' })
    expect(positif.ecart).toBe(20)
    expect(positif.sansEffetPaie).toBe(true)
    const negatif = comparerHypothesesConvention({ actuel: '1000', hypothese: '999,99' })
    expect(negatif.ecart).toBe(-1)
    expect(afficherMontantHypothese(negatif.ecart)).toBe('−0,01')
    expect(comparerHypothesesConvention({ actuel: '0', hypothese: '0' }).ecart).toBe(0)
  })
  it.each(['', '-1', '1.005', '1e3', '1000000000', 'a', '0,', '1 000'])('refuse une valeur invalide %s', (valeur) => {
    expect(comparerHypothesesConvention({ actuel: valeur, hypothese: '10' }).ok).toBe(false)
  })
  it('accepte la limite en conservant la précision', () => {
    const result = comparerHypothesesConvention({ actuel: '0', hypothese: '999999999,99' })
    expect(result.ecart).toBe(99999999999)
    expect(result.ok).toBe(true)
  })
})
