import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

const SUPER = '11111111-1111-4111-8111-111111111111'
const ADMIN = '22222222-2222-4222-8222-222222222222'
const SALARIE = '33333333-3333-4333-8333-333333333333'
const ENTREPRISE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const AUTRE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const EMPLOYE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const AUTRE_EMPLOYE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const ACCIDENT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const AUTRE_ACCIDENT = 'ffffffff-ffff-4fff-8fff-ffffffffffff'

it('combine les fonctions MFA et sessions du projet avec le registre sécurisé', async () => {
  const db = new PGlite()
  const actor = async (sub, aal = 'aal2') => {
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub, session_id: sub, aal })])
    await db.exec('set role authenticated')
  }
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; grant usage on schema auth to authenticated;
      create function auth.jwt() returns jsonb language sql as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
      create function auth.uid() returns uuid language sql as $$select (auth.jwt()->>'sub')::uuid$$;
      create table admins(id uuid primary key,user_id uuid,is_active boolean,role text,email text);
      create table admin_entreprises(admin_id uuid,enterprise_id uuid,is_active boolean);
      create table auth.users(id uuid,email text); create table auth.sessions(id uuid,user_id uuid,not_after timestamptz); create table auth.mfa_factors(user_id uuid,status text);
      insert into admins values ('${SUPER}','${SUPER}',true,'super_admin','super@example.test'), ('${ADMIN}','${ADMIN}',true,'admin','admin@example.test');
      insert into admin_entreprises values ('${ADMIN}','${ENTREPRISE}',true);
      insert into auth.users values ('${SUPER}','super@example.test'),('${ADMIN}','admin@example.test'),('${SALARIE}','salarie@example.test');
      insert into auth.sessions values ('${SUPER}','${SUPER}',null),('${ADMIN}','${ADMIN}',null),('${SALARIE}','${SALARIE}',null);
      insert into auth.mfa_factors values ('${SUPER}','verified'),('${ADMIN}','verified');
      create function public.encheck_password_change_required() returns boolean language sql as $$select false$$;
      create function public.encheck_custom_row_allowed(t text,a text,r jsonb) returns boolean language sql as $$select coalesce(current_setting('test.custom_allowed',true),'oui') <> 'non'$$;
    `)
    await db.exec(readFileSync('supabase/migrations/20261026000018_admin_mfa_core.sql', 'utf8'))
    await db.exec(readFileSync('supabase/migrations/20261026000019_admin_mfa_obligation.sql', 'utf8'))
    await db.exec(readFileSync('supabase/migrations/20261026000020_admin_mfa_recovery_v2.sql', 'utf8'))
    const identity = readFileSync('supabase/migrations/20261025000009_admin_identity_channels.sql', 'utf8')
    for (const name of ['encheck_admin_channel_allowed', 'current_admin_id', 'admin_has_access_to_enterprise']) {
      const match = identity.match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\$\\$;`, 'i'))
      if (!match) throw new Error(`Fonction manquante : ${name}`)
      await db.exec(match[0])
    }
    await db.exec(`
      grant execute on function public.encheck_admin_channel_allowed(),public.current_admin_id(),public.admin_has_access_to_enterprise(uuid) to authenticated;
      insert into admin_mfa_requirements values ('${SUPER}','${ADMIN}','fixture',now()),('${ADMIN}','${SUPER}','fixture',now());
      create table employees(id uuid primary key,enterprise_id uuid not null);
      create table work_accidents(id uuid primary key,employee_id uuid not null,enterprise_id uuid not null,nature text);
      insert into employees values ('${EMPLOYE}','${ENTREPRISE}'),('${AUTRE_EMPLOYE}','${AUTRE}');
      insert into work_accidents values ('${ACCIDENT}','${EMPLOYE}','${ENTREPRISE}','a'),('${AUTRE_ACCIDENT}','${AUTRE_EMPLOYE}','${AUTRE}','b');
      alter table work_accidents enable row level security;
      grant select on employees to authenticated; grant all on work_accidents to authenticated,anon;
      create policy work_accidents_read on work_accidents for select using (true);
      create policy work_accidents_create on work_accidents for insert with check (true);
      create policy work_accidents_update on work_accidents for update using (true);
    `)
    await db.exec(readFileSync('supabase/migrations/20261227172110_securiser_registre_accidents.sql', 'utf8'))
    await db.exec(`
      create table absences(id uuid primary key default gen_random_uuid(), employee_id uuid not null,enterprise_id uuid not null,start_date date,end_date date,reason text,status text,notes text,document_url text,count_holidays_as_leave boolean,created_by uuid);
      alter table absences enable row level security;
      grant select,insert on absences to authenticated;
      create policy absence_entreprise on absences for all to authenticated using (public.admin_has_access_to_enterprise(enterprise_id)) with check (public.admin_has_access_to_enterprise(enterprise_id));
      create policy absence_mfa on absences as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
    `)
    await db.exec(readFileSync('supabase/migrations/20261227212208_accident_absence_lien.sql', 'utf8'))
    await db.exec(readFileSync('supabase/migrations/20261227212222_accident_absence_creation.sql', 'utf8'))
    await actor(ADMIN)
    expect((await db.query('select id from work_accidents')).rows.map(r => r.id)).toEqual([ACCIDENT])
    await db.exec(`update work_accidents set nature='modifié' where id='${ACCIDENT}'`)
    expect((await db.query('select nature from work_accidents')).rows[0].nature).toBe('modifié')
    const creer = `select public.encheck_creer_absence_accident('${ACCIDENT}','2026-10-12','2026-10-15','autre','en_attente',null,null,false)`
    await db.query(creer)
    expect((await db.query('select * from accident_absence_liens')).rows).toHaveLength(1)
    expect((await db.query('select * from absences')).rows).toHaveLength(1)
    await expect(db.query(`select public.encheck_creer_absence_accident('${AUTRE_ACCIDENT}','2026-10-12','2026-10-15','autre','en_attente',null,null,false)`)).rejects.toThrow(/inaccessible/)
    await actor(SUPER)
    expect((await db.query('select id from work_accidents')).rows).toHaveLength(2)
    expect((await db.query('select * from accident_absence_liens')).rows).toHaveLength(1)
    await actor(ADMIN, 'aal1')
    expect((await db.query('select id from work_accidents')).rows).toHaveLength(0)
    await expect(db.query(creer)).rejects.toThrow()
    expect((await db.query('select * from accident_absence_liens')).rows).toHaveLength(0)
    await actor(SALARIE)
    expect((await db.query('select id from work_accidents')).rows).toHaveLength(0)
    await db.exec(`reset role; insert into admin_session_revocations(session_id,user_id,actor_id,reason) values ('${ADMIN}','${ADMIN}','${SUPER}','fixture')`)
    await actor(ADMIN)
    expect((await db.query('select id from work_accidents')).rows).toHaveLength(0)
  } finally { await db.close() }
}, 30000)
