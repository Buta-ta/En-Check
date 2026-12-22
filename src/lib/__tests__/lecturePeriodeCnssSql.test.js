import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
const entreprise = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const employe = '20000000-0000-0000-0000-000000000001'
const bulletin = '30000000-0000-0000-0000-000000000001'
it('lit salariés et bulletins en une requête sous les droits et RLS du demandeur', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated;
      create table employees(id uuid primary key, enterprise_id uuid, first_name text, last_name text, matricule text, cnps_number text, hire_date date, contract_end_date date, date_depart_effectif date, is_active boolean);
      create table employee_payslips(id uuid primary key, enterprise_id uuid, employee_id uuid, slip_number text, gross_salary numeric, net_salary numeric, worked_days numeric, worked_hours numeric, bonuses_total numeric, period_start date, period_end date, currency text, details jsonb, status text, sent_at timestamptz, is_deleted boolean, est_vivant boolean, is_rectification boolean, original_payslip_id uuid, version integer);
      insert into employees(id,enterprise_id,first_name,is_active) values ('${employe}','${entreprise}','Awa',false), ('20000000-0000-0000-0000-000000000002','${autre}','Autre',true);
      insert into employee_payslips(id,enterprise_id,employee_id,period_start,period_end,status) values ('${bulletin}','${entreprise}','${employe}','2026-11-01','2026-11-30','sent');
      alter table employees enable row level security; alter table employee_payslips enable row level security;
      create policy employees_read on employees for select to authenticated using (enterprise_id::text = current_setting('test.entreprise',true));
      create policy slips_read on employee_payslips for select to authenticated using (enterprise_id::text = current_setting('test.entreprise',true));
      grant select on employees,employee_payslips to authenticated;`)
    await db.exec(readFileSync('supabase/migrations/20261222060000_cnss_lecture_periode.sql', 'utf8'))
    const lire = id => db.query('select encheck_cnss_lire_periode($1,$2,$3) as lecture', [id, '2026-11-01', '2026-11-30'])
    await db.exec('set role anon')
    await expect(lire(entreprise)).rejects.toThrow(/permission denied/)
    await db.exec(`reset role; set role authenticated; select set_config('test.entreprise','${entreprise}',false)`)
    const result = (await lire(entreprise)).rows[0].lecture
    expect(result.salaries).toHaveLength(1); expect(result.salaries[0]).toMatchObject({ id: employe, is_active: false })
    expect(result.bulletins).toHaveLength(1); expect(result.bulletins[0].id).toBe(bulletin)
    const masque = (await lire(autre)).rows[0].lecture
    expect(masque).toEqual({ salaries: [], bulletins: [] })
    await expect(db.query("select encheck_cnss_lire_periode($1,'2026-11-02','2026-11-30')", [entreprise])).rejects.toThrow(/période invalide/)
  } finally { await db.close() }
})
