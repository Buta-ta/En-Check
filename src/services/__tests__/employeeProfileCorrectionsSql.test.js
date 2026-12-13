import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261215090000_employee_profile_correction_requests.sql', import.meta.url),
  'utf8',
)
const historyMigration = readFileSync(
  new URL('../../../supabase/migrations/20261127000002_employee_profile_history.sql', import.meta.url),
  'utf8',
)
let db
const emp1 = '20000000-0000-4000-8000-000000000001'
const emp2 = '20000000-0000-4000-8000-000000000002'
const user1 = '30000000-0000-4000-8000-000000000001'
const user2 = '30000000-0000-4000-8000-000000000002'
const adminUser = '30000000-0000-4000-8000-000000000003'
const enterprise = '40000000-0000-4000-8000-000000000001'

async function asUser(userId, role = 'authenticated') {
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
    create table public.employees (
      id uuid primary key, user_id uuid, enterprise_id uuid, is_active boolean,
      employee_portal_enabled boolean, first_name text, last_name text, email text,
      phone text, date_of_birth date, place_of_birth text, nationality text,
      gender text, marital_status text, dependents_count integer,
      national_id_number text, cnps_number text, tax_id_number text
    );
    create table public.admins (user_id uuid primary key, enterprise_id uuid not null);
    insert into public.employees values
      ('${emp1}','${user1}','${enterprise}',true,true,'Awa','Test','awa@example.test','+2290001','1990-02-03','Cotonou','Béninoise','F','marie',2,'ID-001','CNPS-01','IFU-01'),
      ('${emp2}','${user2}','${enterprise}',true,true,'Komi','Test','komi@example.test',null,null,null,null,null,null,0,null,null,null);
    insert into public.admins values ('${adminUser}','${enterprise}');
    create function public.encheck_employe_courant() returns uuid
      language sql stable security definer as $$
        select e.id from public.employees e where e.user_id = auth.uid() and e.is_active and e.employee_portal_enabled limit 1
      $$;
    create function public.current_admin_id() returns uuid
      language sql stable security definer as $$
        select a.user_id from public.admins a where a.user_id = auth.uid() limit 1
      $$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean
      language sql stable security definer as $$
        select exists(select 1 from public.admins a where a.user_id = auth.uid() and a.enterprise_id = $1)
      $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$ select true $$;
  `)
  await db.exec(historyMigration)
  await db.exec(migration)
  await db.exec('create table public.employee_hr_documents (id uuid primary key)')
  await db.exec(readFileSync(new URL('../../../supabase/migrations/20261216090000_enterprise_hr_vault.sql', import.meta.url), 'utf8'))
}, 30000)

afterAll(async () => { await db?.close() })

describe('demandes de correction du dossier salarié', () => {
  it('le salarié soumet une proposition limitée, isolée et en lecture seule pour lui', async () => {
    await asUser(user1)
    const { rows: inserted } = await db.query(`select public.encheck_employee_submit_profile_correction('{"email":"awa.new@example.test","phone":"+2291234"}'::jsonb, 'Mon nouveau contact') as id`)
    expect(inserted[0].id).toBeTruthy()
    const { rows } = await db.query('select * from public.encheck_employee_own_profile_correction_requests()')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      requested_changes: { email: 'awa.new@example.test', phone: '+2291234' },
      employee_note: 'Mon nouveau contact', status: 'pending',
    })
    await asUser(adminUser)
    const { rows: adminRows } = await db.query(`select * from public.encheck_admin_employee_profile_correction_requests('${emp1}')`)
    expect(adminRows[0].original_values).toEqual({ email: 'awa@example.test', phone: '+2290001' })

    await asUser(user2)
    const { rows: other } = await db.query('select * from public.encheck_employee_own_profile_correction_requests()')
    expect(other).toHaveLength(0)
  })

  it('refuse les champs sensibles système, les valeurs invalides et les doublons en attente', async () => {
    await asUser(user1)
    await expect(db.query(`select public.encheck_employee_submit_profile_correction('{"enterprise_id":"${enterprise}"}'::jsonb)`)).rejects.toThrow('Un champ demandé n’est pas modifiable')
    await expect(db.query(`select public.encheck_employee_submit_profile_correction('{"email":"pas-une-adresse"}'::jsonb)`)).rejects.toThrow('adresse e-mail semble invalide')
    await expect(db.query(`select public.encheck_employee_submit_profile_correction('{"dependents_count":101}'::jsonb)`)).rejects.toThrow('compris entre 0 et 100')
    await expect(db.query(`select public.encheck_employee_submit_profile_correction('{"first_name":"Awa"}'::jsonb)`)).rejects.toThrow('identiques aux valeurs actuelles')
    await expect(db.query(`select public.encheck_employee_submit_profile_correction('{"phone":"nouveau"}'::jsonb)`)).rejects.toThrow('déjà en attente')
  })

  it('seul un administrateur autorisé voit et décide; approbation applique les champs', async () => {
    await asUser(adminUser)
    const { rows: requests } = await db.query(`select * from public.encheck_admin_employee_profile_correction_requests('${emp1}')`)
    expect(requests).toHaveLength(1)
    expect(requests[0].employee_name).toBe('Awa Test')
    await db.query(`select public.encheck_admin_review_employee_profile_correction('${requests[0].request_id}', 'approved', 'Vérifié')`)
    await asUser(adminUser, null)
    const { rows: employee } = await db.query(`select email,phone from public.employees where id='${emp1}'`)
    expect(employee[0]).toEqual({ email: 'awa.new@example.test', phone: '+2291234' })
    const { rows: status } = await db.query(`select status,review_note from public.employee_profile_correction_requests where id='${requests[0].request_id}'`)
    expect(status[0]).toEqual({ status: 'approved', review_note: 'Vérifié' })
    const { rows: events } = await db.query(`select actor_type,changed_fields->'email' as email_change from public.encheck_employee_change_events where employee_id='${emp1}'`)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      actor_type: 'admin',
      email_change: { before: 'awa@example.test', after: 'awa.new@example.test', sensitive: false },
    })
    await expect(db.query(`select public.encheck_admin_review_employee_profile_correction('${requests[0].request_id}', 'approved')`)).rejects.toThrow('déjà été traitée')
  })

  it('refuse une approbation si la fiche a changé depuis la soumission; un refus ne modifie rien', async () => {
    await asUser(user2)
    const { rows: inserted } = await db.query(`select public.encheck_employee_submit_profile_correction('{"phone":"+2298888"}'::jsonb) as id`)
    const requestId = inserted[0].id
    await asUser(null, null)
    await db.exec(`update public.employees set phone='+2297777' where id='${emp2}'`)
    await asUser(adminUser)
    await expect(db.query(`select public.encheck_admin_review_employee_profile_correction('${requestId}', 'approved')`)).rejects.toThrow('Le dossier a changé')
    await db.query(`select public.encheck_admin_review_employee_profile_correction('${requestId}', 'rejected', 'Merci de fournir un justificatif')`)
    await asUser(adminUser, null)
    const { rows } = await db.query(`select e.phone,r.status from public.employees e join public.employee_profile_correction_requests r on r.employee_id=e.id where r.id='${requestId}'`)
    expect(rows[0]).toEqual({ phone: '+2297777', status: 'rejected' })
  })

  it('n’expose ni table directement ni appel anonyme', async () => {
    const { rows } = await db.query(`
      select has_table_privilege('authenticated','public.employee_profile_correction_requests','select') as table_read,
             has_function_privilege('anon','public.encheck_employee_submit_profile_correction(jsonb,text)','execute') as anon_submit,
             has_function_privilege('authenticated','public.encheck_employee_submit_profile_correction(jsonb,text)','execute') as employee_submit,
             has_function_privilege('authenticated','public.encheck_admin_review_employee_profile_correction(uuid,text,text)','execute') as rpc_only
    `)
    expect(rows[0]).toEqual({ table_read: false, anon_submit: false, employee_submit: true, rpc_only: true })
  })

  it('liste globalement les demandes de plusieurs salariés, sans identifiant salarié', async () => {
    await asUser(user1)
    await db.query(`select public.encheck_employee_submit_profile_correction('{"nationality":"Nouvelle nationalité"}'::jsonb)`)
    await asUser(user2)
    await db.query(`select public.encheck_employee_submit_profile_correction('{"phone":"+2299999"}'::jsonb)`)
    await asUser(adminUser)
    const { rows } = await db.query(`select * from public.encheck_admin_enterprise_profile_corrections('${enterprise}')`)
    expect(rows.filter((r) => r.status === 'pending').map((r) => r.employee_id).sort()).toEqual([emp1, emp2])
    expect(rows.map((r) => r.employee_name)).toContain('Komi Test')
  })

  it('interdit la lecture globale à un salarié et hors entreprise, même avec un UUID connu', async () => {
    await asUser(user1)
    await expect(db.query(`select * from public.encheck_admin_enterprise_profile_corrections('${enterprise}')`)).rejects.toThrow('Accès refusé')
    await asUser(adminUser)
    await expect(db.query(`select * from public.encheck_admin_enterprise_profile_corrections('40000000-0000-4000-8000-000000000099')`)).rejects.toThrow('Accès refusé')
    await expect(db.query('select * from public.encheck_admin_enterprise_profile_corrections(null)')).rejects.toThrow('Accès refusé')
    await asUser(adminUser, null)
    const { rows } = await db.query(`select has_function_privilege('anon', 'public.encheck_admin_enterprise_profile_corrections(uuid)', 'execute') as anon_read`)
    expect(rows[0].anon_read).toBe(false)
  })

  it('n’inclut jamais les demandes d’une autre entreprise', async () => {
    await asUser(adminUser, null)
    const foreignEmployee = '20000000-0000-4000-8000-000000000099'
    const foreignEnterprise = '40000000-0000-4000-8000-000000000099'
    await db.exec(`insert into public.employees (id, enterprise_id, first_name, last_name) values ('${foreignEmployee}','${foreignEnterprise}','Hors','Périmètre');
      insert into public.employee_profile_correction_requests (enterprise_id,employee_id,requested_by,requested_changes,original_values)
      values ('${foreignEnterprise}','${foreignEmployee}','${user1}','{"phone":"000"}'::jsonb,'{}'::jsonb);`)
    await asUser(adminUser)
    const { rows } = await db.query(`select * from public.encheck_admin_enterprise_profile_corrections('${enterprise}')`)
    expect(rows.map((r) => r.employee_id)).not.toContain(foreignEmployee)
  })

  it('enregistre un dossier facultatif borné à 80 caractères', async () => {
    await asUser(adminUser, null)
    await db.query(`insert into public.employee_hr_documents(id,folder_name) values ('80000000-0000-4000-8000-000000000001', 'Contrats')`)
    await expect(db.query(`insert into public.employee_hr_documents(id,folder_name) values ('80000000-0000-4000-8000-000000000002', '   ')`)).rejects.toThrow('check constraint')
    await expect(db.query(`insert into public.employee_hr_documents(id,folder_name) values ('80000000-0000-4000-8000-000000000003', repeat('x', 81))`)).rejects.toThrow('check constraint')
  })

  it('ne laisse pas un rôle personnalisé sans lecture consulter les demandes', async () => {
    await asUser(adminUser, null)
    await db.exec(`create or replace function public.encheck_custom_role_id() returns uuid language sql stable as $$ select '90000000-0000-4000-8000-000000000001'::uuid $$;
      create or replace function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$ select false $$;`)
    await asUser(adminUser)
    await expect(db.query(`select * from public.encheck_admin_enterprise_profile_corrections('${enterprise}')`)).rejects.toThrow('Votre rôle ne permet pas')
  })

})
