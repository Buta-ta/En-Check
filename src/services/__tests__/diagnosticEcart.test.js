import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({}) }) }))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../payrollService', () => ({ default: {} }))
vi.mock('../rectificationBulletins', () => ({ rectifierBulletin: vi.fn() }))

const { diagnostiquer } = await import('../recalculEntreprisesBjn')

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 181 — POURQUOI L'ÉCART, ET SI ON A LE DROIT D'ÉCRIRE
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CES CAS SONT CEUX D'EN-NOUS, OCTOBRE 2026, RELEVÉS EN BASE.
//     Bulletin remis : 33 h supplémentaires, 55 434 F.
//     Recalcul sur les pointages réels : 0 h.

const bulletin = (heures, brut) => ({ overtime_hours: heures, gross_salary: brut })
const recalcul = ({ heuresSupp = 0, joursIncomplets = 0, workedDays = 22, brut = 310433 } = {}) => ({
  grossSalary: brut,
  sources: { encheck: { totalOvertimeAllMinutes: heuresSupp * 60, joursIncomplets, workedDays } },
})

describe('⚠️ le cas qui a arrêté le recalcul sur les vraies données', () => {
  const d = diagnostiquer(
    bulletin(33, 310433),
    recalcul({ heuresSupp: 0, joursIncomplets: 6 }),
  )

  it('il nomme la cause : les POINTAGES, pas le barème', () => {
    expect(d.cause).toBe('pointages')
  })

  it('⚠️ il refuse la rectification', () => {
    //  Sans ce refus, l'écran aurait affiché « trop-perçu de 55 434 F » et un
    //  humain aurait validé un remboursement causé par un pointage incomplet.
    expect(d.rectifiable).toBe(false)
  })

  it('il dit quoi faire : corriger les pointages d’abord', () => {
    expect(d.texte).toContain('Corrigez les pointages')
  })

  it('il chiffre l’écart sans le maquiller', () => {
    expect(d.ecartHeures).toBe(-33)
    expect(d.heuresPayees).toBe(33)
    expect(d.heuresRecalculees).toBe(0)
  })
})

describe('une baisse par le BARÈME est rectifiable', () => {
  it('heures payées au jour, aucune due à la semaine, pointages complets', () => {
    //  4 × 10 h : le jour payait 8 h, la semaine n'en doit aucune.
    const d = diagnostiquer(
      bulletin(8, 100000),
      recalcul({ heuresSupp: 0, joursIncomplets: 0, workedDays: 20, brut: 100000 }),
    )
    expect(d.cause).toBe('bareme')
    expect(d.rectifiable).toBe(true)
  })

  it('une hausse par le barème l’est aussi', () => {
    const d = diagnostiquer(
      bulletin(0, 100000),
      recalcul({ heuresSupp: 5, joursIncomplets: 0, brut: 104000 }),
    )
    expect(d.cause).toBe('bareme')
    expect(d.rectifiable).toBe(true)
  })
})

describe('⚠️ les autres causes ne s’écrivent pas toutes seules', () => {
  it('aucun écart → rien à faire', () => {
    const d = diagnostiquer(bulletin(0, 100000), recalcul({ heuresSupp: 0, brut: 100000 }))
    expect(d.cause).toBe('aucun')
  })

  it('un écart de brut sans écart d’heures → cause TAUX', () => {
    const d = diagnostiquer(bulletin(5, 100000), recalcul({ heuresSupp: 5, brut: 104000 }))
    expect(d.cause).toBe('taux')
  })

  it('⚠️ aucun jour payable alors que le bulletin en portait → pointages', () => {
    //  Les pointages ont disparu. Ce n'est pas un recalcul, c'est une perte.
    const d = diagnostiquer(bulletin(33, 310433), recalcul({ heuresSupp: 0, workedDays: 0 }))
    expect(d.cause).toBe('pointages')
    expect(d.rectifiable).toBe(false)
  })
})
