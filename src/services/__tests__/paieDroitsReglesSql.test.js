import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ent = '10000000-0000-4000-8000-000000000001'
const autre = '10000000-0000-4000-8000-000000000002'
const employee = '20000000-0000-4000-8000-000000000001'
const admin = '30000000-0000-4000-8000-000000000001'
const role = '40000000-0000-4000-8000-000000000001'
let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql as $$ select '${admin}'::uuid $$;
    create table admins(id uuid,user_id uuid,is_active boolean);
    create table employees(id uuid,enterprise_id uuid);
    create table admin_permission_roles(id uuid,grants jsonb);
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select '${role}'::uuid $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select current_setting('test.session',true)='yes' $$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select m='payroll' and a='read' and e='${ent}'::uuid $$;
    insert into admins values ('${admin}','${admin}',true);
    insert into employees values ('${employee}','${ent}');
    select set_config('test.session','yes',false);`)
  const original = readFileSync('supabase/migrations/20261127000005_employee_org_custom_role_rls.sql', 'utf8').split('-- Garde spécifique')[0].replace('begin;', '')
  await db.exec(original)
  await db.exec(readFileSync('supabase/migrations/20261228085900_paie_droits_regles_recurrentes.sql', 'utf8'))
})
afterAll(() => db.close())
async function autorise(table, action, row) {
  return (await db.query('select public.encheck_custom_row_allowed($1,$2,$3) as ok', [table, action, row])).rows[0].ok
}
describe('droits personnalisés des règles récurrentes', () => {
  it.each(['employee_allowances', 'employee_deductions'])('autorise uniquement les actions et entreprises attribuées sur %s', async table => {
    expect(await autorise(table, 'read', { enterprise_id: ent, employee_id: employee })).toBe(true)
    expect(await autorise(table, 'update', { enterprise_id: ent, employee_id: employee })).toBe(false)
    expect(await autorise(table, 'read', { enterprise_id: autre, employee_id: employee })).toBe(false)
    expect(await autorise(table, 'read', { enterprise_id: ent, employee_id: autre })).toBe(false)
    expect(await autorise(table, 'read', {})).toBe(false)
  })
  it('ne rend pas accessibles les tables non reconnues ni une session fermée', async () => {
    expect(await autorise('table_inconnue', 'read', { enterprise_id: ent })).toBe(false)
    await db.exec("select set_config('test.session','no',false)")
    expect(await autorise('employee_allowances', 'read', { enterprise_id: ent, employee_id: employee })).toBe(false)
  })
  it('refuse de remplacer une garde dont le contenu a changé', async () => {
    await db.exec(`create or replace function public.encheck_custom_row_allowed(p_table text, p_action text, p_row jsonb) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$ select false $$`)
    await expect(db.exec(readFileSync('supabase/migrations/20261228085900_paie_droits_regles_recurrentes.sql', 'utf8'))).rejects.toThrow(/audit requis/)
  })

})
