import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261212000002_documents_private_access.sql', import.meta.url),
  'utf8',
)
let db
const enterpriseId = '10000000-0000-4000-8000-000000000001'
const otherEnterpriseId = '10000000-0000-4000-8000-000000000002'
const employeeId = '20000000-0000-4000-8000-000000000001'
const otherEmployeeId = '20000000-0000-4000-8000-000000000002'
const adminId = '30000000-0000-4000-8000-000000000001'
const employeeUserId = '30000000-0000-4000-8000-000000000002'
const otherUserId = '30000000-0000-4000-8000-000000000003'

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
    create table storage.buckets(id text primary key, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    grant select, insert, update, delete on storage.buckets to public;
    alter table storage.buckets enable row level security;
    create policy buckets_maj_publique on storage.buckets for update to public using(true) with check(true);
    create policy buckets_supp_publique on storage.buckets for delete to public using(true);
    create table storage.objects(bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to public;
    create policy "documents flreew_0" on storage.objects for select to public using(bucket_id='documents');
    create policy "documents flreew_1" on storage.objects for delete to public using(bucket_id='documents');
    create policy "documents flreew_2" on storage.objects for insert to public with check(bucket_id='documents');
    create function public.encheck_face_storage_read_allowed(text) returns boolean language sql stable as $$ select false $$;
    create policy encheck_face_private_read on storage.objects for select to anon, authenticated using(bucket_id <> 'face-enrollments' or public.encheck_face_storage_read_allowed(name));
    create policy encheck_face_broker_upload on storage.objects for insert to anon, authenticated with check(bucket_id <> 'face-enrollments');
    create policy encheck_face_no_client_delete on storage.objects for delete to anon, authenticated using(bucket_id <> 'face-enrollments');
    create policy encheck_face_no_client_update on storage.objects for update to anon, authenticated using(bucket_id <> 'face-enrollments') with check(bucket_id <> 'face-enrollments');
    insert into storage.buckets values('documents', true, null, null), ('photos', true, null, null);
    insert into storage.objects values('documents', 'absences/old-orphan.pdf');

    create table public.enterprises(id uuid primary key);
    create table public.admins(id uuid primary key, user_id uuid, enterprise_id uuid, role text);
    create table public.employees(
      id uuid primary key, user_id uuid, enterprise_id uuid,
      is_active boolean, employee_portal_enabled boolean
    );
    create table public.tasks(
      id uuid primary key, enterprise_id uuid, task_type text, assigned_employee_id uuid,
      team_id uuid, deleted_at timestamptz, allow_document boolean
    );
    create table public.team_members(
      id uuid primary key, team_id uuid, employee_id uuid, is_active boolean, removed_at timestamptz
    );
    create table public.absences(id uuid, employee_id uuid, enterprise_id uuid, document_url text);
    create table public.leave_requests(
      id uuid, employee_id uuid, enterprise_id uuid, document_url text, status text
    );
    create table public.task_attachments(
      id uuid, task_id uuid, employee_id uuid, file_url text, file_type text,
      deleted_at timestamptz, deleted_by uuid
    );
    insert into public.enterprises values ('${enterpriseId}'), ('${otherEnterpriseId}');
    insert into public.admins values ('${adminId}', '${adminId}', '${enterpriseId}', 'admin');
    insert into public.employees values
      ('${employeeId}', '${employeeUserId}', '${enterpriseId}', true, true),
      ('${otherEmployeeId}', '${otherUserId}', '${enterpriseId}', true, true);
    insert into public.tasks values
      ('40000000-0000-4000-8000-000000000001', '${enterpriseId}', 'individual', '${employeeId}', null, null, true),
      ('40000000-0000-4000-8000-000000000002', '${otherEnterpriseId}', 'individual', '${otherEmployeeId}', null, null, true);
    insert into public.leave_requests values
      ('50000000-0000-4000-8000-000000000001', '${employeeId}', '${enterpriseId}', 'leave_requests/${employeeId}/proof.pdf', 'en_attente');
    insert into public.task_attachments(id,task_id,employee_id,file_url,file_type)
    values ('60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','${employeeId}',
      'https://project.test/storage/v1/object/public/documents/tasks/40000000-0000-4000-8000-000000000001/${employeeId}/proof.pdf','document');

    create function public.current_admin_id() returns uuid language sql stable security definer as $$
      select id from public.admins where user_id=auth.uid() limit 1
    $$;
    create function public.encheck_employe_courant() returns uuid language sql stable security definer as $$
      select id from public.employees where user_id=auth.uid() and is_active is not false and employee_portal_enabled is true limit 1
    $$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable security definer as $$
      select exists(select 1 from public.admins a where a.id=public.current_admin_id() and (a.role='super_admin' or a.enterprise_id=$1))
    $$;
  `)
  await db.exec(migration)
  // Le projet distant conserve les grants ACL initiaux car la table appartient
  // à supabase_storage_admin, pas au rôle d’exécution postgres. Recréer cet état
  // observé afin que les tests vérifient le verrou RLS, pas seulement le REVOKE.
  await db.exec('grant insert, update, delete on storage.buckets to anon, authenticated')
}, 30000)

afterAll(async () => { await db?.close() })

describe('Accès privé aux documents historiques', () => {
  it('désactive le bucket public et retire les anciennes politiques anonymes', async () => {
    expect((await db.query("select public from storage.buckets where id='documents'")).rows[0].public).toBe(false)
    expect((await db.query("select count(*)::int as n from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'documents flreew_%'")).rows[0].n).toBe(0)
    expect((await db.query("select has_table_privilege('anon','storage.buckets','update') as can_update, has_table_privilege('anon','storage.buckets','delete') as can_delete")).rows[0]).toEqual({ can_update: true, can_delete: true })
    expect((await db.query("select count(*)::int as n from pg_policies where schemaname='storage' and tablename='buckets' and cmd in ('INSERT','UPDATE','DELETE')")).rows[0].n).toBe(0)
  })

  it('permet au salarié authentifié uniquement ses propres justificatifs et preuves de tâches', async () => {
    await connectAs(employeeUserId)
    expect((await db.query(`select public.encheck_documents_object_allowed('leave_requests/${employeeId}/proof.pdf','read') as ok`)).rows[0].ok).toBe(true)
    expect((await db.query(`select public.encheck_documents_object_allowed('tasks/40000000-0000-4000-8000-000000000001/${employeeId}/proof.pdf','read') as ok`)).rows[0].ok).toBe(true)
    expect((await db.query(`select public.encheck_documents_object_allowed('tasks/40000000-0000-4000-8000-000000000002/${otherEmployeeId}/proof.pdf','read') as ok`)).rows[0].ok).toBe(false)
    expect((await db.query(`select public.encheck_documents_object_allowed('leave_requests/${employeeId}/new.pdf','insert') as ok`)).rows[0].ok).toBe(true)
    expect((await db.query(`select public.encheck_documents_object_allowed('leave_requests/${otherEmployeeId}/new.pdf','insert') as ok`)).rows[0].ok).toBe(false)
  })

  it('autorise le salarié à supprimer uniquement son justificatif de demande en attente', async () => {
    await connectAs(employeeUserId)
    expect((await db.query(`select public.encheck_documents_object_allowed('leave_requests/${employeeId}/proof.pdf','delete') as ok`)).rows[0].ok).toBe(true)
    await connectAs(employeeUserId, null)
    await db.exec(`update public.leave_requests set status='approuve'`)
    await connectAs(employeeUserId)
    expect((await db.query(`select public.encheck_documents_object_allowed('leave_requests/${employeeId}/proof.pdf','delete') as ok`)).rows[0].ok).toBe(false)
  })

  it('permet à un administrateur de son entreprise de lire la pièce liée, pas celle d’une autre entreprise', async () => {
    await connectAs(adminId)
    expect((await db.query(`select public.encheck_documents_object_allowed('tasks/40000000-0000-4000-8000-000000000001/${employeeId}/proof.pdf','read') as ok`)).rows[0].ok).toBe(true)
    expect((await db.query(`select public.encheck_documents_object_allowed('tasks/40000000-0000-4000-8000-000000000002/${otherEmployeeId}/proof.pdf','read') as ok`)).rows[0].ok).toBe(false)
    expect((await db.query(`select public.encheck_documents_object_allowed('absences/${enterpriseId}/new.pdf','insert') as ok`)).rows[0].ok).toBe(true)
    expect((await db.query(`select public.encheck_documents_object_allowed('absences/${otherEnterpriseId}/new.pdf','insert') as ok`)).rows[0].ok).toBe(false)
  })

  it('refuse tout accès à une session anonyme', async () => {
    await connectAs(null, 'anon')
    expect((await db.query("select count(*)::int as n from storage.objects where bucket_id='documents'")).rows[0].n).toBe(0)
    await expect(db.query("insert into storage.objects values('documents','absences/anon.pdf')")).rejects.toThrow('row-level security')
    expect((await db.query("select has_function_privilege('anon','public.encheck_documents_object_allowed(text,text)','execute') as allowed")).rows[0].allowed).toBe(false)
  })

  it('bloque les mutations de storage.buckets par RLS malgré les grants ACL résiduels', async () => {
    for (const role of ['anon', 'authenticated']) {
      await connectAs(null, role)
      expect((await db.query("update storage.buckets set public=public where id='documents' returning id")).rows).toEqual([])
      expect((await db.query("delete from storage.buckets where id='documents' returning id")).rows).toEqual([])
      await expect(db.query("insert into storage.buckets(id,public) values('documents',false) on conflict (id) do nothing")).rejects.toThrow('row-level security')
    }
  })
})
