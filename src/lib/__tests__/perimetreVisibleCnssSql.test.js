import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
const e = '10000000-0000-0000-0000-000000000001'
const a = '20000000-0000-0000-0000-000000000001'
const b = '20000000-0000-0000-0000-000000000002'
const slip = '30000000-0000-0000-0000-000000000001'
it('calcule le périmètre visible sous RLS, sans affirmer son exhaustivité', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated;
      create table employees(id uuid primary key, enterprise_id uuid, first_name text, last_name text, matricule text, cnps_number text, hire_date date, contract_end_date date, date_depart_effectif date, is_active boolean);
      create table employee_payslips(id uuid primary key, enterprise_id uuid, employee_id uuid, slip_number text, gross_salary numeric, net_salary numeric, worked_days numeric, worked_hours numeric, bonuses_total numeric, period_start date, period_end date, currency text, details jsonb, status text, sent_at timestamptz, is_deleted boolean, est_vivant boolean, is_rectification boolean, original_payslip_id uuid, version integer);
      insert into employees(id,enterprise_id,first_name,hire_date) values ('${a}','${e}','Awa','2020-01-01'), ('${b}','${e}','Ama','2020-01-01');
      insert into employee_payslips(id,enterprise_id,employee_id,period_start,period_end,is_deleted,status) values ('${slip}','${e}','${a}','2026-11-01','2026-11-30',false,'sent');
      alter table employees enable row level security; alter table employee_payslips enable row level security;
      create policy employees_read on employees for select to authenticated using (enterprise_id::text = current_setting('test.entreprise',true));
      create policy slips_read on employee_payslips for select to authenticated using (enterprise_id::text = current_setting('test.entreprise',true));
      grant select on employees,employee_payslips to authenticated;`)
    await db.exec(readFileSync('supabase/migrations/20261222114247_cnss_lecture_periode.sql', 'utf8'))
    await db.exec(readFileSync('supabase/migrations/20261224154730_cnss_perimetre_visible.sql', 'utf8'))
    const lire = selection => db.query('select encheck_cnss_verifier_perimetre($1,$2,$3,$4::uuid[]) as resultat', [e, '2026-11-01', '2026-11-30', selection])
    await db.exec('set role anon'); await expect(lire([a])).rejects.toThrow(/permission denied/)
    await db.exec(`reset role; set role authenticated; select set_config('test.entreprise','${e}',false)`)
    const r = (await lire([a])).rows[0].resultat
    expect(r.salaries_non_selectionnes).toEqual([b])
    expect(r.salaries_sans_bulletin_visible).toEqual([b])
    expect(r.selection_inaccessible).toEqual([])
    expect(r.exhaustivite_etablie).toBe(false)
    expect((await lire([a, b])).rows[0].resultat.salaries_non_selectionnes).toEqual([])
    expect((await lire(['20000000-0000-0000-0000-000000000003'])).rows[0].resultat.selection_inaccessible).toHaveLength(1)
    await expect(lire([a, a])).rejects.toThrow(/Sélection invalide/)
  } finally { await db.close() }
})
