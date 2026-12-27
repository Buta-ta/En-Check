import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('reprend uniquement les taux des profils actifs uniques, sans écraser les bases mensuelles', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role authenticated;
      create table employees (id text primary key, enterprise_id text, salaire_base numeric);
      create function encheck_custom_row_allowed(t text, a text, r jsonb) returns boolean language sql as $$ select true $$;
      create policy encheck_custom_read on employees as restrictive for select to authenticated using (encheck_custom_row_allowed('employees','read',to_jsonb(employees.*)));
      create policy encheck_custom_create on employees as restrictive for insert to authenticated with check (encheck_custom_row_allowed('employees','create',to_jsonb(employees.*)));
      create policy encheck_custom_update on employees as restrictive for update to authenticated using (encheck_custom_row_allowed('employees','update',to_jsonb(employees.*))) with check (encheck_custom_row_allowed('employees','update',to_jsonb(employees.*)));
      create policy encheck_custom_delete on employees as restrictive for delete to authenticated using (encheck_custom_row_allowed('employees','delete',to_jsonb(employees.*)));
      create function simuler_garde() returns trigger language plpgsql as $$ begin return new; end $$;
      create trigger encheck_employees_remuneration_guard before update on employees for each row execute function simuler_garde();
      create table employee_payroll_profiles (employee_id text, enterprise_id text, salary_type text, hourly_rate numeric, daily_rate numeric, base_salary numeric, is_active boolean);
      insert into employees values ('chacha','a',200000), ('horaire','a',200000), ('absent','a',null), ('multiple','a',200000), ('sansprofil','a',150000), ('autre','b',50000);
      insert into employee_payroll_profiles values
        ('chacha','a','monthly',0,0,249999,true), ('horaire','a','hourly',1500,0,0,true),
        ('absent','a','monthly',0,0,120000,true), ('multiple','a','daily',0,5000,0,true),
        ('multiple','a','hourly',1000,0,0,true), ('autre','a','daily',0,8000,0,true);
    `)
    await db.exec(readFileSync('supabase/migrations/20261226100000_remuneration_fiche_salarie.sql', 'utf8'))
    const { rows } = await db.query('select id, salaire_base, salary_type, hourly_rate, daily_rate from employees order by id')
    const parId = Object.fromEntries(rows.map(row => [row.id, row]))
    expect(parId.chacha).toMatchObject({ salaire_base: '200000', salary_type: 'monthly', hourly_rate: null })
    expect(parId.horaire).toMatchObject({ salaire_base: '200000', salary_type: 'hourly', hourly_rate: '1500', daily_rate: null })
    expect(parId.absent).toMatchObject({ salaire_base: null, salary_type: 'monthly' })
    expect(parId.multiple).toMatchObject({ salary_type: null, hourly_rate: null, daily_rate: null })
    expect(parId.sansprofil.salary_type).toBe('monthly')
    expect(parId.autre).toMatchObject({ salary_type: 'monthly', daily_rate: null })
  } finally { await db.close() }
})

it('refuse la migration si une politique de lecture active est trop large', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role authenticated;
      create table employees (id text primary key, enterprise_id text, is_active boolean, salaire_base numeric);
      alter table employees enable row level security;
      grant select on employees to authenticated;
      create policy "Allow public read access to employees" on employees for select to public using (is_active = true);
    `)
    const migration = readFileSync('supabase/migrations/20261226100000_remuneration_fiche_salarie.sql', 'utf8')
    await expect(db.exec(migration)).rejects.toThrow(/accès aux rémunérations employees à sécuriser/)
    const { rows } = await db.query("select column_name from information_schema.columns where table_schema='public' and table_name='employees' and column_name='hourly_rate'")
    expect(rows).toEqual([])
  } finally { await db.close() }
})
