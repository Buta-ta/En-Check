-- Préparation locale : pièces d'entreprise dans le bucket privé RH existant.
-- Aucune lecture par le portail salarié, aucune activation de paie.
begin;
create table public.enterprise_convention_documents (
  id uuid primary key,
  enterprise_id uuid not null references public.enterprises(id),
  uploaded_by uuid not null,
  document_type text not null check (document_type in ('convention', 'avenant')),
  title text not null check (length(trim(title)) between 1 and 255),
  effective_from date,
  effective_to date,
  file_name text not null check (length(trim(file_name)) between 1 and 255),
  file_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_from is null or effective_to >= effective_from),
  check (file_path like 'company-conventions/' || enterprise_id::text || '/' || uploaded_by::text || '/' || id::text || '/%')
);
alter table public.enterprise_convention_documents enable row level security;
revoke all on public.enterprise_convention_documents from public, anon, authenticated;
grant select, insert on public.enterprise_convention_documents to authenticated;
create policy company_convention_mfa on public.enterprise_convention_documents as restrictive for all to authenticated
 using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy company_convention_read on public.enterprise_convention_documents for select to authenticated using (
  public.current_admin_id() is not null and public.admin_has_access_to_enterprise(enterprise_id)
  and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','read',enterprise_id))
);

-- Les chemins ne servent pas de preuve d'accès : le serveur recontrôle identité,
-- entreprise et droits. Les objets sans fiche ne sont jamais lisibles ; seul
-- leur déposant autorisé peut les nettoyer après un échec de création de fiche.
create function public.encheck_company_convention_object_allowed(p_name text, p_action text)
returns boolean language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  parts text[] := string_to_array(coalesce(p_name,''), '/');
  eid uuid; aid uuid;
begin
  if cardinality(parts) <> 5 or parts[1] <> 'company-conventions' or parts[5] = ''
     or parts[5] in ('.','..') or p_action not in ('read','insert','cleanup','attach') then return false; end if;
  begin eid := parts[2]::uuid; aid := parts[3]::uuid; perform parts[4]::uuid;
  exception when invalid_text_representation then return false; end;
  if not coalesce(public.encheck_mfa_access_allowed(), false) or public.current_admin_id() is null or not public.admin_has_access_to_enterprise(eid) then return false; end if;
  if p_action = 'read' then
    return (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','read',eid))
      and exists(select 1 from public.enterprise_convention_documents d where d.file_path = p_name and d.enterprise_id = eid);
  end if;
  if aid <> public.current_admin_id() or not (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','update',eid)) then return false; end if;
  if p_action = 'attach' then
    return exists(select 1 from storage.objects o where o.bucket_id = 'employee-hr-documents' and o.name = p_name)
      and not exists(select 1 from public.enterprise_convention_documents d where d.file_path = p_name);
  end if;
  return not exists(select 1 from public.enterprise_convention_documents d where d.file_path = p_name);
end;
$$;
revoke all on function public.encheck_company_convention_object_allowed(text,text) from public, anon;
grant execute on function public.encheck_company_convention_object_allowed(text,text) to authenticated;
create policy company_convention_insert on public.enterprise_convention_documents for insert to authenticated with check (
  uploaded_by = public.current_admin_id()
  and public.encheck_company_convention_object_allowed(file_path,'attach')
);
create policy company_convention_storage_read on storage.objects for select to authenticated using (
 bucket_id = 'employee-hr-documents' and public.encheck_company_convention_object_allowed(name,'read'));
create policy company_convention_storage_insert on storage.objects for insert to authenticated with check (
 bucket_id = 'employee-hr-documents' and public.encheck_company_convention_object_allowed(name,'insert'));
create policy company_convention_storage_cleanup on storage.objects for delete to authenticated using (
 bucket_id = 'employee-hr-documents' and public.encheck_company_convention_object_allowed(name,'cleanup'));
-- Les politiques Storage permissives préexistantes s'additionnent en OR :
-- empêcher qu'une fiche salarié forgée confère accès à ce nouveau préfixe.
create policy company_convention_storage_read_guard on storage.objects as restrictive for select to authenticated using (
 bucket_id <> 'employee-hr-documents' or name not like 'company-conventions/%'
 or public.encheck_company_convention_object_allowed(name,'read'));
create policy company_convention_storage_insert_guard on storage.objects as restrictive for insert to authenticated with check (
 bucket_id <> 'employee-hr-documents' or name not like 'company-conventions/%'
 or public.encheck_company_convention_object_allowed(name,'insert'));
create policy company_convention_storage_delete_guard on storage.objects as restrictive for delete to authenticated using (
 bucket_id <> 'employee-hr-documents' or name not like 'company-conventions/%'
 or public.encheck_company_convention_object_allowed(name,'cleanup'));
commit;
