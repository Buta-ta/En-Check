import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Simulation locale : ne remplace ni une sauvegarde, ni la validation du
// mécanisme d'exécution et de suivi sur la plateforme Supabase réelle.
it('applique les six migrations CNSS dans l’ordre avec historique transactionnel simulé', async () => {
  const db = new PGlite()
  const migrations = [
    '20261222114017_cnss_declarations_acces',
    '20261222114038_benin_date_depart_effectif',
    '20261222114055_paie_qualification_cnss',
    '20261222114153_cnss_validations_tracees',
    '20261222114228_cnss_regroupements_tracees',
    '20261222114247_cnss_lecture_periode',
  ]
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema supabase_migrations;
      create table supabase_migrations.schema_migrations(version text primary key, name text, statements text[]);
      create table enterprises(id uuid primary key);
      create table employees(id uuid primary key, enterprise_id uuid, first_name text, last_name text, matricule text,
        cnps_number text, hire_date date, contract_end_date date, is_active boolean);
      create table employee_payslips(id uuid primary key, enterprise_id uuid, employee_id uuid, slip_number text,
        gross_salary numeric, net_salary numeric, worked_days numeric, worked_hours numeric, bonuses_total numeric,
        period_start date, period_end date, currency text, details jsonb, status text, sent_at timestamptz,
        is_deleted boolean, est_vivant boolean, is_rectification boolean, original_payslip_id uuid, version integer);
      create table payroll_bonuses(id uuid primary key);
      create table employee_allowances(id uuid primary key);
      create table cnss_declarations(id uuid primary key, enterprise_id uuid);
      alter table cnss_declarations enable row level security;
      grant all on cnss_declarations to anon, authenticated;
      create function current_admin_id() returns uuid language sql as $$ select null::uuid $$;
      create function is_super_admin() returns boolean language sql as $$ select false $$;
      create function encheck_mfa_access_allowed() returns boolean language sql as $$ select false $$;
      create function admin_has_access_to_enterprise(uuid) returns boolean language sql as $$ select false $$;
      create function encheck_custom_role_id() returns uuid language sql as $$ select null::uuid $$;
      create function encheck_custom_row_allowed(text,text,jsonb) returns boolean language sql as $$ select false $$;
    `)
    const first = readFileSync(`supabase/migrations/${migrations[0]}.sql`, 'utf8')
    await db.exec('begin')
    await db.exec(first)
    await expect(db.query('insert into supabase_migrations.schema_migrations(version) values (null)')).rejects.toThrow()
    await db.exec('rollback')
    expect((await db.query("select has_table_privilege('anon', 'public.cnss_declarations', 'TRUNCATE') as granted")).rows[0].granted).toBe(true)
    expect((await db.query('select count(*)::int as n from supabase_migrations.schema_migrations')).rows[0].n).toBe(0)

    for (const fichier of migrations) {
      const [version, ...nom] = fichier.split('_')
      const sql = readFileSync(`supabase/migrations/${fichier}.sql`, 'utf8')
      await db.exec('begin')
      await db.exec(sql)
      await db.query('insert into supabase_migrations.schema_migrations(version,name,statements) values ($1,$2,$3::text[])', [version, nom.join('_'), [sql]])
      await db.exec('commit')
    }
    const historique = (await db.query('select version, name from supabase_migrations.schema_migrations order by version')).rows
    expect(historique.map(x => `${x.version}_${x.name}`)).toEqual(migrations)
    expect((await db.query("select has_table_privilege('anon','public.cnss_declarations','SELECT') as lecture, has_table_privilege('authenticated','public.cnss_declarations','TRUNCATE') as truncate, has_table_privilege('authenticated','public.cnss_declarations','SELECT') as lecture_auth")).rows[0])
      .toEqual({ lecture: false, truncate: false, lecture_auth: true })
    expect((await db.query("select to_regclass('public.cnss_validations_tracees') is not null as validations, to_regclass('public.cnss_regroupements_tracees') is not null as regroupements, to_regprocedure('public.encheck_cnss_lire_periode(uuid,date,date)') is not null as lecture")).rows[0])
      .toEqual({ validations: true, regroupements: true, lecture: true })
  } finally { await db.close() }
})
