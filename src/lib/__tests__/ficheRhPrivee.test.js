import { describe, it, expect } from 'vitest'
import { DEFAUT_RH, normaliserProfilRh, profilRhDepuisFormulaire } from '../ficheRhPrivee'

describe('compléments RH de la fiche', () => {
  it('garde distincts les valeurs absentes et les réponses négatives', () => {
    const data = normaliserProfilRh({ handicap: 'non', non_resident: 'oui', distance_travail: '0' })
    expect(data.handicap).toBe('non')
    expect(data.non_resident).toBe('oui')
    expect(data.distance_travail).toBe('0')
    expect(data.passport_number).toBe('')
  })
  it('conserve les langues et compétences et ne transmet pas les autres données de fiche', () => {
    const profil = profilRhDepuisFormulaire({ ...DEFAUT_RH, langues: [{ nom: 'Fon', niveau: 'courant' }], competences: ['Gestion'], first_name: 'A', pin: '1234' })
    expect(normaliserProfilRh(profil).langues).toEqual([{ nom: 'Fon', niveau: 'courant' }])
    expect(profil.competences).toEqual(['Gestion'])
    expect(profil).not.toHaveProperty('pin')
    expect(profil).not.toHaveProperty('first_name')
  })
  it('ignore les valeurs mal formées sans planter la fiche', () => {
    expect(normaliserProfilRh({ langues: null, handicap: true, historique_pro: 'abc' })).toEqual(DEFAUT_RH)
  })
})
