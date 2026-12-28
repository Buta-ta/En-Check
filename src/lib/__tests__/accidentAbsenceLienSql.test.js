import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('lie uniquement des lignes visibles du même salarié et de la même entreprise, sans créer d’absence', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create function current_admin_id() returns uuid language sql as $$ select case when current_setting('test.admin',true)='oui' then 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid end $$;
      create function admin_has_access_to_enterprise(e uuid) returns boolean language sql as $$ select e::text=current_setting('test.enterprise',true) $$;
      create function encheck_custom_row_allowed(t text,a text,r jsonb) returns boolean language sql as $$ select current_setting('test.write',true)='oui' $$;
      create table work_accidents (id uuid primary key, employee_id uuid not null, enterprise_id uuid not null);
      create table absences (id uuid primary key, employee_id uuid not null, enterprise_id uuid not null);
      insert into work_accidents values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111');
      insert into absences values
        ('cccccccc-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111'),
        ('cccccccc-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111');
      alter table work_accidents enable row level security; alter table absences enable row level security;
      grant select on work_accidents, absences to authenticated;
      create policy lire_accidents on work_accidents to authenticated using (current_setting('test.accident',true)='oui');
      create policy lire_absences on absences to authenticated using (true);
    `)
    await db.exec(readFileSync('supabase/migrations/20261227212208_accident_absence_lien.sql', 'utf8'))
    await db.exec("set role authenticated; select set_config('test.admin','oui',false), set_config('test.enterprise','11111111-1111-4111-8111-111111111111',false), set_config('test.write','oui',false), set_config('test.accident','oui',false)")
    const values = "'cccccccc-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111'"
    await db.exec(`insert into accident_absence_liens (absence_id,accident_id,employee_id,enterprise_id) values (${values})`)
    expect((await db.query('select * from accident_absence_liens')).rows).toHaveLength(1)
    await expect(db.exec(`insert into accident_absence_liens (absence_id,accident_id,employee_id,enterprise_id) values (${values})`)).rejects.toThrow()
    await expect(db.exec("insert into accident_absence_liens values ('cccccccc-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111',now())")).rejects.toThrow()
    await db.exec("select set_config('test.accident','non',false)")
    expect((await db.query('select * from accident_absence_liens')).rows).toHaveLength(0)
    await db.exec("select set_config('test.accident','oui',false),set_config('test.enterprise','22222222-2222-4222-8222-222222222222',false)")
    expect((await db.query('select * from accident_absence_liens')).rows).toHaveLength(0)
    expect((await db.query('select * from absences')).rows).toHaveLength(2)
  } finally { await db.close() }
})
