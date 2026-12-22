import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'

const migration = readFileSync('supabase/migrations/20261222030000_paie_qualification_cnss.sql', 'utf8')
describe('qualification CNSS des primes : migration isolée', () => {
  it('conserve les anciennes lignes et refuse les rappels mal datés', async () => {
    const db = new PGlite()
    try {
      await db.exec('create table public.payroll_bonuses (id integer primary key); insert into payroll_bonuses values (1); create table public.employee_allowances (id integer primary key); insert into employee_allowances values (1)')
      await db.exec(migration)
      expect((await db.query('select cnss_rubrique from payroll_bonuses')).rows[0].cnss_rubrique).toBeNull()
      expect((await db.query('select cnss_rubrique from employee_allowances')).rows[0].cnss_rubrique).toBeNull()
      await db.exec("update employee_allowances set cnss_rubrique='autres' where id=1")
      await expect(db.exec("update employee_allowances set cnss_rubrique='rappel' where id=1")).rejects.toThrow()
      for (const json of [null, '[]', '{}', '[{"debut":"2026-02-30","fin":"2026-03-01"}]', '[{"debut":"2026-03-02","fin":"2026-03-01"}]']) {
        await expect(db.query('update payroll_bonuses set cnss_rubrique=$1, cnss_periodes_rappel=$2::jsonb', ['rappel', json])).rejects.toThrow()
      }
      await db.query('update payroll_bonuses set cnss_rubrique=$1, cnss_periodes_rappel=$2::jsonb', ['rappel', '[{"debut":"2026-02-01","fin":"2026-02-28"}]'])
      await expect(db.exec("update payroll_bonuses set cnss_rubrique='autres'")).rejects.toThrow()
    } finally { await db.close() }
  })
})
