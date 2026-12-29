import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ lire: vi.fn(), imports: vi.fn(), requetes: [] }))
vi.mock('../lectureSourcePaie', () => ({ lireSourcePaie: mocks.lire }))
vi.mock('../payrollService', () => ({ default: { getPayrollImportRows: mocks.imports } }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: table => {
  const q = { select: (...args) => { mocks.requetes.push([table, 'select', ...args]); return q }, eq: (...args) => { mocks.requetes.push([table, 'eq', ...args]); return q }, order: (...args) => { mocks.requetes.push([table, 'order', ...args]); return q } }
  return q
} }) }))
import { lireBulletinsComparaison, lireVariablesPeriode } from '../variablesPaieLecture'
beforeEach(() => { mocks.requetes = []; mocks.lire.mockReset(); mocks.imports.mockReset() })
describe('lecture des variables de période', () => {
  it('lit chaque source pour la période exacte et garde les anciens imports distincts', async () => {
    mocks.lire.mockImplementation(async ({ construireRequete }) => { construireRequete(); return [{ id: `id${mocks.requetes.length}`, enterprise_id: 'e', employee_id: 's', amount: 500 }] })
    mocks.imports.mockResolvedValue([{ id: 'ancien', data: { prime: 100 } }])
    const result = await lireVariablesPeriode('e', '2026-10-01', '2026-10-31')
    expect(result.ponctuels.map(x => x.nature)).toEqual(['Prime', 'Retenue'])
    expect(result.imports[0].id).toBe('ancien')
    expect(mocks.imports).toHaveBeenCalledWith('e', '2026-10-01', '2026-10-31', { strict: true })
    for (const table of ['payroll_bonuses', 'payroll_deductions']) {
      expect(mocks.requetes).toContainEqual([table, 'eq', 'enterprise_id', 'e'])
      expect(mocks.requetes).toContainEqual([table, 'eq', 'period_start', '2026-10-01'])
      expect(mocks.requetes).toContainEqual([table, 'eq', 'period_end', '2026-10-31'])
    }
  })
  it('compare seulement les bulletins vivants lisibles de la période exacte', async () => {
    mocks.lire.mockImplementation(async ({ construireRequete }) => { construireRequete(); return [] })
    expect(await lireBulletinsComparaison('e', '2026-10-01', '2026-10-31')).toEqual([])
    for (const [champ, valeur] of [['enterprise_id', 'e'], ['period_start', '2026-10-01'], ['period_end', '2026-10-31'], ['est_vivant', true], ['is_deleted', false]]) {
      expect(mocks.requetes).toContainEqual(['employee_payslips', 'eq', champ, valeur])
    }
    mocks.lire.mockRejectedValue(new Error('refus'))
    await expect(lireBulletinsComparaison('e', '2026-10-01', '2026-10-31')).rejects.toThrow('refus')
  })
  it('ne prétend pas avoir une liste vide si une des lectures échoue', async () => {
    mocks.lire.mockResolvedValue([]); mocks.imports.mockRejectedValue(new Error('erreur réseau'))
    await expect(lireVariablesPeriode('e', '2026-10-01', '2026-10-31')).rejects.toThrow()
  })
  it('refuse une période invalide', async () => {
    await expect(lireVariablesPeriode('e', '2026-10-31', '2026-10-01')).rejects.toThrow()
    expect(mocks.lire).not.toHaveBeenCalled()
  })
})
