import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ ligne: null, appels: 0, mode: 'perdu' }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => {
  const q = {
    insert: async payload => {
      m.appels++
      if (!m.ligne) m.ligne = { ...payload }
      if (m.mode === 'perdu') throw new Error('réponse perdue')
      return { error: { code: '23505' } }
    },
    select: () => q,
    eq: () => q,
    maybeSingle: async () => ({ data: m.ligne, error: null }),
  }
  return q
} }) }))
import PayrollService from '../payrollService'

const demande = { enterprise_id: 'e', employee_id: 's', period_start: '2035-01-01', period_end: '2035-01-31', code: 'pret', name: 'Échéance', amount: 700, employee_deduction_id: 'p', encheck_cle_remboursement: '12345678-1234-4234-8234-123456789abc', reason: null }
beforeEach(() => { m.ligne = null; m.appels = 0; m.mode = 'perdu'; vi.restoreAllMocks() })
describe('relance d’un remboursement', () => {
  it('confirme une réponse perdue ou une clé déjà enregistrée sans nouvelle opération', async () => {
    expect(await PayrollService.savePayrollDeduction(demande)).toBe(true)
    m.mode = 'doublon'
    expect(await PayrollService.savePayrollDeduction(demande)).toBe(true)
    expect(m.ligne.encheck_cle_remboursement).toBe(demande.encheck_cle_remboursement)
  })
  it('refuse une clé déjà employée pour un autre montant', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await PayrollService.savePayrollDeduction(demande)
    m.mode = 'doublon'
    expect(await PayrollService.savePayrollDeduction({ ...demande, amount: 800 })).toBe(false)
    expect(m.ligne.amount).toBe(700)
  })
  it('refuse une échéance liée sans clé stable avant toute écriture', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await PayrollService.savePayrollDeduction({ ...demande, encheck_cle_remboursement: null })).toBe(false)
    expect(m.appels).toBe(0)
  })
})
