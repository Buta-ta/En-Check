import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../../../supabase/migrations/20261225094617_employee_retirement_tracking.sql', import.meta.url), 'utf8')
const documentMigration = readFileSync(new URL('../../../supabase/migrations/20261225094626_employee_retirement_document_link.sql', import.meta.url), 'utf8')
const evidenceMigration = readFileSync(new URL('../../../supabase/migrations/20261225110000_retirement_evidence_and_audit.sql', import.meta.url), 'utf8')
let db
const enterprise = '10000000-0000-4000-8000-000000000001'
const employee = '20000000-0000-4000-8000-000000000001'
const admin = '30000000-0000-4000-8000-000000000001'
const user = '40000000-0000-4000-8000-000000000001'

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table public.enterprises(id uuid primary key, country_code text);
    create table public.admins(id uuid primary key, is_active boolean, role text);
    grant select on public.admins to authenticated;
    create table public.employees(id uuid primary key, enterprise_id uuid references enterprises(id), date_of_birth date, user_id uuid, is_active boolean, employee_portal_enabled boolean);
    create table public.employee_hr_documents(id uuid primary key, enterprise_id uuid, employee_id uuid, file_name text);
    create function public.current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('app.admin_id', true), '')::uuid $$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$ select true $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$ select true $$;
    create function public.get_current_employee() returns table(employee_id uuid, enterprise_id uuid) language sql stable as $$
      select e.id, e.enterprise_id from public.employees e
      where e.user_id = nullif(current_setting('request.jwt.claim.sub', true), '')::uuid and e.is_active and e.employee_portal_enabled
    $$;
    insert into enterprises values ('${enterprise}', 'BJ');
    insert into employees values ('${employee}', '${enterprise}', '1967-03-20', '${user}', true, true);
    insert into admins values ('${admin}', true, 'admin');
  `)
  await db.exec(migration)
  await db.exec(documentMigration)
  await db.exec(evidenceMigration)
})

afterAll(async () => { await db?.close() })

const asAdmin = async () => {
  await db.exec(`reset role; set request.jwt.claim.sub='${user}'; set app.admin_id='${admin}'; set role authenticated`)
}
const asEmployee = async () => {
  await db.exec(`reset role; set app.admin_id=''; set request.jwt.claim.sub='${user}'; set role authenticated`)
}
const setRetirementTargetMonthsAhead = async (monthsAhead = 6) => {
  const { rows } = await db.query('select current_date as today')
  const today = new Date(rows[0].today)
  const target = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + monthsAhead, 15, 12))
  const birth = new Date(Date.UTC(target.getUTCFullYear() - 60, target.getUTCMonth(), 15, 12)).toISOString().slice(0, 10)
  const milestone = target.toISOString().slice(0, 10)
  const plannedReminder = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() - 3, 15, 12)).toISOString().slice(0, 10)
  const todayIso = today.toISOString().slice(0, 10)
  const reminder = plannedReminder < todayIso ? todayIso : plannedReminder
  await db.exec('reset role')
  await db.query('update employees set date_of_birth=$1 where id=$2', [birth, employee])
  await db.query('update employee_retirement_tracking set birth_date_verified_at=now(), verified_birth_date=$1 where employee_id=$2', [birth, employee])
  return { milestone, reminder }
}

describe('suivi retraite CNSS · migration et cloisonnement', () => {
  it('crée les réglages généraux et le suivi individuel liés à l’entreprise', async () => {
    await asAdmin()
    await db.query(`insert into enterprise_retirement_settings(enterprise_id, enabled, lead_months, notify_employee) values ($1,true,array[12,6,3],true)`, [enterprise])
    await db.query(`insert into employee_retirement_tracking(employee_id, enterprise_id, insurance_months_reported, insurance_months_source, statement_date) values ($1,$2,180,'cnss_statement','2026-01-15')`, [employee, enterprise])
    const { rows } = await db.query('select insurance_months_reported, insurance_months_source from employee_retirement_tracking where employee_id=$1', [employee])
    expect(rows[0]).toEqual({ insurance_months_reported: 180, insurance_months_source: 'cnss_statement' })
  })

  it('ne donne à l’employé qu’un rappel réduit, jamais son relevé ou ses mois déclarés', async () => {
    await asAdmin()
    const target = await setRetirementTargetMonthsAhead()
    await db.query(`insert into enterprise_retirement_settings(enterprise_id, enabled, lead_months, notify_employee) values ($1,true,array[12,6,3],true) on conflict (enterprise_id) do update set notify_employee=true`, [enterprise])
    await db.query(`insert into employee_retirement_tracking(employee_id, enterprise_id, insurance_months_reported, insurance_months_source) values ($1,$2,180,'cnss_statement') on conflict (employee_id) do update set insurance_months_reported=180`, [employee, enterprise])
    await asEmployee()
    const { rows } = await db.query('select * from public.encheck_employee_retirement_reminder()')
    expect(rows).toHaveLength(1)
    expect(new Date(rows[0].milestone_date).toISOString().slice(0, 10)).toBe(target.milestone)
    expect(rows[0]).not.toHaveProperty('insurance_months_reported')
    const direct = await db.query('select * from employee_retirement_tracking')
    expect(direct.rows).toHaveLength(0)
  })

  it('respecte le rappel individuel désactivé et attend l’approche de l’échéance spécifique', async () => {
    await asAdmin()
    await setRetirementTargetMonthsAhead()
    await db.query(`update enterprise_retirement_settings set enabled=true, notify_employee=true where enterprise_id=$1`, [enterprise])
    await db.query(`update employee_retirement_tracking set reminder_enabled=false where employee_id=$1`, [employee])
    await asEmployee()
    expect((await db.query('select * from public.encheck_employee_retirement_reminder()')).rows).toHaveLength(0)
    await asAdmin()
    await db.query(`update employee_retirement_tracking set reminder_enabled=true, reminder_lead_months=array[3] where employee_id=$1`, [employee])
    await asEmployee()
    expect((await db.query('select * from public.encheck_employee_retirement_reminder()')).rows).toHaveLength(0)
    const near = await setRetirementTargetMonthsAhead(2)
    await asEmployee()
    const { rows } = await db.query('select * from public.encheck_employee_retirement_reminder()')
    expect(rows).toHaveLength(1)
    expect(new Date(rows[0].milestone_date).toISOString().slice(0, 10)).toBe(near.milestone)
    expect(new Date(rows[0].next_reminder_date).toISOString().slice(0, 10)).toBe(near.reminder)
  })

  it('refuse de lier un relevé du coffre RH d’un autre salarié', async () => {
    await db.exec('reset role')
    const valid = '50000000-0000-4000-8000-000000000001'
    const invalid = '50000000-0000-4000-8000-000000000002'
    const otherEmployee = '20000000-0000-4000-8000-000000000002'
    await db.query('insert into employee_hr_documents values ($1,$2,$3,$4),($5,$2,$6,$7)', [valid, enterprise, employee, 'Relevé CNSS.pdf', invalid, otherEmployee, 'Autre dossier.pdf'])
    await db.query('update employee_retirement_tracking set statement_document_id=$1 where employee_id=$2', [valid, employee])
    await expect(db.query('update employee_retirement_tracking set statement_document_id=$1 where employee_id=$2', [invalid, employee])).rejects.toThrow('Le document doit appartenir au coffre RH')
    await db.query('delete from employee_hr_documents where id=$1', [valid])
    const { rows } = await db.query('select statement_document_id from employee_retirement_tracking where employee_id=$1', [employee])
    expect(rows[0].statement_document_id).toBeNull()
  })

  it('horodate la vérification humaine, capture son auteur et conserve les corrections', async () => {
    await asAdmin()
    await db.query(`update employee_retirement_tracking set statement_verified_at=now(), statement_verified_months=180, statement_verified_source='cnss_statement', statement_verified_date='2026-01-15' where employee_id=$1`, [employee])
    const { rows: tracked } = await db.query('select statement_verified_by from employee_retirement_tracking where employee_id=$1', [employee])
    expect(tracked[0].statement_verified_by).toBe(admin)
    const { rows: audit } = await db.query('select operation,changed_by,before_state,after_state from employee_retirement_tracking_audit where employee_id=$1 order by id desc limit 1', [employee])
    expect(audit[0].operation).toBe('UPDATE')
    expect(audit[0].changed_by).toBe(admin)
    expect(audit[0].before_state).not.toBeNull()
    expect(audit[0].after_state.statement_verified_months).toBe(180)
  })

  it('refuse une durée d’assurance hors de la plage de saisie', async () => {
    await asAdmin()
    await expect(db.query(`insert into employee_retirement_tracking(employee_id, enterprise_id, insurance_months_reported) values ($1,$2,1201)`, [employee, enterprise])).rejects.toThrow()
  })
})
