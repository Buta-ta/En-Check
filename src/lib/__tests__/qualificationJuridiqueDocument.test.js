import { describe, expect, it } from 'vitest'
import { contexteJuridiqueDocument } from '../qualificationJuridiqueDocument'

describe('contexteJuridiqueDocument', () => {
  it('ne qualifie jamais un document à partir d’une famille vide', () => {
    expect(contexteJuridiqueDocument({ codePays: 'BJ' }).etat).toBe('non_qualifie')
  })

  it('fournit le repère CDD béninois à partir de la règle et de sa source lue', () => {
    const contexte = contexteJuridiqueDocument({ codePays: 'BJ', typeDocument: 'cdd' })
    expect(contexte.etat).toBe('regle_disponible')
    expect(contexte.regle.cle).toBe('cdd_terme')
    expect(contexte.regle.article).toBe('loi 2017-05, art. 12')
    expect(contexte.source.cle).toBe('loi_2017_05')
    expect(contexte.statutPreuve).toBe('LU')
    expect(contexte.action).toContain('circuit papier')
    expect(contexte.avertissement).toContain('ne vérifie ni le contenu')
  })

  it('refuse d’appliquer le droit béninois si le pays manque ou diffère', () => {
    expect(contexteJuridiqueDocument({ typeDocument: 'cdd' }).etat).toBe('pays_manquant')
    const horsBenin = contexteJuridiqueDocument({ codePays: 'CG', typeDocument: 'cdd' })
    expect(horsBenin.etat).toBe('pays_non_couvert')
    expect(horsBenin.message).toContain('Aucune règle béninoise')
  })

  it('ne présente pas la règle du CDD pour un CDI ni pour les autres types', () => {
    expect(contexteJuridiqueDocument({ codePays: 'BJ', typeDocument: 'cdi' }).etat).toBe('hors_perimetre')
    expect(contexteJuridiqueDocument({ codePays: 'BJ', typeDocument: 'temps_partiel' }).etat).toBe('hors_perimetre')
  })
})
