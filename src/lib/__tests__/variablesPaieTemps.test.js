import { describe, expect, it } from 'vitest'
import { preparerCorrectionTemps } from '../variablesPaieTemps'

const absence = { type: 'absence', action: 'remplacement', base: 2, quantite: 1, motif: 'Correction vérifiée' }
describe('préparation de corrections de temps, sans écriture', () => {
  it('distingue remplacement et ajustement en jours', () => {
    expect(preparerCorrectionTemps(absence)).toMatchObject({ unite: 'jour', avant: 2, fourni: 1, apres: 1 })
    expect(preparerCorrectionTemps({ ...absence, action: 'ajustement', quantite: -0.5 })).toMatchObject({ avant: 2, fourni: -0.5, apres: 1.5 })
    expect(preparerCorrectionTemps({ ...absence, quantite: 0 }).apres).toBe(0)
  })
  it('refuse l’absence de référence, les arrondis et un résultat négatif', () => {
    for (const correction of [{ base: null }, { base: -1 }, { quantite: 0.001 }, { action: 'ajustement', quantite: -3 }, { quantite: -1 }]) {
      expect(() => preparerCorrectionTemps({ ...absence, ...correction })).toThrow()
    }
  })
  it('exige des minutes entières et une qualification explicite sans inventer de taux', () => {
    const heures = { ...absence, type: 'heures_supplementaires', base: 60, quantite: 90, qualification: 'palier-a-confirmer' }
    expect(preparerCorrectionTemps(heures)).toMatchObject({ unite: 'minute', avant: 60, apres: 90, qualification: 'palier-a-confirmer' })
    expect(() => preparerCorrectionTemps({ ...heures, qualification: '' })).toThrow()
    expect(() => preparerCorrectionTemps({ ...heures, quantite: 1.5 })).toThrow()
  })
  it('exige un motif et un traitement explicites', () => {
    expect(() => preparerCorrectionTemps({ ...absence, motif: ' ' })).toThrow()
    expect(() => preparerCorrectionTemps({ ...absence, action: 'automatique' })).toThrow()
  })
})
