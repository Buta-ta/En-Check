import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('crée l’absence et son lien ensemble, ou ne crée rien si les droits de liaison manquent', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create function current_admin_id() returns uuid language sql as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
      create function admin_has_access_to_enterprise(e uuid) returns boolean language sql as $$ select e='11111111-1111-4111-8111-111111111111'::uuid $$;
      create function encheck_custom_row_allowed(t text,a text,r jsonb) returns boolean language sql as $$ select current_setting('test.write',true)='oui' $$;
      create table work_accidents (id uuid primary key, employee_id uuid not null, enterprise_id uuid not null);
      create table absences (id uuid primary key default gen_random_uuid(), employee_id uuid not null, enterprise_id uuid not null, start_date date, end_date date, reason text, status text, notes text, document_url text, count_holidays_as_leave boolean, created_by uuid);
      insert into work_accidents values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111');
      alter table work_accidents enable row level security; alter table absences enable row level security;
      grant select on work_accidents to authenticated; grant select,insert on absences to authenticated;
      create policy lire_accidents on work_accidents to authenticated using (current_setting('test.read',true)='oui');
      create policy lire_absences on absences for select to authenticated using (true);
      create policy creer_absences on absences for insert to authenticated with check (true);
    `)
    await db.exec(readFileSync('supabase/migrations/20261227212208_accident_absence_lien.sql', 'utf8'))
    await db.exec(readFileSync('supabase/migrations/20261227212222_accident_absence_creation.sql', 'utf8'))
    await db.exec("set role authenticated; select set_config('test.read','oui',false),set_config('test.write','non',false)")
    const appel = "select encheck_creer_absence_accident('aaaaaaaa-0000-4000-8000-000000000001','2026-10-12','2026-10-15','autre','en_attente',null,null,false)"
    await expect(db.exec(appel)).rejects.toThrow()
    expect((await db.query('select * from absences')).rows).toHaveLength(0)
    await db.exec("select set_config('test.write','oui',false)")
    await db.exec(appel)
    expect((await db.query('select * from absences')).rows).toHaveLength(1)
    expect((await db.query('select * from accident_absence_liens')).rows).toHaveLength(1)
    await expect(db.exec(appel)).rejects.toThrow(/existe déjà/)
    expect((await db.query('select * from absences')).rows).toHaveLength(1)
    await db.exec(appel.replace('2026-10-12','2026-10-16').replace('2026-10-15','2026-10-20'))
    expect((await db.query('select * from absences')).rows).toHaveLength(2)
    await db.exec("select set_config('test.read','non',false)")
    await expect(db.exec(appel)).rejects.toThrow(/inaccessible/)
    expect((await db.query('select * from absences')).rows).toHaveLength(2)
  } finally { await db.close() }
})
