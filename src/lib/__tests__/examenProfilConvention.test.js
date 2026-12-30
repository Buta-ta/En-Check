import { describe, expect, it } from 'vitest'
import { examinerProfilConvention } from '../conventionsSimulation'

const params = { countryCode: 'BJ', contexte: 'primes', debut: '2025-01-01', fin: '2025-01-31' }
const profile = { country_code: 'BJ', profile_type: 'catalogue', convention_name: 'Profil déclaré', catalogue_key: 'bj-cct-2005' }
describe('examen documentaire du profil réel', () => {
  it('présente la référence sans déduire sa validité ou un montant', () => {
    const result = examinerProfilConvention({ ...params, profile })
    expect(result.ok).toBe(true)
    expect(result.sansEffetPaie).toBe(true)
    expect(result.repere.periode.etat).toBe('a_verifier')
    expect(result.repere.reperes[0].articles).toBe('65, 68')
    expect(result.repere.source.referenceComplementaire.url).toContain('p3_isn=73371')
  })
  it('distingue modèle emprunté et saisie libre inconnue', () => {
    const modele = examinerProfilConvention({ ...params, profile: { ...profile, profile_type: 'personnalise', model_key: 'bj-absu-2014' } })
    expect(modele.modele).toBe(true)
    const libre = examinerProfilConvention({ ...params, profile: { ...profile, profile_type: 'autre' } })
    expect(libre.repere).toBeNull()
    expect(libre.limite).toContain('ne prouve pas')
  })
  it('refuse les pays discordants et les périodes invalides', () => {
    expect(examinerProfilConvention({ ...params, profile: { ...profile, country_code: 'FR' } }).ok).toBe(false)
    expect(examinerProfilConvention({ ...params, profile, fin: '2024-01-01' }).ok).toBe(false)
    expect(examinerProfilConvention({ ...params, profile: null }).ok).toBe(false)
  })
})
