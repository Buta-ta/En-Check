import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('historise les changements, protège les entreprises et ne suppose pas le passé', async () => {
  const db = new PGlite()
  const sal = '20000000-0000-0000-0000-000000000001'
  const autre = '20000000-0000-0000-0000-000000000002'
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select '40000000-0000-0000-0000-000000000001'::uuid $$;
      create function public.get_current_employee() returns table(employee_id uuid, enterprise_id uuid) language sql stable as $$ select nullif(current_setting('test.employee',true),'')::uuid, null::uuid $$;
      create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$ select $1::text = current_setting('test.ent',true) $$;
      create table employees (id uuid primary key, enterprise_id uuid not null);
      create table employee_amo (employee_id uuid primary key references employees, organisme text, prime_annuelle numeric(14,2), part_employeur_pct numeric(5,2) not null default 80, nb_ayants_droit smallint not null default 0, police_reference text, date_effet date);
      insert into employees values ('${sal}','10000000-0000-0000-0000-000000000001'),('${autre}','10000000-0000-0000-0000-000000000002');
      insert into employee_amo values ('${sal}', 'NSIA', 16000, 80, 0, 'P1', '2020-01-01');
      alter table employees enable row level security; alter table employee_amo enable row level security;
      create policy emp_select on employees for select to authenticated using (public.admin_has_access_to_enterprise(enterprise_id));
      create policy amo_select on employee_amo for all to authenticated using (exists (select 1 from employees e where e.id=employee_id)) with check (exists (select 1 from employees e where e.id=employee_id));
      grant usage on schema auth to authenticated; grant select on employees to authenticated; grant select,insert,update,delete on employee_amo to authenticated;`)
    await db.exec(readFileSync('supabase/migrations/20261225133533_amo_historique_versions.sql', 'utf8'))
    await db.exec(`set role authenticated; select set_config('test.ent','10000000-0000-0000-0000-000000000001',false)`)
    const lire = mois => db.query('select public.encheck_amo_pour_mois($1,$2) as r', [sal, mois])
    const lirePersonnel = async () => (await db.query('select public.encheck_ma_couverture_amo() as r')).rows[0].r
    expect(await lirePersonnel()).toBeNull()
    await db.exec(`select set_config('test.employee','${sal}',false)`)
    expect(Number((await lirePersonnel()).prime_annuelle)).toBe(16000)
    expect((await lire('2020-02-01')).rows[0].r.etat).toBe('inconnue')
    await db.query("update employee_amo set prime_annuelle=24000,date_effet='2090-01-15' where employee_id=$1", [sal])
    expect(Number((await lirePersonnel()).prime_annuelle)).toBe(16000) // une version future ne remplace pas la couverture actuelle
    const actuel = (await lire('2090-01-01')).rows[0].r
    expect(actuel.etat).toBe('connue'); expect(Number(actuel.version.prime_annuelle)).toBe(24000)
    await db.query("update employee_amo set prime_annuelle=25000,date_effet='2090-01-15' where employee_id=$1", [sal])
    expect((await db.query('select * from employee_amo_versions where employee_id=$1', [sal])).rows).toHaveLength(3)
    await db.query("update employee_amo set prime_annuelle=36000,date_effet='2091-02-01' where employee_id=$1", [sal])
    expect(Number((await lire('2090-12-01')).rows[0].r.version.prime_annuelle)).toBe(25000)
    expect(Number((await lire('2091-02-01')).rows[0].r.version.prime_annuelle)).toBe(36000)
    await expect(db.query("update employee_amo set prime_annuelle=26000,date_effet='2089-12-01' where employee_id=$1", [sal])).rejects.toThrow(/dernier mois/)
    expect(Number((await db.query('select prime_annuelle from employee_amo where employee_id=$1', [sal])).rows[0].prime_annuelle)).toBe(36000)
    await expect(db.query("insert into employee_amo(employee_id,part_employeur_pct,nb_ayants_droit,date_effet) values ($1,80,0,'2091-01-01')", [autre])).rejects.toThrow(/row-level security/)

    await expect(db.query('delete from employee_amo where employee_id=$1', [sal])).rejects.toThrow(/permission denied/)
    await expect(db.query('select public.encheck_amo_pour_mois($1,$2)', [autre, '2090-01-01'])).rejects.toThrow(/inaccessible/)
    await db.exec(`select set_config('test.employee','${autre}',false)`)
    expect((await lirePersonnel()).statut).toBe('couverture_non_etablie')
    await db.exec('reset role; set role anon')
    await expect(lirePersonnel()).rejects.toThrow(/permission denied/)
    await expect(lire('2090-01-01')).rejects.toThrow(/permission denied/)
  } finally { await db.close() }
})
