import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261212000003_employee_hr_document_vault.sql', import.meta.url),
  'utf8',
)
let db
const enterpriseId = '10000000-0000-4000-8000-000000000001'
const employeeId = '20000000-0000-4000-8000-000000000001'
const adminId = '30000000-0000-4000-8000-000000000001'
const employeeUserId = '30000000-0000-4000-8000-000000000002'
const adminUserId = '30000000-0000-4000-8000-000000000003'
const docId = '40000000-0000-4000-8000-000000000001'
const filePath = `hr-documents/${enterpriseId}/${employeeId}/${docId}/contrat.pdf`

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
      is_active boolean, employee_portal_enabled boolean
    );
    insert into public.enterprises values('${enterpriseId}');
    insert into public.admins values('${adminId}','${adminUserId}','${enterpriseId}','admin');
    insert into public.employees values('${employeeId}','${employeeUserId}','${enterpriseId}',true,true);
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
    insert into storage.buckets values('employee-hr-documents','employee-hr-documents',true,null,null);
  `)
  await db.exec(migration)
  await db.exec(`
    insert into public.employee_hr_documents (
      id, enterprise_id, employee_id, category, file_name, file_path, mime_type,
      size_bytes, expires_on, employee_visible, uploaded_by
    ) values (
      '${docId}', '${enterpriseId}', '${employeeId}', 'contract', 'Contrat.pdf', '${filePath}',
      'application/pdf', 1234, '2027-12-31', true, '${adminId}'
    );
  `)
}, 30000)

afterAll(async () => { await db?.close() })

describe('Coffre privé des documents RH', () => {
  it('crée un bucket privé à taille et types autorisés', async () => {
    const bucket = (await db.query("select public,file_size_limit,allowed_mime_types from storage.buckets where id='employee-hr-documents'")).rows[0]
    expect(bucket.public).toBe(false)
    expect(bucket.file_size_limit).toBe(10485760)
    expect(bucket.allowed_mime_types).toContain('application/pdf')
  })

  it('laisse lire et signer au salarié uniquement un document partagé avec lui', async () => {
    await connectAs(employeeUserId)
    expect((await db.query('select file_name from public.employee_hr_documents')).rows).toEqual([{ file_name: 'Contrat.pdf' }])
    expect((await db.query(`select public.encheck_employee_hr_document_object_allowed('${filePath}','read') as ok`)).rows[0].ok).toBe(true)
    expect((await db.query(`select public.encheck_employee_hr_document_object_allowed('${filePath}','delete') as ok`)).rows[0].ok).toBe(false)
  })

  it('permet à l’admin autorisé de déposer/lire/supprimer; interdit aux anonymes', async () => {
    await connectAs(adminUserId)
    expect((await db.query(`select public.encheck_employee_hr_document_object_allowed('${filePath}','insert') as ok`)).rows[0].ok).toBe(true)
    expect((await db.query(`select public.encheck_employee_hr_document_object_allowed('${filePath}','read') as ok`)).rows[0].ok).toBe(true)
    expect((await db.query(`select public.encheck_employee_hr_document_object_allowed('${filePath}','delete') as ok`)).rows[0].ok).toBe(true)
    await connectAs(null, 'anon')
    expect((await db.query("select has_function_privilege('anon','public.encheck_employee_hr_document_object_allowed(text,text)','execute') as allowed")).rows[0].allowed).toBe(false)
  })

  it('cache un document non partagé au salarié et bloque les écritures directes', async () => {
    await connectAs(employeeUserId, null)
    await db.exec(`update public.employee_hr_documents set employee_visible=false where id='${docId}'`)
    await connectAs(employeeUserId)
    expect((await db.query('select * from public.employee_hr_documents')).rows).toHaveLength(0)
    expect((await db.query(`select public.encheck_employee_hr_document_object_allowed('${filePath}','read') as ok`)).rows[0].ok).toBe(false)
    await expect(db.query(`insert into public.employee_hr_documents(id,enterprise_id,employee_id,category,file_name,file_path,uploaded_by) values('50000000-0000-4000-8000-000000000001','${enterpriseId}','${employeeId}','other','x.pdf','x','${adminId}')`)).rejects.toThrow('row-level security')
  })
})
