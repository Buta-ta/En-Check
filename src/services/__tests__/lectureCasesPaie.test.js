import { describe, expect, it, vi } from 'vitest'
import { chargerCasesPaie, casesSalariePaie } from '../casesPaie'
import { recetteCasesPaieActive } from '../sourcePaieCases'
const general = (jour, revision = '1') => ({ employee_id: null, jour, actif: true, debut: '08:00', fin: '16:00', pause: false, pauseDebut: null, pauseFin: null, repriseGeneral: false, revision })
const client = repondre => ({ rpc: vi.fn(async (_nom, args) => ({ data: { enterprise_id: args.p_enterprise, date_minimale: '2026-01-01', lignes: repondre(args) }, error: null })) })
const args = { enterpriseId: 'ent', employeeIds: ['z', 'a'], debut: '2027-01-04', fin: '2027-01-31', fuseau: 'UTC' }
describe('lecture bornée des cases pour la paie', () => {
  it('ne permet jamais d’activer la recette dans un build de production', () => {
    try {
      vi.stubEnv('VITE_RECETTE_CASES_PLANNING', 'true'); vi.stubEnv('DEV', false)
      expect(recetteCasesPaieActive('?recetteCases=1')).toBe(false)
      vi.stubEnv('DEV', true)
      expect(recetteCasesPaieActive('?recetteCases=1')).toBe(true)
      expect(recetteCasesPaieActive('')).toBe(false)
      vi.stubEnv('VITE_RECETTE_CASES_PLANNING', 'false')
      expect(recetteCasesPaieActive('?recetteCases=1')).toBe(false)
    } finally { vi.unstubAllEnvs() }
  })
  it('charge aussi les marges nocturnes et conserve une absence vérifiée', async () => {
    const c = client(() => []), lecture = await chargerCasesPaie(c, args)
    expect(c.rpc).toHaveBeenCalledWith('encheck_planning_cases_lire', { p_enterprise: 'ent', p_employees: ['a', 'z'], p_debut: '2027-01-02', p_fin: '2027-02-01' })
    expect(casesSalariePaie(lecture, 'a', 'ent', args.debut, args.fin).personnelles).toEqual({})
    expect(() => casesSalariePaie(lecture, 'inconnu', 'ent', args.debut, args.fin)).toThrow()
    expect(() => casesSalariePaie(lecture, 'a', 'autre', args.debut, args.fin)).toThrow()
    expect(() => casesSalariePaie(lecture, 'a', 'ent', '2026-01-01', args.fin)).toThrow()
  })
  it('découpe les longues périodes sans trous et sans dépasser 63 jours par RPC', async () => {
    const c = client(() => [])
    await chargerCasesPaie(c, { ...args, debut: '2027-01-01', fin: '2027-12-31' })
    expect(c.rpc.mock.calls).toHaveLength(6)
    let precedente = null
    for (const [, a] of c.rpc.mock.calls) {
      expect(Date.parse(a.p_fin) - Date.parse(a.p_debut)).toBeLessThanOrEqual(62 * 86400000)
      if (precedente) expect(Date.parse(a.p_debut) - Date.parse(precedente)).toBe(86400000)
      precedente = a.p_fin
    }
    expect(precedente).toBe('2028-01-01')
  })
  it('découpe les salariés et refuse un général modifié entre deux lots', async () => {
    const ids = Array.from({ length: 501 }, (_, i) => `e${String(i).padStart(3, '0')}`)
    const c = client(() => [general(args.debut)])
    const lecture = await chargerCasesPaie(c, { ...args, employeeIds: ids })
    expect(c.rpc.mock.calls.map(([, a]) => a.p_employees.length)).toEqual([500, 1])
    expect(lecture.generales[args.debut].revision).toBe('1')
    let n = 0
    const change = client(() => [general(args.debut, String(++n))])
    await expect(chargerCasesPaie(change, { ...args, employeeIds: ids })).rejects.toThrow(/changé/)
  })
  it('refuse les erreurs réseau, données invalides et périmètres ambigus', async () => {
    await expect(chargerCasesPaie({ rpc: vi.fn().mockRejectedValue(new Error('réseau')) }, args)).rejects.toThrow(/indisponible/)
    await expect(chargerCasesPaie(client(() => [general('2020-01-01')]), args)).rejects.toThrow()
    for (const mauvais of [{ ...args, employeeIds: ['a', 'a'] }, { ...args, fuseau: 'inconnu' }, { ...args, debut: '2027-02-30' }, { ...args, fin: '2026-01-01' }]) {
      const c = client(() => [])
      await expect(chargerCasesPaie(c, mauvais)).rejects.toThrow()
      expect(c.rpc).not.toHaveBeenCalled()
    }
  })
})
