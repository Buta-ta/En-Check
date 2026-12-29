import { describe, expect, it } from 'vitest'
import { preparerVentilationHeures } from '../ventilationCorrectionHeures'
const legal = () => ({ payable: true, bareme: { source: 'pays', seuilHebdo: 40, palier1Jusqua: 48, tauxPalier1: 12, tauxPalier2: 35, article: '147' }, lignes: [], parSemaine: [{ lundi: '2026-10-05', palier1: 8, palier2: 2 }, { lundi: '2026-10-12', palier1: 1, palier2: 0 }] })
const ligne = () => ({ lundi: '2026-10-05', palier: 'palier2', action: 'ajustement', base: 120, minutes: -30, motif: 'Contrôle employeur' })
describe('préparation de ventilation des heures, sans écriture ni calcul de paie', () => {
  it('distingue ajustement et remplacement, sans modifier les sources ni déduire le taux du fichier', () => {
    const source = legal(); const correction = ligne()
    expect(preparerVentilationHeures({ remunerationLegale: source, lignes: [correction] })).toEqual({ sourceTaux: 'pays', article: '147', apercu: [{ lundi: '2026-10-05', palier: 'palier2', action: 'ajustement', avant: 120, fourni: -30, apres: 90, unite: 'minute', taux: 35, motif: 'Contrôle employeur' }] })
    expect(source.parSemaine[0].palier2).toBe(2)
    expect(preparerVentilationHeures({ remunerationLegale: source, lignes: [{ ...correction, action: 'remplacement', minutes: 0 }] }).apercu[0].apres).toBe(0)
  })
  it('refuse base périmée, semaine absente, duplication et résultats négatifs', () => {
    for (const mauvais of [{ base: 119 }, { lundi: '2026-10-06' }, { lundi: '2026-10-19' }, { minutes: -121 }, { minutes: 1.5 }, { motif: '' }]) {
      expect(() => preparerVentilationHeures({ remunerationLegale: legal(), lignes: [{ ...ligne(), ...mauvais }] })).toThrow()
    }
    expect(() => preparerVentilationHeures({ remunerationLegale: legal(), lignes: [ligne(), ligne()] })).toThrow(/deux fois/)
  })
  it('refuse un barème inconnu ou incohérent plutôt que créer une majoration', () => {
    for (const bareme of [{ source: 'defaut_produit' }, { tauxPalier1: null }, { palier1Jusqua: 40 }]) {
      const source = legal(); Object.assign(source.bareme, bareme)
      expect(() => preparerVentilationHeures({ remunerationLegale: source, lignes: [ligne()] })).toThrow()
    }
    expect(() => preparerVentilationHeures({ remunerationLegale: { ...legal(), payable: false }, lignes: [ligne()] })).toThrow()
  })
  it('borne le premier palier et refuse de qualifier les dimanches ou jours fériés', () => {
    expect(() => preparerVentilationHeures({ remunerationLegale: legal(), lignes: [{ ...ligne(), palier: 'palier1', base: 480, minutes: 1 }] })).toThrow()
    expect(() => preparerVentilationHeures({ remunerationLegale: legal(), lignes: [{ ...ligne(), palier: 'dimanche' }] })).toThrow()
  })
})
