import { afterEach, describe, expect, it, vi } from 'vitest'
const etat = vi.hoisted(() => ({ rows: [], error: null, ranges: [], count: null, countByPage: null }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => {
  const q = { select: () => q, eq: () => q, order: () => q,
    range: async (debut, fin) => {
      etat.ranges.push([debut,fin])
      return { data: etat.error ? null : etat.rows.slice(debut,fin+1), error: etat.error,
        count: etat.countByPage ? etat.countByPage(debut) : (etat.count ?? etat.rows.length) }
    },
    then: (ok,ko) => Promise.resolve({ data: etat.error ? null : etat.rows, error: etat.error }).then(ok,ko),
  }
  return q
} }) }))
import PayrollService from '../payrollService'
afterEach(() => { vi.restoreAllMocks(); etat.rows=[]; etat.error=null; etat.ranges=[]; etat.count=null; etat.countByPage=null })
const args=['e','2026-10-01','2026-10-31']
const ligne=(id,employee='s')=>({id,enterprise_id:'e',employee_id:employee,is_valid:true,data:{prime:100},payroll_imports:{enterprise_id:'e',period_start:'2026-10-01',period_end:'2026-10-31'}})
describe('sources des variables importées',()=>{
  it('distingue un échec de lecture d’une liste vide en mode strict',async()=>{
    vi.spyOn(console,'error').mockImplementation(()=>{})
    etat.error={message:'refusé'}
    await expect(PayrollService.getImportedVariablesMap(...args,{strict:true})).rejects.toThrow(/impossible ou incomplète/)
    await expect(PayrollService.getImportedVariablesMap(...args)).resolves.toEqual(new Map())
    etat.error=null
    await expect(PayrollService.getImportedVariablesMap(...args,{strict:true})).resolves.toEqual(new Map())
  })
  it('lit toutes les pages et vérifie le périmètre',async()=>{
    etat.rows=Array.from({length:501},(_,i)=>ligne(`id-${i}`,`s-${i}`))
    const m=await PayrollService.getImportedVariablesMap(...args,{strict:true})
    expect(m.size).toBe(501)
    expect(m.get('s-500')).toEqual({prime:100})
    expect(etat.ranges).toEqual([[0,499],[500,999]])
    etat.rows=[{...ligne('x'),enterprise_id:'autre'}]
    vi.spyOn(console,'error').mockImplementation(()=>{})
    await expect(PayrollService.getImportedVariablesMap(...args,{strict:true})).rejects.toThrow(/impossible ou incomplète/)
  })
  it('refuse les pages incohérentes ou tronquées',async()=>{
    vi.spyOn(console,'error').mockImplementation(()=>{})
    etat.rows=Array.from({length:501},(_,i)=>ligne(`id-${i}`,`s-${i}`))
    etat.countByPage=debut=>debut===0 ? 501 : 502
    await expect(PayrollService.getImportedVariablesMap(...args,{strict:true})).rejects.toThrow(/impossible ou incomplète/)
    etat.countByPage=null; etat.count=502
    await expect(PayrollService.getImportedVariablesMap(...args,{strict:true})).rejects.toThrow(/impossible ou incomplète/)
  })
  it('refuse un import parent d’une autre entreprise, une période incohérente ou une donnée non structurée',async()=>{
    vi.spyOn(console,'error').mockImplementation(()=>{})
    etat.rows=[{...ligne('x'),payroll_imports:{enterprise_id:'autre',period_start:args[1],period_end:args[2]}}]
    await expect(PayrollService.getImportedVariablesMap(...args,{strict:true})).rejects.toThrow(/impossible ou incomplète/)
    etat.rows=[{...ligne('x'),payroll_imports:{enterprise_id:'e',period_start:'2026-09-01',period_end:args[2]}}]
    await expect(PayrollService.getImportedVariablesMap(...args,{strict:true})).rejects.toThrow(/impossible ou incomplète/)
    etat.rows=[{...ligne('x'),data:[100]}]
    await expect(PayrollService.getImportedVariablesMap(...args,{strict:true})).rejects.toThrow(/impossible ou incomplète/)
  })
  it('refuse deux lignes valides du même salarié au lieu d’en choisir une arbitrairement',async()=>{
    etat.rows=[ligne('un'),ligne('deux')]
    await expect(PayrollService.getImportedVariablesMap(...args,{strict:true})).rejects.toThrow(/Plusieurs imports valides/)
    expect((await PayrollService.getImportedVariablesMap(...args)).size).toBe(1)
  })
})
