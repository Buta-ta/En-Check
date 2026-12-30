import { describe, expect, it } from 'vitest'
import { controlePeriodeConvention, simulerDossierConvention, simulerRepereConvention } from '../conventionsSimulation'

describe('contrôle documentaire des périodes', () => {
  it('refuse les dates invalides et les périodes inversées', () => {
    expect(controlePeriodeConvention({ debut: '2025-02-29', fin: '2025-03-01', effet: '2015-01-01' }).etat).toBe('a_verifier')
    expect(controlePeriodeConvention({ debut: '2020-01-02', fin: '2020-01-01', effet: '2015-01-01' }).etat).toBe('a_verifier')
    expect(controlePeriodeConvention({ debut: '2020-01-01', fin: '2020-01-02', effet: '2015-01-01', finEffet: '2014-12-31' }).etat).toBe('a_verifier')
  })

  it('distingue avant, chevauchement, bornes et fin inconnue', () => {
    expect(controlePeriodeConvention({ debut: '2014-01-01', fin: '2014-12-31', effet: '2015-01-01' }).etat).toBe('hors_periode_documentee')
    expect(controlePeriodeConvention({ debut: '2014-12-31', fin: '2015-01-01', effet: '2015-01-01' }).etat).toBe('periode_mixte')
    expect(controlePeriodeConvention({ debut: '2015-01-01', fin: '2015-01-31', effet: '2015-01-01' }).etat).toBe('a_verifier')
    expect(controlePeriodeConvention({ debut: '2015-01-01', fin: '2015-01-31', effet: '2015-01-01', finEffet: '2015-01-31' }).etat).toBe('dans_bornes_indiquees')
    expect(controlePeriodeConvention({ debut: '2015-01-31', fin: '2015-02-01', effet: '2015-01-01', finEffet: '2015-01-31' }).etat).toBe('periode_mixte')
  })
})

describe('simulations isolées', () => {
  it('ne déduit pas l’absence de tout texte pour EN NOUS', () => {
    const entree = Object.freeze({ scenario: 'en_nous_sans_convention_propre', debut: '2026-01-01', fin: '2026-01-31' })
    const resultat = simulerDossierConvention(entree)
    expect(resultat.ok).toBe(true)
    expect(resultat.sansEffetPaie).toBe(true)
    expect(resultat.pistes[0].etat).toBe('a_verifier')
    expect(resultat.contexte).toContain('ne prouve')
    expect(entree.debut).toBe('2026-01-01')
  })

  it('sépare ABSU et refuse de déduire sa validité future ou un montant', () => {
    const result = simulerDossierConvention({ scenario: 'absu_historique', debut: '2015-01-01', fin: '2015-01-31' })
    expect(result.controlePeriode.etat).toBe('a_verifier')
    expect(result.contexte).toContain('non attribué à EN NOUS')
    expect(JSON.stringify(result)).not.toContain('55000')
    expect(result.sansEffetPaie).toBe(true)
  })

  it('refuse un scénario inconnu ou une période non valide', () => {
    expect(simulerDossierConvention({ scenario: 'inconnu' }).ok).toBe(false)
    expect(simulerDossierConvention({ scenario: 'absu_historique', debut: '2015-01-01', fin: '2014-01-01' }).ok).toBe(false)
  })
})


describe('simulation documentaire par contexte', () => {
  it('conserve les limites, la source et la période incertaine sans résultat de paie', () => {
    const r = simulerRepereConvention({ versionId: 'bj-cct-2005', contexte: 'primes', debut: '2025-01-01', fin: '2025-01-31' })
    expect(r.ok).toBe(true)
    expect(r.periode.etat).toBe('a_verifier')
    expect(r.source.nature).toBe('transcription')
    expect(r.reperes[0].etat).toBe('a_verifier')
    expect(r.sansEffetPaie).toBe(true)
    expect(r).not.toHaveProperty('montant')
  })
  it('montre un contexte absent sans fabriquer de règle et refuse un texte ou des dates inconnus', () => {
    const r = simulerRepereConvention({ versionId: 'bj-absu-2014', contexte: 'heures_supplementaires', debut: '2015-01-01', fin: '2015-01-31' })
    expect(r.reperes).toEqual([])
    expect(r.avertissement).toContain('incomplet')
    expect(simulerRepereConvention({ versionId: 'absent', contexte: 'primes' }).ok).toBe(false)
    expect(simulerRepereConvention({ versionId: 'bj-cct-2005', contexte: 'primes', debut: '2025-02-30', fin: '2025-03-01' }).ok).toBe(false)
  })
})


it('signale les minima et congés non documentés sans conclure à leur absence', () => {
  for (const contexte of ['minima', 'conges']) {
    const r = simulerRepereConvention({ versionId: 'bj-cct-2005', contexte, debut: '2025-01-01', fin: '2025-01-31' })
    expect(r.ok).toBe(true)
    expect(r.reperes).toEqual([])
    expect(r.avertissement).toContain('incomplet')
    expect(r.sansEffetPaie).toBe(true)
  }
})
