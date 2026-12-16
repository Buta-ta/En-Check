import { describe, expect, it } from 'vitest'
import { analyserParametresPointage } from '../../../supabase/preparations/horaires/parametresCalcul'

const debut = '2027-01-04', fin = '2027-01-06'
const connu = (bascule, tolerance_minutes = null, source = 'general') => ({ etat: 'connu', source, bascule, tolerance_minutes })
const lecture = () => ({ etat: 'disponible', parametresParJour: {
  '2027-01-04': connu('04:00:00', 15),
  '2027-01-05': connu('04:00:00.000000', 0, 'modele'),
  '2027-01-06': connu('04:00:00', null, 'personnel'),
} })
const analyser = r => analyserParametresPointage(r, { debut, fin })

describe('paramètres datés pour un éventuel calcul de pointage', () => {
  it('conserve les tolérances datées et ne transforme pas un null connu en valeur arbitraire', () => {
    const l = lecture(), avant = structuredClone(l)
    expect(analyser(l)).toEqual({ etat: 'disponible', basculeMinutes: 240, tolerancesParJour: {
      '2027-01-04': 15, '2027-01-05': 0, '2027-01-06': null,
    } })
    expect(l).toEqual(avant)
  })
  it('traite uniquement une bascule null connue comme minuit', () => {
    const l = lecture()
    l.parametresParJour['2027-01-04'] = connu(null)
    l.parametresParJour['2027-01-05'] = connu('00:00:00')
    l.parametresParJour['2027-01-06'] = connu(null)
    expect(analyser(l)).toMatchObject({ etat: 'disponible', basculeMinutes: 0 })
    l.parametresParJour['2027-01-05'] = { etat: 'inconnu' }
    expect(analyser(l)).toEqual({ etat: 'incomplet', joursInconnus: ['2027-01-05'] })
  })
  it('refuse une bascule qui change, que le moteur actuel ne peut pas représenter', () => {
    const l = lecture(); l.parametresParJour['2027-01-05'].bascule = '05:00:00'
    expect(analyser(l)).toEqual({ etat: 'incompatible', raison: 'bascules_differentes' })
  })
  it.each(['04:00:01', '04:00:00.000001', '24:00:00'])('ne tronque pas la bascule %s', bascule => {
    const l = lecture(); l.parametresParJour['2027-01-05'].bascule = bascule
    expect(analyser(l)).toEqual({ etat: 'incompatible', raison: 'precision_bascule', joursIncompatibles: ['2027-01-05'] })
  })
  it('ne rend aucune valeur exploitable en cas de jour inconnu même si un autre est incompatible', () => {
    const l = lecture(); l.parametresParJour['2027-01-04'] = { etat: 'inconnu' }; l.parametresParJour['2027-01-05'].bascule = '05:00:01'
    expect(analyser(l)).toEqual({ etat: 'incomplet', joursInconnus: ['2027-01-04'] })
  })
  it('refuse les données et périodes manquantes ou invalides', () => {
    const l = lecture(); delete l.parametresParJour['2027-01-05']
    expect(() => analyser(l)).toThrow('Paramètres indisponibles')
    expect(() => analyserParametresPointage(lecture(), { debut: '2027-02-30', fin })).toThrow('Période indisponible')
    expect(() => analyserParametresPointage(lecture(), { debut: fin, fin: debut })).toThrow('Période indisponible')
    expect(analyser({ etat: 'desactive' })).toEqual({ etat: 'desactive' })
    const invalide = lecture(); invalide.parametresParJour['2027-01-05'].tolerance_minutes = 1.5
    expect(() => analyser(invalide)).toThrow('Paramètres indisponibles')
  })
})
