-- Ferme le bucket historique `documents` et remplace les droits publics
-- globaux par des droits contextualisés (entreprise, salarié, tâche, demande).
-- Les URL historiques restent stockées comme références; l'application doit
-- désormais les convertir en URL signées à courte durée.
begin;

alter table public.task_attachments
  add column if not exists storage_bucket text,
  add column if not exists file_path text;

update public.task_attachments
   set storage_bucket = case
         when file_url like '%/storage/v1/object/%/documents/%' then 'documents'
         when file_type in ('image', 'camera_photo') then 'photos'
         else storage_bucket
       end,
       file_path = case
         when file_url like '%/storage/v1/object/%/documents/%' then
           regexp_replace(split_part(file_url, '?', 1), '^.*?/storage/v1/object/(public|authenticated|sign)/documents/', '')
         else file_path
       end
 where storage_bucket is null or file_path is null;

-- Le projet possède aussi des politiques publiques UPDATE/DELETE sur la table
-- des buckets. Elles permettraient de rouvrir le bucket après le verrouillage;
-- aucun client web n'a besoin de modifier la configuration des buckets.
drop policy if exists buckets_maj_publique on storage.buckets;
drop policy if exists buckets_supp_publique on storage.buckets;
revoke insert, update, delete on storage.buckets from public, anon, authenticated;

update storage.buckets
   set public = false,
       file_size_limit = coalesce(file_size_limit, 10485760),
       allowed_mime_types = coalesce(allowed_mime_types, array[
         'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
         'text/plain', 'application/msword',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
       ]::text[])
 where id = 'documents';

-- Politiques de test/publication créées hors migrations : leur suppression est
-- idempotente. Aucun autre bucket n'est modifié par ces DROP POLICY.
drop policy if exists "documents flreew_0" on storage.objects;
drop policy if exists "documents flreew_1" on storage.objects;
drop policy if exists "documents flreew_2" on storage.objects;
drop policy if exists "documents_private_select" on storage.objects;
drop policy if exists "documents_private_insert" on storage.objects;
drop policy if exists "documents_private_delete" on storage.objects;

-- Les règles ajoutées par la fermeture du bucket facial avaient un effet de
-- bord : elles autorisaient tous les buckets SAUF celui du visage. On garde
-- leur comportement pour les buckets publics existants, mais on exclut les
-- deux espaces privés documentaires.
drop policy if exists encheck_face_private_read on storage.objects;
create policy encheck_face_private_read on storage.objects
  for select to anon, authenticated
  using (
    (bucket_id = 'face-enrollments' and public.encheck_face_storage_read_allowed(name))
    or bucket_id not in ('face-enrollments', 'documents', 'employee-hr-documents')
  );

drop policy if exists encheck_face_broker_upload on storage.objects;
create policy encheck_face_broker_upload on storage.objects
  for insert to anon, authenticated
  with check (bucket_id not in ('face-enrollments', 'documents', 'employee-hr-documents'));

drop policy if exists encheck_face_no_client_delete on storage.objects;
create policy encheck_face_no_client_delete on storage.objects
  for delete to anon, authenticated
  using (bucket_id not in ('face-enrollments', 'documents', 'employee-hr-documents'));

drop policy if exists encheck_face_no_client_update on storage.objects;
create policy encheck_face_no_client_update on storage.objects
  for update to anon, authenticated
  using (bucket_id not in ('face-enrollments', 'documents', 'employee-hr-documents'))
  with check (bucket_id not in ('face-enrollments', 'documents', 'employee-hr-documents'));

create or replace function public.encheck_document_reference_matches(p_reference text, p_name text)
returns boolean
language sql
immutable
security definer
set search_path = pg_catalog
as $$
  select p_reference is not null
     and p_name is not null
     and right(split_part(p_reference, '?', 1), length(p_name)) = p_name
$$;

revoke all on function public.encheck_document_reference_matches(text, text) from public, anon, authenticated;

create or replace function public.encheck_documents_object_allowed(p_name text, p_action text)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_employee_id uuid := public.encheck_employe_courant();
  v_admin_id uuid := public.current_admin_id();
  v_top text := split_part(coalesce(p_name, ''), '/', 1);
  v_second text := split_part(coalesce(p_name, ''), '/', 2);
  v_third text := split_part(coalesce(p_name, ''), '/', 3);
  v_is_admin boolean := false;
  v_is_employee boolean := false;
