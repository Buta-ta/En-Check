import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
const e = '10000000-0000-0000-0000-000000000001', s = '20000000-0000-0000-0000-000000000001', a = '30000000-0000-0000-0000-000000000001', b = '30000000-0000-0000-0000-000000000002', admin = '40000000-0000-0000-0000-000000000001'
const attendu = (id, debut, fin, brut) => ({ id, period_start: debut, period_end: fin, version: 1, sent_at: '2026-12-01T00:00:00Z', gross_salary: brut, worked_days: 10, worked_hours: 80, earnings: [{ amount: brut, cnss_rubrique: 'brut' }], salary_type: 'monthly' })
it('enregistre une confirmation tracée et refuse les données périmées ou chevauchantes', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated;
      create table enterprises(id uuid primary key); create table employees(id uuid primary key, enterprise_id uuid);
      create table employee_payslips(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,is_deleted boolean,est_vivant boolean,is_rectification boolean,status text,sent_at timestamptz,version integer,gross_salary numeric,worked_days numeric,worked_hours numeric,details jsonb);
      create function current_admin_id() returns uuid language sql as $$ select '${admin}'::uuid $$;
      create function is_super_admin() returns boolean language sql as $$ select true $$;
      create function encheck_mfa_access_allowed() returns boolean language sql as $$ select true $$;
      create function admin_has_access_to_enterprise(uuid) returns boolean language sql as $$ select $1 = '${e}'::uuid $$;
      create function encheck_custom_row_allowed(text,text,jsonb) returns boolean language sql as $$ select true $$;
      create function encheck_cnss_validation_immuable() returns trigger language plpgsql as $$ begin raise exception 'immuable'; end $$;
      insert into enterprises values ('${e}'); insert into employees values ('${s}','${e}');
      insert into employee_payslips values
      ('${a}','${e}','${s}','2026-11-01','2026-11-15',false,true,false,'sent','2026-12-01',1,100,10,80,'{"earnings":[{"amount":100,"cnss_rubrique":"brut"}],"profile":{"salary_type":"monthly"}}'),
      ('${b}','${e}','${s}','2026-11-16','2026-11-30',false,true,false,'sent','2026-12-01',1,200,10,80,'{"earnings":[{"amount":200,"cnss_rubrique":"brut"}],"profile":{"salary_type":"monthly"}}');`)
    await db.exec(readFileSync('supabase/migrations/20261222050000_cnss_regroupements_tracees.sql', 'utf8'))
    const refs = [attendu(a, '2026-11-01', '2026-11-15', 100), attendu(b, '2026-11-16', '2026-11-30', 200)]
    const appeler = (bs, confirmation = true) => db.query('select encheck_cnss_confirmer_regroupement($1,$2,$3,$4,$5::jsonb,$6,$7)', [e, s, '2026-11-01', '2026-11-30', JSON.stringify(bs), 'Confirmation employeur', confirmation])
    await db.exec('set role authenticated')
    await expect(appeler(refs, false)).rejects.toThrow(/confirmation invalide/)
    await expect(appeler([{ ...refs[0], gross_salary: 999 }, refs[1]])).rejects.toThrow(/périmé/)
    await appeler(refs)
    const rows = (await db.query('select * from cnss_regroupements_tracees')).rows
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ auteur_id: admin, source: 'Confirmation employeur', confirmation_employeur: true })
    expect(rows[0].bulletins).toHaveLength(2)
    await expect(db.exec('delete from cnss_regroupements_tracees')).rejects.toThrow()
    await db.exec('reset role')
    await db.exec(`update employee_payslips set period_start='2026-11-15' where id='${b}'`)
    await expect(appeler([refs[0], { ...refs[1], period_start: '2026-11-15' }])).rejects.toThrow(/chevauchantes/)
  } finally { await db.close() }
})
