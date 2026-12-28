import { describe, it, expect } from 'vitest'
import { explicationNotification, pourquoiNotification } from '../explicationNotification'

describe('explicationNotification', () => {
  it('explique une anomalie critique regroupée, avec ses éléments', () => {
    const e = explicationNotification({
      key: 'alertes_grp_critique_a_b',
      title: 'Urgent — 2 anomalies de pointage',
      subtitle: 'Chacha, Emma',
      timestamp: '2026-10-23T08:30:00.000Z',
      elements: [
        { titre: 'Entrée sans sortie', employe: 'Chacha', detail: 'Le 23/10', quand: '2026-10-23T08:30:00.000Z' },
      ],
    })
    expect(e.pourquoi).toMatch(/critiques/)
    expect(e.listeDisponible).toBe(true)
    expect(e.elements[0].employe).toBe('Chacha')
    expect(e.elements[0].quand).not.toBe('')
  })

  it('ne fabrique pas de liste quand la source ne la fournit pas', () => {
    const e = explicationNotification({ key: 'retards_2026-10-24', title: '2 retards', subtitle: 'Employés' })
    expect(e.listeDisponible).toBe(false)
    expect(e.elements).toEqual([])
    expect(e.pourquoi).toMatch(/tolérance/)
  })

  it('a un motif pour chaque famille connue, et un repli pour le reste', () => {
    expect(pourquoiNotification({ key: 'conflits_grp_1_2' })).toMatch(/absence déclarée/)
    expect(pourquoiNotification({ key: 'oublis_2026-10-24' })).toMatch(/entrée sans sortie/)
    expect(pourquoiNotification({ key: 'inconnue' })).toMatch(/point à examiner/)
  })
})
