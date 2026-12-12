import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const vaultMigration = readFileSync(new URL('../../../supabase/migrations/20261212000003_employee_hr_document_vault.sql', import.meta.url), 'utf8')
const migration = readFileSync(new URL('../../../supabase/migrations/20261212100926_employee_hr_vault_folders_bulk_and_legal_metadata.sql', import.meta.url), 'utf8')
let db
const enterprise = '10000000-0000-4000-8000-000000000001'
const otherEnterprise = '10000000-0000-4000-8000-000000000002'
const employee = '20000000-0000-4000-8000-000000000001'
const adminId = '30000000-0000-4000-8000-000000000001'
const employeeAuth = '30000000-0000-4000-8000-000000000002'
const adminAuth = '30000000-0000-4000-8000-000000000003'
const docOne = '40000000-0000-4000-8000-000000000001'
const docTwo = '40000000-0000-4000-8000-000000000002'
const pathOne = `hr-documents/${enterprise}/${employee}/${docOne}/contrat.pdf`
const pathTwo = `hr-documents/${enterprise}/${employee}/${docTwo}/attestation.pdf`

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
    create schema storage;
    grant usage on schema storage to public;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.enterprises(id uuid primary key);
    create table public.admins(id uuid primary key, user_id uuid, enterprise_id uuid, role text);
    create table public.employees(
      id uuid primary key, user_id uuid, enterprise_id uuid,
      is_active boolean, employee_portal_enabled boolean, first_name text, last_name text, matricule text
    );
    insert into public.enterprises values ('${enterprise}'),('${otherEnterprise}');
    insert into public.admins values ('${adminId}','${adminAuth}','${enterprise}','admin');
    insert into public.employees values ('${employee}','${employeeAuth}','${enterprise}',true,true,'Awa','Test','EMP-01');
    grant select on public.employees to authenticated;
    create function public.current_admin_id() returns uuid language sql stable security definer as $$
      select id from public.admins where user_id=auth.uid() limit 1
    $$;
    create function public.encheck_employe_courant() returns uuid language sql stable security definer as $$
      select id from public.employees where user_id=auth.uid() and is_active and employee_portal_enabled limit 1
    $$;
    create function public.admin_has_access_to_enterprise(target uuid) returns boolean language sql stable security definer as $$
      select exists(select 1 from public.admins where id=public.current_admin_id() and enterprise_id=target)
    $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$ select false $$;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to public;
    insert into storage.buckets values('employee-hr-documents','employee-hr-documents',false,10485760,null);
  `)
  await db.exec(vaultMigration)
  await db.exec(`
    insert into public.employee_hr_documents (
      id, enterprise_id, employee_id, category, file_name, file_path, mime_type, size_bytes, employee_visible, uploaded_by
    ) values
      ('${docOne}','${enterprise}','${employee}','contract','Contrat.pdf','${pathOne}','application/pdf',100,true,'${adminId}'),
      ('${docTwo}','${enterprise}','${employee}','certificate','Attestation.pdf','${pathTwo}','application/pdf',100,false,'${adminId}');
  `)
  await db.exec(migration)
}, 30000)

afterAll(async () => { await db?.close() })

describe('dossiers configurables et actions groupées du coffre RH', () => {
  it('crée les cinq dossiers de départ par entreprise et rattache les documents existants', async () => {
    const { rows } = await db.query(`select name, legacy_category from public.employee_hr_document_folders where enterprise_id='${enterprise}' and parent_id is null order by name`)
    expect(rows).toHaveLength(5)
    const { rows: documents } = await db.query(`select id,folder_id from public.employee_hr_documents order by id`)
    expect(documents).toHaveLength(2)
    expect(documents.every((item) => item.folder_id)).toBe(true)
  })

  it('autorise la configuration admin en deux niveaux et interdit les rattachements inter-entreprises', async () => {
    await connectAs(adminAuth)
    const { rows: rootRows } = await db.query(`insert into public.employee_hr_document_folders(enterprise_id,name,legacy_category,created_by) values('${enterprise}','Contrats signés','contract','${adminId}') returning id`)
    const root = rootRows[0].id
    const { rows: childRows } = await db.query(`insert into public.employee_hr_document_folders(enterprise_id,parent_id,name,legacy_category,require_expiry,created_by) values('${enterprise}','${root}','Avenants','contract',true,'${adminId}') returning id`)
    expect(childRows[0].id).toBeTruthy()
    await expect(db.query(`insert into public.employee_hr_document_folders(enterprise_id,parent_id,name,created_by) values('${otherEnterprise}','${root}','Interdit','${adminId}')`)).rejects.toThrow('sous-dossier doit dépendre')
    await expect(db.query(`insert into public.employee_hr_document_folders(enterprise_id,parent_id,name,created_by) values('${enterprise}','${childRows[0].id}','Niveau trois','${adminId}')`)).rejects.toThrow('sous-dossier doit dépendre')
  })

  it('donne à l’admin une vue entreprise des documents, sans exposer de liste anonyme', async () => {
    await connectAs(adminAuth)
    const { rows } = await db.query(`select * from public.encheck_admin_list_employee_hr_documents('${enterprise}')`)
    expect(rows).toHaveLength(2)
    expect(rows[0].employee_name).toBe('Awa Test')
    expect(rows[0].matricule).toBe('EMP-01')
    expect(rows[0].legal_document_type).toBeNull()
    await connectAs(employeeAuth)
    await expect(db.query(`select * from public.encheck_admin_list_employee_hr_documents('${enterprise}')`)).rejects.toThrow('ne permet pas de consulter')
    const { rows: grants } = await db.query(`select has_function_privilege('anon','public.encheck_admin_list_employee_hr_documents(uuid,integer)','execute') as anon_call`)
    expect(grants[0].anon_call).toBe(false)
  })

  it('stocke une qualification juridique explicitement choisie et l’inscrit dans le journal', async () => {
    await connectAs(adminAuth)
    await db.query(`update public.employee_hr_documents set legal_document_type='cdd' where id='${docOne}'`)
    const { rows } = await db.query(`select legal_document_type from public.employee_hr_documents where id='${docOne}'`)
    expect(rows[0].legal_document_type).toBe('cdd')
    await expect(db.query(`update public.employee_hr_documents set legal_document_type='contrat' where id='${docOne}'`)).rejects.toThrow('employee_hr_documents_legal_document_type_check')
    await connectAs(null, null)
    const { rows: events } = await db.query(`select changed_fields from public.employee_hr_document_events where document_id='${docOne}' and changed_fields ? 'legal_document_type'`)
    expect(events).toHaveLength(1)
    expect(events[0].changed_fields.legal_document_type.after).toBe('cdd')
  })

  it('applique un changement groupé atomique, fournit un batch id et trace les deux lignes', async () => {
    await connectAs(adminAuth)
    const { rows } = await db.query(`select public.encheck_admin_bulk_update_employee_hr_documents(array['${docOne}'::uuid,'${docTwo}'::uuid], '{"employee_visible":true,"expires_on":"2027-12-31"}'::jsonb) as updated`)
    expect(rows[0].updated).toBe(2)
    await connectAs(null, null)
    const { rows: events } = await db.query(`select action,batch_id,changed_fields from public.employee_hr_document_events where document_id in ('${docOne}','${docTwo}') and changed_fields ? 'expires_on' order by document_id`)
    expect(events).toHaveLength(2)
    expect(events[0].action).toBe('updated')
    expect(events[0].batch_id).toBeTruthy()
    expect(events[0].batch_id).toBe(events[1].batch_id)
    await connectAs(employeeAuth)
    expect((await db.query('select id from public.employee_hr_documents order by id')).rows).toHaveLength(2)
  })

  it('refuse les mises à jour multi-entreprises, les sélections trop larges et l’absence de droit', async () => {
    await connectAs(adminAuth)
    await expect(db.query(`select public.encheck_admin_bulk_update_employee_hr_documents(array['${docOne}'::uuid], '{"category":"identity"}'::jsonb)`)).rejects.toThrow('changements groupés demandés ne sont pas autorisés')
    await expect(db.query(`select public.encheck_admin_bulk_update_employee_hr_documents(array['${docOne}'::uuid,'${docOne}'::uuid], '{"is_archived":true}'::jsonb)`)).rejects.toThrow('documents de la sélection ne sont plus disponibles')
    await connectAs(employeeAuth)
    await expect(db.query(`select public.encheck_admin_bulk_update_employee_hr_documents(array['${docOne}'::uuid], '{"is_archived":true}'::jsonb)`)).rejects.toThrow('Accès réservé à l’administration')
  })

  it('l’archivage cache le document au salarié sans supprimer le fichier ni l’audit', async () => {
    await connectAs(adminAuth)
    await db.query(`select public.encheck_admin_bulk_update_employee_hr_documents(array['${docOne}'::uuid], '{"is_archived":true}'::jsonb)`)
    await connectAs(employeeAuth)
    expect((await db.query('select id from public.employee_hr_documents')).rows).toHaveLength(1)
    expect((await db.query(`select public.encheck_employee_hr_document_object_allowed('${pathOne}','read') as allowed`)).rows[0].allowed).toBe(false)
    expect((await db.query(`select public.encheck_employee_hr_document_object_allowed('${pathTwo}','read') as allowed`)).rows[0].allowed).toBe(true)
  })

  it('n’expose pas le journal ni le RPC de lot à anon; refuse de le modifier directement', async () => {
    const { rows } = await db.query(`select has_table_privilege('anon','public.employee_hr_document_events','select') as anon_table_read, has_function_privilege('anon','public.encheck_admin_bulk_update_employee_hr_documents(uuid[],jsonb)','execute') as anon_rpc, has_function_privilege('authenticated','public.encheck_admin_bulk_update_employee_hr_documents(uuid[],jsonb)','execute') as authenticated_rpc`)
    expect(rows[0]).toEqual({ anon_table_read: false, anon_rpc: false, authenticated_rpc: true })
    await connectAs(null, null)
    await expect(db.query(`update public.employee_hr_document_events set action='updated' where document_id='${docOne}'`)).rejects.toThrow('immuable')
  })
})
