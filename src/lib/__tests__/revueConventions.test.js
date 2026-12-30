import { describe, expect, it } from 'vitest'
import { dateLocaleRevue, filtrerConventionsRevue, revueConventionEchue } from '../revueConventions'

describe('filtre local des revues de conventions', () => {
  const rows = [
    { id: 1, review_on: '2025-12-30', review_decision: { decision: 'conserver' } },
    { id: 2, review_on: '2026-01-01' },
    { id: 3, review_on: null },
    { id: 4, review_on: '2025-12-31', completed_at: null },
  ]
  it('inclut les dates arrivées et décisions précédentes sans modifier les pièces', () => {
    expect(filtrerConventionsRevue(rows, 'echues', '2025-12-31').map((row) => row.id)).toEqual([1, 4])
    expect(filtrerConventionsRevue(rows, 'toutes', '2025-12-31')).toEqual(rows)
    expect(rows).toHaveLength(4)
  })
  it('isole les dépôts non confirmés sans exclure ceux à examiner', () => {
    const pieces = [{ id: 1, completed_at: '2025-01-01' }, { id: 2, completed_at: null, review_on: '2025-01-01' }]
    expect(filtrerConventionsRevue(pieces, 'incompletes').map((row) => row.id)).toEqual([2])
    expect(filtrerConventionsRevue(pieces, 'echues', '2025-12-31').map((row) => row.id)).toEqual([2])
  })
  it('ne transforme pas une date manquante ou invalide en échéance', () => {
    expect(revueConventionEchue({}, '2025-12-31')).toBe(false)
    expect(revueConventionEchue({ review_on: 'inconnue' }, '2025-12-31')).toBe(false)
    expect(dateLocaleRevue(new Date(2025, 0, 2, 12))).toBe('2025-01-02')
  })
})
