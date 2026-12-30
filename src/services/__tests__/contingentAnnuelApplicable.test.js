import { describe, expect, it } from 'vitest'
import { calculerContingentAnnuelApplicable } from '../chargerDureeTravailPeriode'

const employe = (overrides = {}) => ({
  hire_date: '2026-01-01',
  contract_type: 'CDI',
  ...overrides,
})

describe('calculerContingentAnnuelApplicable', () => {
  it('transmet le contingent béninois de 240 h à un CDI avec date connue', () => {
    expect(calculerContingentAnnuelApplicable({
      employe: employe(), codePays: 'BJ', date: '2026-12-31',
    })).toBe(240)
  })

  it('laisse le contingent inconnu si la date ou le type de contrat manque', () => {
    for (const personne of [
      employe({ hire_date: null }),
      employe({ contract_type: null }),
      employe({ hire_date: null, contract_type: null }),
      employe({ hire_date: '2026-02-31' }),
    ]) {
      expect(calculerContingentAnnuelApplicable({
        employe: personne, codePays: 'BJ', date: '2026-12-31',
      })).toBeNull()
    }
  })

  it('proratise le CDD béninois selon les mois de présence de l’année', () => {
    expect(calculerContingentAnnuelApplicable({
      employe: employe({ hire_date: '2026-07-01', contract_type: 'CDD' }),
      codePays: 'BJ',
      date: '2026-12-31',
    })).toBe(120)
  })

  it('n’invente pas de contingent lorsqu’aucune règle pays prouvée ne le fournit', () => {
    expect(calculerContingentAnnuelApplicable({
      employe: employe(), codePays: null, date: '2026-12-31',
    })).toBeNull()
  })
})
