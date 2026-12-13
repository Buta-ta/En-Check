import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261212000001_employee_profile_history_self_read.sql', import.meta.url),
  'utf8',
)
let db
const enterpriseId = '10000000-0000-4000-8000-000000000001'
const employeeId = '20000000-0000-4000-8000-000000000001'
const otherEmployeeId = '20000000-0000-4000-8000-000000000002'
const employeeUserId = '30000000-0000-4000-8000-000000000001'
const otherUserId = '30000000-0000-4000-8000-000000000002'
const adminUserId = '30000000-0000-4000-8000-000000000003'

async function connectAs(userId, role = 'authenticated') {
  await db.exec(`reset role; set request.jwt.claim.sub='${userId || ''}'`)
  if (role) await db.exec(`set role ${role}`)
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.admins (id uuid primary key, user_id uuid, first_name text, last_name text);
    create table public.employees (
      id uuid primary key, enterprise_id uuid not null, user_id uuid,
      first_name text, last_name text, is_active boolean, employee_portal_enabled boolean
    );
    create table public.encheck_employee_change_events (
      id bigint generated always as identity primary key, enterprise_id uuid not null,
      employee_id uuid not null, action text not null, actor_user_id uuid,
      actor_type text not null, changed_fields jsonb not null, occurred_at timestamptz not null
    );
    create function public.encheck_employe_courant() returns uuid language sql stable security definer as $$
      select id from public.employees where user_id=auth.uid() limit 1
    $$;
    insert into public.admins values ('${adminUserId}', '${adminUserId}', 'Ada', 'Admin');
    insert into public.employees values
      ('${employeeId}', '${enterpriseId}', '${employeeUserId}', 'Awa', 'Kossi', true, true),
      ('${otherEmployeeId}', '${enterpriseId}', '${otherUserId}', 'Sam', 'Autre', true, true);
    insert into public.encheck_employee_change_events
      (enterprise_id, employee_id, action, actor_user_id, actor_type, changed_fields, occurred_at)
    values
      ('${enterpriseId}', '${employeeId}', 'updated', '${adminUserId}', 'admin',
       '{"first_name":{"before":"Awa","after":"Aminata","sensitive":false},"salary":{"before":"[masqué]","after":"[masqué]","sensitive":true},"national_id_number":{"before":"[masqué]","after":"[masqué]","sensitive":true}}', now()),
      ('${enterpriseId}', '${otherEmployeeId}', 'updated', '${adminUserId}', 'admin',
       '{"phone":{"before":"97000000","after":"97000001","sensitive":false}}', now());
  `)
  await db.exec(migration)
}, 30000)

afterAll(async () => { await db?.close() })

describe('Historique du dossier vu par le salarié', () => {
  it('déduit le salarié de la session et ne renvoie que les champs autorisés', async () => {
    await connectAs(employeeUserId)
    const { rows } = await db.query('select * from public.encheck_employee_own_change_history(50)')
    expect(rows).toHaveLength(1)
    expect(rows[0].actor_label).toBe('Ada Admin')
    expect(rows[0].changed_fields).toEqual({
      first_name: { before: 'Awa', after: 'Aminata', sensitive: false },
    })
    expect(JSON.stringify(rows[0])).not.toMatch(/salary|national_id_number|masqué/)
  })

  it('ne permet ni de lire la fiche d’un autre salarié ni d’appeler la RPC en anonyme', async () => {
    await connectAs(otherUserId)
    const { rows } = await db.query('select * from public.encheck_employee_own_change_history(50)')
    expect(rows).toHaveLength(1)
    expect(rows[0].changed_fields).toEqual({
      phone: { before: '97000000', after: '97000001', sensitive: false },
    })
    expect((await db.query("select has_function_privilege('anon','public.encheck_employee_own_change_history(integer)','execute') as allowed")).rows[0].allowed).toBe(false)
  })

  it('refuse les fiches inactives ou sans accès au portail et borne la taille', async () => {
    await connectAs(employeeUserId, null)
    await db.exec(`update public.employees set employee_portal_enabled=false where id='${employeeId}'`)
    await connectAs(employeeUserId)
    await expect(db.query('select * from public.encheck_employee_own_change_history(50)')).rejects.toThrow('désactivé')
    await connectAs(employeeUserId, null)
    await db.exec(`update public.employees set employee_portal_enabled=true, is_active=false where id='${employeeId}'`)
    await connectAs(employeeUserId)
    await expect(db.query('select * from public.encheck_employee_own_change_history(50)')).rejects.toThrow('désactivé')
    await connectAs(employeeUserId, null)
    await db.exec(`update public.employees set is_active=true where id='${employeeId}'`)
    await connectAs(employeeUserId)
    const { rows } = await db.query('select * from public.encheck_employee_own_change_history(9999)')
    expect(rows.length).toBeLessThanOrEqual(200)
  })
})
