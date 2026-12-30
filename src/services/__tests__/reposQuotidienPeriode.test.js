import { describe, expect, it } from 'vitest'
import { evaluerReposDuJour, valeurSocleRegleApplicable } from '../chargerDureeTravailPeriode'

const pointages = [
  { check_time: '2026-12-27T09:03:20Z', check_type: 'in' },
  { check_time: '2026-12-27T21:36:00Z', check_type: 'out' },
  { check_time: '2026-12-28T02:18:23Z', check_type: 'in' },
]
const employe = { id: 'employee-1', enterprises: { timezone: 'Africa/Porto-Novo' } }
const resolutionSansRegle = { valeur: null, origine: 'aucune' }

describe('consommation d’une règle socle dans le calcul de période', () => {
  const lien = {
    sourceId: 's1', countryCode: 'BJ', role: 'fondement', article: 'art. 142',
    sourceVersion: 'v1', proofStatus: 'text_read', applicability: 'established',
    supportType: 'official_copy', independenceStatus: 'unknown', versionStatus: 'in_force_confirmed',
    effectiveFrom: '2026-01-01', effectiveTo: null, amendmentStatus: 'none_confirmed',
    humanReviewStatus: 'approved_for_scope', reviewedBy: 'fixture-reviewer', reviewedAt: '2026-01-02', reviewScope: 'fixture only',
  }
  it('lit seulement la valeur portant un lien fondement admissible par règle', () => {
    expect(valeurSocleRegleApplicable([{ domaine: 'temps_travail', cle: 'duree_hebdomadaire', valeur: 40, sources: [lien] }], 'BJ', 'temps_travail', 'duree_hebdomadaire')).toBe(40)
  })
  it('refuse une ligne sans lien, corroboration seule ou applicabilité inconnue', () => {
    expect(valeurSocleRegleApplicable([{ domaine: 'temps_travail', cle: 'duree_hebdomadaire', valeur: 40, sources: [] }], 'BJ', 'temps_travail', 'duree_hebdomadaire')).toBeNull()
    expect(valeurSocleRegleApplicable([{ domaine: 'temps_travail', cle: 'duree_hebdomadaire', valeur: 40, sources: [{ ...lien, role: 'corroboration' }] }], 'BJ', 'temps_travail', 'duree_hebdomadaire')).toBeNull()
    expect(valeurSocleRegleApplicable([{ domaine: 'temps_travail', cle: 'duree_hebdomadaire', valeur: 40, sources: [{ ...lien, applicability: 'unknown' }] }], 'BJ', 'temps_travail', 'duree_hebdomadaire')).toBeNull()
  })
})

describe('Alerte quotidienne intégrée au calcul des périodes', () => {
  it('applique une règle personnelle effective avant le réglage général', () => {
    const resultat = evaluerReposDuJour({
      pointages,
      employe,
      date: '2026-12-28',
      resolution: { valeur: 8, origine: 'employe', dateEffet: '2026-11-28', verrouille: true },
      seuilEntreprise: 10,
    })
    expect(resultat.alerte).toBe(true)
    expect(resultat.minimum).toBe(8)
    expect(resultat.origine).toBe('employe')
    expect(resultat.ecart.heures).toBe(4.71)
  })

  it('utilise le seuil général de pointage si aucune règle versionnée ne s’applique', () => {
    const resultat = evaluerReposDuJour({
      pointages,
      employe,
      date: '2026-12-28',
      resolution: resolutionSansRegle,
      seuilEntreprise: 6,
    })
    expect(resultat.alerte).toBe(true)
    expect(resultat.minimum).toBe(6)
    expect(resultat.origine).toBe('reglage_pointage')
  })

  it('ne transforme pas une erreur d’accès en seuil par défaut ni en conformité', () => {
    const resultat = evaluerReposDuJour({
      pointages,
      employe,
      date: '2026-12-28',
      erreur: 'Accès refusé',
      seuilEntreprise: 6,
    })
    expect(resultat.disponible).toBe(false)
    expect(resultat.alerte).toBe(false)
  })
})
