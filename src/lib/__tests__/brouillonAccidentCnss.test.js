import { describe, expect, it } from 'vitest'
import { CHAMPS_COMPLEMENTAIRES_CNSS, texteBrouillonAccidentCnss } from '../brouillonAccidentCnss'

describe('Brouillon CNSS local', () => {
  it('reprend les informations disponibles sans les présenter comme vérifiées', () => {
    const texte = texteBrouillonAccidentCnss({
      identites: { employeur: { nom: { statut: 'a_confirmer', valeur: 'Entreprise' }, numeroCnss: { statut: 'conflit' } }, victime: { nom: { statut: 'indisponible' } } },
      accident: { survenu_le: '2026-12-28T17:40', nature: 'chute', debut_arret: '2026-12-29' },
      complements: { lieuAccident: 'Atelier', lesions: 'Coupure' },
    })
    expect(texte).toContain('Document de travail non officiel')
    expect(texte).toContain('Ce brouillon ne transmet aucune déclaration')
    expect(texte).toContain('Entreprise [fiche actuelle — à confirmer]')
    expect(texte).toContain('Valeurs en conflit — à vérifier')
    expect(texte).toContain('Lecture indisponible')
    expect(texte).toContain('Atelier')
    expect(texte).toContain('Coupure')
    expect(texte).toContain('2026-12-29')
  })

  it('ne transforme pas les champs inconnus en réponse négative', () => {
    const texte = texteBrouillonAccidentCnss()
    expect(texte).toContain('Autres victimes : Non renseigné / à vérifier')
    expect(texte).toContain('Rapport de police ou gendarmerie et auteur : Non renseigné / à vérifier')
    expect(new Set(CHAMPS_COMPLEMENTAIRES_CNSS.map(c => c.cle)).size).toBe(CHAMPS_COMPLEMENTAIRES_CNSS.length)
  })
})
