import { describe, expect, it } from 'vitest'
import { suggestionsConventions } from '../referentielConventions'

describe('suggestions documentaires', () => {
  it('limite les pistes au pays et à des libellés précis', () => {
    expect(suggestionsConventions('FR', 'presse')).toEqual([])
    expect(suggestionsConventions('BJ', '  PRESSE ÉCRITE ')[1].titre).toContain('presse')
    expect(suggestionsConventions('BJ', 'manutention portuaire')[1].limites).toContain('dates et signatures')
    expect(suggestionsConventions('BJ', 'transport')).toHaveLength(1)
    expect(suggestionsConventions('BJ', 'télécommunications')).toHaveLength(1)
    expect(suggestionsConventions('BJ', '')).toHaveLength(1)
  })
})
