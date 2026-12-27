import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('borne localement les fiches aux droits existants et interdit la modification salariale par le salarié', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      create function public.current_admin_id() returns uuid language sql stable as $$ select case when current_setting('test.role',true) in ('admin','super','custom') then 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid else null end $$;
      create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select case when current_setting('test.role',true)='custom' then 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid else null end $$;
      create function public.admin_has_access_to_enterprise(e uuid) returns boolean language sql stable as $$ select current_setting('test.role',true) in ('super','custom') or (current_setting('test.role',true)='admin' and e='11111111-1111-4111-8111-111111111111'::uuid) $$;
      create function public.encheck_custom_row_allowed(t text, a text, r jsonb) returns boolean language sql stable as $$ select case when public.encheck_custom_role_id() is null then true else r->>'enterprise_id'='11111111-1111-4111-8111-111111111111' end $$;
      create table employees (id uuid primary key, enterprise_id uuid, user_id uuid, is_active boolean, salaire_base numeric, mode_paiement text, payment_frequency text, preferred_payment_day integer, phone text);
      alter table employees enable row level security;
      grant usage on schema public, auth to authenticated;
      grant select, update on employees to authenticated;
      create policy "Allow public read access to employees" on employees for select to public using (is_active);
      create policy "Allow read access to active employees" on employees for select to public using (is_active);
      create policy encheck_custom_read on employees as restrictive for select to authenticated using (public.encheck_custom_row_allowed('employees','read',to_jsonb(employees.*)));
      create policy encheck_custom_update on employees as restrictive for update to authenticated using (public.encheck_custom_row_allowed('employees','update',to_jsonb(employees.*))) with check (true);
      create policy encheck_custom_create on employees as restrictive for insert to authenticated with check (public.encheck_custom_row_allowed('employees','create',to_jsonb(employees.*)));
      create policy encheck_custom_delete on employees as restrictive for delete to authenticated using (public.encheck_custom_row_allowed('employees','delete',to_jsonb(employees.*)));
      create policy admins_select_employees on employees for select to authenticated using (public.admin_has_access_to_enterprise(enterprise_id));
      create policy admins_update_employees on employees for update to authenticated using (public.admin_has_access_to_enterprise(enterprise_id)) with check (public.admin_has_access_to_enterprise(enterprise_id));
      create policy employees_view_own_profile on employees for select to authenticated using (user_id=auth.uid());
      create policy employees_update_own_profile on employees for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
      insert into employees values
        ('aaaaaaaa-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true,200000,'especes','monthly',28,'ancien'),
        ('aaaaaaaa-0000-4000-8000-000000000002','22222222-2222-4222-8222-222222222222',null,true,120000,'virement','monthly',28,'autre');
    `)
    await db.exec(readFileSync('supabase/migrations/20261227212251_securiser_acces_remuneration_employees.sql', 'utf8'))
    await db.exec("set role authenticated; select set_config('test.uid','cccccccc-cccc-4ccc-8ccc-cccccccccccc',false); select set_config('test.role','employee',false);")
    expect((await db.query('select id from employees')).rows).toHaveLength(1)
    await expect(db.exec('update employees set salaire_base=1')).rejects.toThrow(/non autorisée/)
    await db.exec("update employees set phone='nouveau'")
    expect((await db.query('select phone from employees')).rows[0].phone).toBe('nouveau')
    await db.exec("select set_config('test.role','admin',false)")
    expect((await db.query('select id from employees')).rows).toHaveLength(1)
    await db.exec('update employees set salaire_base=210000')
    await db.exec("select set_config('test.role','custom',false)")
    expect((await db.query('select id from employees')).rows).toHaveLength(1)
    expect((await db.query("select count(*)::int n from employees where enterprise_id='22222222-2222-4222-8222-222222222222'")).rows[0].n).toBe(0)
    await db.exec('update employees set salaire_base=220000')
    await db.exec("select set_config('test.role','super',false)")
    expect((await db.query('select id from employees')).rows).toHaveLength(2)
    await db.exec(`reset role;
      create table employee_payroll_profiles (employee_id uuid, enterprise_id uuid, salary_type text, hourly_rate numeric, daily_rate numeric, is_active boolean);
      insert into employee_payroll_profiles values ('aaaaaaaa-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','hourly',1500,0,true);
    `)
    await db.exec(readFileSync('supabase/migrations/20261227212302_remuneration_fiche_salarie.sql', 'utf8'))
    expect((await db.query("select salary_type, hourly_rate from employees where id='aaaaaaaa-0000-4000-8000-000000000001'")).rows[0]).toMatchObject({ salary_type: 'hourly', hourly_rate: '1500' })
    await db.exec("set role authenticated; select set_config('test.role','employee',false)")
    await expect(db.exec('update employees set hourly_rate=5')).rejects.toThrow(/non autorisée/)
    await db.exec('reset role')
    const privileges = await db.query("select has_function_privilege('authenticated','public.encheck_employees_remuneration_guard()','execute') as auth, has_function_privilege('anon','public.encheck_employees_remuneration_guard()','execute') as anon")
    expect(privileges.rows[0]).toEqual({ auth: false, anon: false })
  } finally { await db.close() }
})
