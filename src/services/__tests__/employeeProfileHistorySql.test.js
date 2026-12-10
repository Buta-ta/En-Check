import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261127000002_employee_profile_history.sql', import.meta.url),
  'utf8',
)
let db
const enterpriseId = '10000000-0000-4000-8000-000000000001'
const employeeId = '20000000-0000-4000-8000-000000000001'
const adminUserId = '30000000-0000-4000-8000-000000000001'
const employeeUserId = '30000000-0000-4000-8000-000000000002'
const otherAdminId = '30000000-0000-4000-8000-000000000003'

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
    create table public.admins (
      id uuid primary key, user_id uuid unique, first_name text, last_name text,
      role text, is_active boolean not null default true
    );
    create table public.employees (
      id uuid primary key, enterprise_id uuid not null, user_id uuid,
      first_name text, last_name text, email text, phone text,
      pin_hash text, national_id_number text, is_active boolean default true,
      employee_portal_enabled boolean default true,
      created_at timestamptz default now(), updated_at timestamptz default now()
    );
    create function public.current_admin_id() returns uuid language sql stable security definer as $$
      select id from public.admins where user_id=auth.uid() and is_active
    $$;
    create function public.admin_has_access_to_enterprise(target_enterprise_id uuid)
    returns boolean language sql stable security definer as $$
      select exists(select 1 from public.admins a where a.id=public.current_admin_id()
        and (a.role='super_admin' or a.id='${adminUserId}'::uuid)
        and (a.role='super_admin' or target_enterprise_id='${enterpriseId}'::uuid))
    $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$ select false $$;
    create function public.encheck_employe_courant() returns uuid language sql stable security definer as $$
      select id from public.employees where user_id=auth.uid() limit 1
    $$;
    insert into public.admins values
      ('${adminUserId}', '${adminUserId}', 'Ada', 'Admin', 'admin', true),
      ('${otherAdminId}', '${otherAdminId}', 'Sam', 'Autre', 'admin', true);
  `)
  await db.exec(migration)
  await db.exec(`
    insert into public.employees (
      id, enterprise_id, user_id, first_name, last_name, email, phone,
      pin_hash, national_id_number, is_active, employee_portal_enabled
    ) values (
      '${employeeId}', '${enterpriseId}', '${employeeUserId}', 'Awa', 'Kossi',
      'awa@example.test', '97000000', 'secret-hash', 'BJ123456', true, true
    );
  `)
}, 30000)

afterAll(async () => { await db?.close() })

describe('Historique des modifications du dossier salarié', () => {
  it('consigne les changements faits en base sans stocker les secrets en clair', async () => {
    await connectAs(adminUserId, null)
    await db.exec(`
      update public.employees
         set phone='97000001', pin_hash='new-secret-hash', national_id_number='BJ999999',
             updated_at=now() + interval '1 second'
       where id='${employeeId}';
    `)
    const { rows } = await db.query(`
      select action, actor_type, changed_fields
        from public.encheck_employee_change_events
       where employee_id='${employeeId}' and action='updated'
    `)
    expect(rows).toHaveLength(1)
    expect(rows[0].actor_type).toBe('admin')
    expect(rows[0].changed_fields.phone).toEqual({ before: '97000000', after: '97000001', sensitive: false })
    expect(rows[0].changed_fields.pin_hash).toEqual({ before: '[masqué]', after: '[masqué]', sensitive: true })
    expect(rows[0].changed_fields.national_id_number).toEqual({ before: '[masqué]', after: '[masqué]', sensitive: true })
    expect(JSON.stringify(rows[0].changed_fields)).not.toContain('secret-hash')
  })

  it('ignore un PATCH sans changement métier et trace création/désactivation', async () => {
    await connectAs(adminUserId, null)
    await db.exec(`update public.employees set updated_at=now() + interval '2 seconds' where id='${employeeId}'`)
    let rows = (await db.query(`select action from public.encheck_employee_change_events where employee_id='${employeeId}' order by id`)).rows
    expect(rows.map((row) => row.action)).toEqual(['created', 'updated'])
    await db.exec(`update public.employees set is_active=false where id='${employeeId}'`)
    rows = (await db.query(`select action from public.encheck_employee_change_events where employee_id='${employeeId}' order by id`)).rows
    expect(rows.map((row) => row.action)).toEqual(['created', 'updated', 'deactivated'])
  })

  it('réserve la lecture au rôle admin autorisé et au RPC contrôlé', async () => {
    expect((await db.query("select has_table_privilege('authenticated','public.encheck_employee_change_events','select') as can_read")).rows[0].can_read).toBe(false)
    await connectAs(adminUserId)
    const allowed = await db.query(`select id, actor_label from public.encheck_employee_change_history('${employeeId}', 10)`)
    expect(allowed.rows.length).toBeGreaterThan(0)
    expect(allowed.rows[0].actor_label).toBe('Ada Admin')

    await connectAs(otherAdminId)
    await expect(db.query(`select * from public.encheck_employee_change_history('${employeeId}', 10)`)).rejects.toThrow('Accès refusé')

    await connectAs(employeeUserId)
    await expect(db.query(`select * from public.encheck_employee_change_history('${employeeId}', 10)`)).rejects.toThrow('Accès réservé')
  })

  it('protège le journal contre les modifications et suppressions a posteriori', async () => {
    await db.exec('reset role')
    await expect(db.exec(`update public.encheck_employee_change_events set action='updated' where employee_id='${employeeId}'`)).rejects.toThrow('immuable')
    await expect(db.exec(`delete from public.encheck_employee_change_events where employee_id='${employeeId}'`)).rejects.toThrow('immuable')
  })

  it('borne la taille demandée et n’expose pas la fonction aux anonymes', async () => {
    expect((await db.query("select has_function_privilege('anon','public.encheck_employee_change_history(uuid,integer)','execute') as can_call")).rows[0].can_call).toBe(false)
    await connectAs(adminUserId)
    const { rows } = await db.query(`select * from public.encheck_employee_change_history('${employeeId}', 9999)`)
    expect(rows.length).toBeLessThanOrEqual(200)
  })
})
