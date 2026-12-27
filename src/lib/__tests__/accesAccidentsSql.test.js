import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('ferme le registre aux non-admins, autres entreprises et sessions sans MFA', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create function current_admin_id() returns uuid language sql as $$ select case when current_setting('test.admin',true)='oui' then 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid end $$;
      create function admin_has_access_to_enterprise(e uuid) returns boolean language sql as $$ select e::text=current_setting('test.entreprise',true) $$;
      create function encheck_admin_channel_allowed() returns boolean language sql as $$ select current_setting('test.session',true)='oui' $$;
      create function encheck_mfa_access_allowed() returns boolean language sql as $$ select current_setting('test.mfa',true)='oui' $$;
      create function encheck_custom_row_allowed(t text,a text,r jsonb) returns boolean language sql as $$ select current_setting('test.custom',true) <> 'refuse' $$;
      create table employees (id uuid primary key, enterprise_id uuid not null);
      create table work_accidents (id uuid primary key, employee_id uuid not null, enterprise_id uuid not null, nature text);
      insert into employees values ('bbbbbbbb-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111'), ('bbbbbbbb-0000-4000-8000-000000000002','22222222-2222-4222-8222-222222222222');
      insert into work_accidents values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','test'), ('aaaaaaaa-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000002','22222222-2222-4222-8222-222222222222','test');
      alter table work_accidents enable row level security;
      grant select on employees to authenticated; grant all on work_accidents to anon, authenticated;
      create policy work_accidents_read on work_accidents for select using (true);
      create policy work_accidents_create on work_accidents for insert with check (true);
      create policy work_accidents_update on work_accidents for update using (true);
    `)
    await db.exec(readFileSync('supabase/migrations/20261227172110_securiser_registre_accidents.sql','utf8'))
    // Une future politique permissive ne doit pas contourner les garde-fous.
    await db.exec('create policy accident_mauvaise_politique on work_accidents for all to authenticated using (true) with check (true)')
    const droits = (await db.query("select has_table_privilege('anon','work_accidents','select') anon, has_table_privilege('authenticated','work_accidents','truncate') truncate")).rows[0]
    expect(droits).toEqual({ anon: false, truncate: false })
    await db.exec("set role authenticated; select set_config('test.admin','oui',false),set_config('test.entreprise','11111111-1111-4111-8111-111111111111',false),set_config('test.session','oui',false),set_config('test.mfa','oui',false),set_config('test.custom','ok',false)")
    expect((await db.query('select id from work_accidents')).rows).toHaveLength(1)
    await expect(db.exec("insert into work_accidents values ('aaaaaaaa-0000-4000-8000-000000000003','bbbbbbbb-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','test')")).rejects.toThrow()
    await db.exec("insert into work_accidents values ('aaaaaaaa-0000-4000-8000-000000000004','bbbbbbbb-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','initial')")
    await db.exec("update work_accidents set nature='modifié' where id='aaaaaaaa-0000-4000-8000-000000000004'")
    expect((await db.query("select nature from work_accidents where id='aaaaaaaa-0000-4000-8000-000000000004'")).rows[0].nature).toBe('modifié')
    await expect(db.exec("update work_accidents set employee_id='bbbbbbbb-0000-4000-8000-000000000002' where id='aaaaaaaa-0000-4000-8000-000000000004'")).rejects.toThrow()
    await db.exec("select set_config('test.mfa','non',false)")
    expect((await db.query('select id from work_accidents')).rows).toHaveLength(0)
    await db.exec("select set_config('test.mfa','oui',false),set_config('test.session','non',false)")
    expect((await db.query('select id from work_accidents')).rows).toHaveLength(0)
    await db.exec("select set_config('test.session','oui',false),set_config('test.admin','non',false)")
    expect((await db.query('select id from work_accidents')).rows).toHaveLength(0)
    await db.exec("select set_config('test.admin','oui',false),set_config('test.custom','refuse',false)")
    expect((await db.query('select id from work_accidents')).rows).toHaveLength(0)
  } finally { await db.close() }
})
