import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261127000003_employee_reporting_hierarchy.sql', import.meta.url),
  'utf8',
)
const rlsCorrection = readFileSync(
  new URL('../../../supabase/migrations/20261127000004_employee_org_rls_action_scopes.sql', import.meta.url),
  'utf8',
)
const rlsHardening = readFileSync(
  new URL('../../../supabase/migrations/20261127000005_employee_org_custom_role_rls.sql', import.meta.url),
  'utf8',
)
let db
const entA = '10000000-0000-4000-8000-000000000001'
const entB = '10000000-0000-4000-8000-000000000002'
const idA = '20000000-0000-4000-8000-000000000001'
const idB = '20000000-0000-4000-8000-000000000002'
const idC = '20000000-0000-4000-8000-000000000003'
const idD = '20000000-0000-4000-8000-000000000004'

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.current_admin_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_employe_courant() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$ select true $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_custom_has_permission(text, text, uuid) returns boolean language sql stable as $$ select true $$;
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
    create function public.encheck_custom_row_allowed(text, text, jsonb) returns boolean language sql stable as $$ select true $$;
    create table public.enterprises (id uuid primary key);
    insert into public.enterprises (id) values ('${entA}'), ('${entB}');
    create table public.encheck_employee_change_events (
      id bigint generated always as identity primary key,
      enterprise_id uuid not null,
      employee_id uuid not null,
      action text not null,
      actor_user_id uuid,
      actor_type text not null,
      changed_fields jsonb not null
    );
    create table public.employees (
      id uuid primary key,
      enterprise_id uuid not null,
      first_name text,
      last_name text,
      is_active boolean default true
    );
    insert into public.employees (id, enterprise_id, first_name, last_name) values
      ('${idA}', '${entA}', 'Awa', 'Gérant'),
      ('${idB}', '${entA}', 'Binta', 'Manager'),
      ('${idC}', '${entA}', 'Célestin', 'Employé'),
      ('${idD}', '${entB}', 'Dara', 'Autre');
  `)
  await db.exec(migration)
  await db.exec(rlsCorrection)
  await db.exec(rlsHardening)
}, 30000)

afterAll(async () => { await db?.close() })

describe('Permissions de l’organisation', () => {
  it('utilise le helper privé SECURITY DEFINER pour chaque action autorisée', () => {
    const guardStart = rlsHardening.indexOf('create or replace function public.encheck_employee_org_row_allowed')
    const guardEnd = rlsHardening.indexOf('revoke all on function public.encheck_employee_org_row_allowed', guardStart)
    const policyStart = rlsHardening.indexOf('-- Remplace les anciennes politiques')
    const policyEnd = rlsHardening.indexOf('commit;', policyStart)
    const guard = rlsHardening.slice(guardStart, guardEnd)
    const policies = rlsHardening.slice(policyStart, policyEnd)
    for (const table of ['employee_reporting_lines', 'enterprise_org_levels', 'enterprise_org_units', 'employee_org_unit_assignments']) {
      expect(guard).toContain(`'${table}'`)
      expect(policies).toContain(`v_table || '_create'`)
      expect(policies).toContain(`v_table || '_update'`)
      expect(policies).toContain(`v_table || '_delete'`)
    }
    expect(policies).toContain('encheck_employee_org_row_allowed')
    expect(policies).not.toContain('encheck_custom_has_permission')
    expect(rlsHardening).toContain("p_row->>'assigned_employee_id'")
    expect(rlsHardening).toContain("p_row->>'team_id'")
  })
})

describe('Liens hiérarchiques employés', () => {
  it('autorise une relation responsable-collaborateur dans la même entreprise', async () => {
    await db.query('update public.employees set manager_employee_id=$1 where id=$2', [idB, idC])
    const { rows } = await db.query('select manager_employee_id from public.employees where id=$1', [idC])
    expect(rows[0].manager_employee_id).toBe(idB)
  })

  it('refuse l’auto-rattachement, les responsables hors entreprise et le déplacement d’un manager affecté', async () => {
    await expect(db.query('update public.employees set enterprise_id=$1 where id=$2', [entB, idB]))
      .rejects.toThrow('Réaffectez les responsables directs')
    await expect(db.query('update public.employees set manager_employee_id=$1 where id=$1', [idA]))
      .rejects.toThrow('propre responsable')
    await expect(db.query('update public.employees set manager_employee_id=$1 where id=$2', [idD, idC]))
      .rejects.toThrow('même entreprise')
  })

  it('refuse les boucles hiérarchiques, même à plusieurs niveaux', async () => {
    await db.query('update public.employees set manager_employee_id=$1 where id=$2', [idB, idA])
    await expect(db.query('update public.employees set manager_employee_id=$1 where id=$2', [idA, idB]))
      .rejects.toThrow('boucle')
  })

  it('autorise des responsables secondaires typés sans confondre unité et reporting, et bloque les cycles matriciels', async () => {
    await db.query(`insert into public.employee_reporting_lines
      (enterprise_id, employee_id, manager_employee_id, relationship_type, label)
      values ($1, $2, $3, 'functional', 'Référent métier')`, [entA, idC, idA])
    const { rows } = await db.query('select relationship_type, label from public.employee_reporting_lines where employee_id=$1', [idC])
    expect(rows).toEqual([{ relationship_type: 'functional', label: 'Référent métier' }])
    const { rows: events } = await db.query(`select changed_fields->'responsabilites_secondaires' as change
      from public.encheck_employee_change_events where employee_id=$1`, [idC])
    expect(events).toHaveLength(1)
    expect(events[0].change.after.relationship_type).toBe('functional')
    await expect(db.query(`insert into public.employee_reporting_lines
      (enterprise_id, employee_id, manager_employee_id, relationship_type)
      values ($1, $2, $3, 'project')`, [entA, idA, idC])).rejects.toThrow('boucle')
    await expect(db.query(`insert into public.employee_reporting_lines
      (enterprise_id, employee_id, manager_employee_id, relationship_type)
      values ($1, $2, $3, 'project')`, [entA, idC, idD])).rejects.toThrow('même entreprise')
  })

  it('gère des niveaux et unités d’organisation parent-enfant configurés par entreprise', async () => {
    const levelSector = '30000000-0000-4000-8000-000000000001'
    const levelDepartment = '30000000-0000-4000-8000-000000000002'
    const unitSector = '40000000-0000-4000-8000-000000000001'
    const unitDepartment = '40000000-0000-4000-8000-000000000002'
    await db.query(`insert into public.enterprise_org_levels (id, enterprise_id, name, sort_order) values
      ($1, $3, 'Secteur', 1), ($2, $3, 'Département', 2)`, [levelSector, levelDepartment, entA])
    await db.query(`insert into public.enterprise_org_units (id, enterprise_id, level_id, name)
      values ($1, $2, $3, 'Opérations')`, [unitSector, entA, levelSector])
    await db.query(`insert into public.enterprise_org_units (id, enterprise_id, level_id, parent_unit_id, name)
      values ($1, $4, $2, $3, 'Ressources humaines')`, [unitDepartment, levelDepartment, unitSector, entA])
    await expect(db.query(`insert into public.employee_org_unit_assignments
      (enterprise_id, employee_id, unit_id, assignment_role, is_primary)
      values ($1, $2, $3, 'lead', true)`, [entA, idC, unitDepartment])).resolves.toBeDefined()
    const { rows } = await db.query(`select u.name as unit, l.name as level
      from public.employee_org_unit_assignments a
      join public.enterprise_org_units u on u.id=a.unit_id
      join public.enterprise_org_levels l on l.id=u.level_id
      where a.employee_id=$1`, [idC])
    expect(rows).toEqual([{ unit: 'Ressources humaines', level: 'Département' }])
    await expect(db.query(`insert into public.employee_org_unit_assignments
      (enterprise_id, employee_id, unit_id) values ($1, $2, $3)`, [entB, idD, unitDepartment]))
      .rejects.toThrow('même entreprise')
  })

  it('détache les employés si un responsable est définitivement supprimé', async () => {
    await db.query('update public.employees set manager_employee_id=$1 where id=$2', [idB, idC])
    await db.query('delete from public.employees where id=$1', [idB])
    const { rows } = await db.query('select manager_employee_id from public.employees where id=$1', [idC])
    expect(rows[0].manager_employee_id).toBeNull()
  })
})
