import { describe, expect, it } from 'vitest'
import { sourcesConventions, versionsConventions, reperesConventions } from '../referentielConventions'

describe('inventaire documentaire des conventions', () => {
  it('relie chaque version à une source du même pays et conserve les fins inconnues', () => {
    for (const version of versionsConventions) {
      expect(sourcesConventions.find((source) => source.id === version.sourceId)?.pays).toBe(version.pays)
      expect(version.fin).toBeNull()
      expect(version.finStatut).toBe('inconnue')
    }
  })
  it('garde chaque repère sourcé, contextuel et non validé pour la paie', () => {
    for (const repere of reperesConventions) {
      expect(versionsConventions.some((version) => version.id === repere.versionId)).toBe(true)
      expect(repere.articles).toBeTruthy()
      expect(repere.etat).toBe('a_verifier')
      expect(repere).not.toHaveProperty('valeur')
    }
    expect(new Set(reperesConventions.map((item) => item.contexte))).toEqual(new Set(['heures_supplementaires', 'classification', 'primes']))
  })
})