begin
  if p_name is null or p_name = '' or p_action not in ('read', 'insert', 'delete') then
    return false;
  end if;

  v_is_admin := v_admin_id is not null;
  v_is_employee := v_employee_id is not null;

  if p_action = 'insert' then
    if v_is_admin then
      if v_top = 'absences' then
        return exists (
          select 1 from public.enterprises ent
           where ent.id::text = v_second
             and public.admin_has_access_to_enterprise(ent.id)
        );
      elsif v_top = 'tasks' then
        return exists (
          select 1 from public.tasks t
           where t.id::text = v_second
             and public.admin_has_access_to_enterprise(t.enterprise_id)
             and t.deleted_at is null
        );
      end if;
    end if;

    if v_is_employee and v_top = 'leave_requests' and v_second = v_employee_id::text then
      return exists (
        select 1 from public.employees e
         where e.id = v_employee_id
           and e.is_active is not false
           and e.employee_portal_enabled is true
      );
    end if;

    if v_is_employee and v_top = 'tasks' and v_third = v_employee_id::text then
      return exists (
        select 1
          from public.tasks t
          join public.employees e on e.id = v_employee_id and e.enterprise_id = t.enterprise_id
         where t.id::text = v_second
           and t.deleted_at is null
           and t.allow_document is true
           and (
             (t.task_type = 'individual' and t.assigned_employee_id = v_employee_id)
             or (t.task_type = 'team' and exists (
               select 1 from public.team_members tm
                where tm.team_id = t.team_id and tm.employee_id = v_employee_id
                  and tm.is_active is true and tm.removed_at is null
             ))
           )
      );
    end if;
    return false;
  end if;

  if v_is_admin then
    if exists (
      select 1 from public.absences a
       where public.encheck_document_reference_matches(a.document_url, p_name)
         and public.admin_has_access_to_enterprise(a.enterprise_id)
    ) or exists (
      select 1 from public.leave_requests r
       where public.encheck_document_reference_matches(r.document_url, p_name)
         and public.admin_has_access_to_enterprise(r.enterprise_id)
    ) or exists (
      select 1
        from public.task_attachments ta
        join public.tasks t on t.id = ta.task_id
       where t.deleted_at is null
         and (ta.file_path = p_name or public.encheck_document_reference_matches(ta.file_url, p_name))
         and public.admin_has_access_to_enterprise(t.enterprise_id)
    ) then
      return true;
    end if;
  end if;

  if v_is_employee then
    if exists (
      select 1 from public.absences a
       where a.employee_id = v_employee_id
         and public.encheck_document_reference_matches(a.document_url, p_name)
    ) or exists (
      select 1 from public.leave_requests r
       where r.employee_id = v_employee_id
         and public.encheck_document_reference_matches(r.document_url, p_name)
    ) or exists (
      select 1
        from public.task_attachments ta
        join public.tasks t on t.id = ta.task_id
       where ta.employee_id = v_employee_id
         and ta.deleted_at is null
         and t.deleted_at is null
         and (ta.file_path = p_name or public.encheck_document_reference_matches(ta.file_url, p_name))
         and (
           (t.task_type = 'individual' and t.assigned_employee_id = v_employee_id)
           or (t.task_type = 'team' and exists (
             select 1 from public.team_members tm
              where tm.team_id = t.team_id and tm.employee_id = v_employee_id
                and tm.is_active is true and tm.removed_at is null
           ))
         )
    ) then
      if p_action <> 'delete' then return true; end if;
    end if;

    if p_action = 'delete' and exists (
      select 1 from public.leave_requests r
       where r.employee_id = v_employee_id
         and r.status = 'en_attente'
         and public.encheck_document_reference_matches(r.document_url, p_name)
    ) then
      return true;
    end if;
  end if;

  return false;
end;
$$;

revoke all on function public.encheck_documents_object_allowed(text, text) from public, anon, authenticated;

grant usage on schema public to authenticated;
grant execute on function public.encheck_documents_object_allowed(text, text) to authenticated;
grant execute on function public.encheck_document_reference_matches(text, text) to authenticated;

create policy documents_private_select on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and public.encheck_documents_object_allowed(name, 'read'));

create policy documents_private_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and public.encheck_documents_object_allowed(name, 'insert'));

create policy documents_private_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and public.encheck_documents_object_allowed(name, 'delete'));

comment on function public.encheck_documents_object_allowed(text, text) is
  'Contrôle les accès au bucket documents par entreprise, employé, demande de congé ou tâche; aucun accès anonyme.';

commit;
