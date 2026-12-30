import { describe, expect, it } from 'vitest'
import { ETATS, transitionSuppression as passer } from '../../../supabase/preparations/conventions-suppression/modeleReprise'

describe('modèle isolé de reprise de suppression, sans effet Storage', () => {
  it('exige une réponse et une vérification avant de constater l’absence', () => {
    let etat = passer(ETATS.PREPAREE, 'envoyer')
    expect(() => passer(etat, 'objet_absent')).toThrow()
    etat = passer(etat, 'reponse_recue')
    expect(passer(etat, 'objet_absent')).toBe(ETATS.ABSENCE)
    expect(passer(etat, 'objet_present')).toBe(ETATS.A_EXAMINER)
    expect(passer(etat, 'verification_impossible')).toBe(ETATS.A_EXAMINER)
  })
  it('ne relance pas après perte de réponse ou observation prématurée', () => {
    const etat = passer(passer(ETATS.PREPAREE, 'envoyer'), 'reponse_ambigue')
    for (const evenement of ['envoyer', 'objet_absent', 'objet_present', 'expiration', 'annuler']) expect(() => passer(etat, evenement)).toThrow()
    expect(passer(etat, 'reponse_recue')).toBe(ETATS.VERIFICATION)
  })
  it('interdit les doubles appels et toute reprise implicite après examen', () => {
    for (const etat of [ETATS.EN_COURS, ETATS.VERIFICATION, ETATS.A_EXAMINER, ETATS.ABSENCE]) expect(() => passer(etat, 'envoyer')).toThrow()
    expect(passer(ETATS.PREPAREE, 'annuler')).toBe(ETATS.A_EXAMINER)
  })
})
