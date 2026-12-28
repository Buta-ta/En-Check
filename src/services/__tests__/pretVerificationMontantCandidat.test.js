import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const id = '30000000-0000-4000-8000-000000000001'
const ligne = amount => ({ source: 'recurring_deduction', deduction_id: id, amount })
let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated')
  await db.exec(readFileSync('supabase/preparations/paie-prets/verification_montant_candidat.sql', 'utf8'))
})
afterAll(() => db.close())
async function verifier({ mens = 1200, solde = 5000, plafond = null, brut = 10000, lignes = [ligne(1200)] } = {}) {
  const { rows } = await db.query('select public.encheck_pret_verifier_montant_candidat($1,$2,$3,$4,$5,$6::jsonb) as montant', [id, mens, solde, plafond, brut, JSON.stringify(lignes)])
  return Number(rows[0].montant)
}
describe('candidat : vérification du montant de retenue', () => {
  it('vérifie la mensualité, le solde et le plafond calculé sur le brut', async () => {
    expect(await verifier()).toBe(1200)
    expect(await verifier({ solde: 300, lignes: [ligne(300)] })).toBe(300)
    expect(await verifier({ plafond: 5, lignes: [ligne(500)] })).toBe(500)
    expect(await verifier({ mens: 0, lignes: [] })).toBe(0)
    expect(await verifier({ mens: 0.2, lignes: [ligne(0)] })).toBe(0)
    expect(await verifier({ mens: 100.5, lignes: [ligne(101)] })).toBe(101)
  })
  it('reproduit les arrondis JavaScript aux frontières binaires, et refuse les valeurs trop grandes', async () => {
    expect(Math.round(25 * (58 / 100))).toBe(14)
    expect(await verifier({mens:100,solde:100,plafond:58,brut:25,lignes:[ligne(14)]})).toBe(14)
    expect(await verifier({mens:0.49999999999999994,solde:1,lignes:[ligne(0)]})).toBe(0)
    expect(await verifier({mens:0.5,solde:1,lignes:[ligne(1)]})).toBe(1)
    expect(await verifier({mens:9007199254740991,solde:9007199254740991,brut:1,lignes:[ligne(9007199254740991)]})).toBe(9007199254740991)
    await expect(verifier({mens:9007199254740992})).rejects.toThrow(/limite de calcul sûr/)
  })
  it('reste cohérent avec le calcul JavaScript sur des valeurs décimales variées', async () => {
    let graine=87321
    const prochain=()=>{ graine=(graine*1664525+1013904223)>>>0; return graine }
    for (let i=0;i<200;i++) {
      const mens=(prochain()%250000)/100, solde=(prochain()%350000)/100
      const brut=(prochain()%800000)/100, plafond=(prochain()%10001)/100
      const nonArrondi=Math.min(mens,solde,plafond ? Math.round(brut*(plafond/100)) : Infinity)
      const attendu=nonArrondi>0 ? Math.round(nonArrondi) : 0
      const lignes=nonArrondi>0 ? [ligne(attendu)] : []
      expect(await verifier({mens,solde,brut,plafond,lignes})).toBe(attendu)
    }
  })
  it('refuse montant différent, absence, doublon et montant textuel', async () => {
    await expect(verifier({ lignes: [ligne(1300)] })).rejects.toThrow(/périmé ou incohérent/)
    await expect(verifier({ lignes: [] })).rejects.toThrow(/manquante ou dupliquée/)
    await expect(verifier({ lignes: [ligne(1200), ligne(1200)] })).rejects.toThrow(/manquante ou dupliquée/)
    await expect(verifier({ lignes: [ligne('1200')] })).rejects.toThrow(/illisible/)
    await expect(verifier({ mens: -1 })).rejects.toThrow(/illisibles/)
  })
  it('ne donne pas un accès direct aux clients', async () => {
    const { rows: [r] } = await db.query("select has_function_privilege('authenticated','public.encheck_pret_verifier_montant_candidat(uuid,numeric,numeric,numeric,numeric,jsonb)','execute') as autorise")
    expect(r.autorise).toBe(false)
  })
})
