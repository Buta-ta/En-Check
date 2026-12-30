import { describe, expect, it } from 'vitest'
import { calculerContingentAnnuelApplicable } from '../chargerDureeTravailPeriode'

const lienContingent = {
  sourceId: 's1', countryCode: 'BJ', role: 'fondement', article: 'art. 145',
  sourceVersion: 'v1', proofStatus: 'text_read', applicability: 'established',
  supportType: 'official_copy', independenceStatus: 'unknown', versionStatus: 'in_force_confirmed',
  effectiveFrom: '2026-01-01', effectiveTo: null, amendmentStatus: 'none_confirmed',
  humanReviewStatus: 'approved_for_scope', reviewedBy: 'fixture-reviewer',
  reviewedAt: '2026-01-02', reviewScope: 'fixture only',
}
const reglesSocle = [{
  domaine: 'heures_supplementaires',
  cle: 'contingent_annuel',
  valeur: 240,
  sources: [lienContingent],
}]
const employe = (overrides = {}) => ({
  hire_date: '2026-01-01',
  contract_type: 'CDI',
  ...overrides,
})
const calculer = (personne, options = {}) => calculerContingentAnnuelApplicable({
  employe: personne,
  codePays: 'BJ',
  date: '2026-12-31',
  reglesSocle,
  ...options,
})

describe('calculerContingentAnnuelApplicable', () => {
  it('transmet le contingent béninois de 240 h à un CDI avec date connue', () => {
    expect(calculer(employe())).toBe(240)
  })

  it('laisse le contingent inconnu si la date ou le type de contrat manque', () => {
    for (const personne of [
      employe({ hire_date: null }),
      employe({ contract_type: null }),
      employe({ hire_date: null, contract_type: null }),
      employe({ hire_date: '2026-02-31' }),
    ]) {
      expect(calculer(personne)).toBeNull()
    }
  })

  it('proratise le CDD béninois selon les mois de présence de l’année', () => {
    expect(calculer(employe({ hire_date: '2026-07-01', contract_type: 'CDD' }))).toBe(120)
  })

  it('n’invente pas de contingent sans règle socle applicable ou date valide', () => {
    expect(calculer(employe(), { reglesSocle: [] })).toBeNull()
    expect(calculer(employe(), { date: '2026-02-31' })).toBeNull()
  })
})
