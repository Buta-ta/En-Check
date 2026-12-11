-- Coffre RH central privé, distinct du bucket historique désormais fermé.
begin;

create table if not exists public.employee_hr_documents (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  category text not null check (category in ('identity', 'contract', 'certificate', 'medical', 'other')),
  file_name text not null,
  file_path text not null unique,
  mime_type text,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  expires_on date,
  employee_visible boolean not null default false,
  uploaded_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(trim(file_name)) between 1 and 255)
);

create index if not exists employee_hr_documents_employee_idx
  on public.employee_hr_documents (enterprise_id, employee_id, created_at desc);
create index if not exists employee_hr_documents_expiry_idx
  on public.employee_hr_documents (enterprise_id, expires_on)
  where expires_on is not null;

alter table public.employee_hr_documents enable row level security;
revoke all on public.employee_hr_documents from public, anon;
grant select, insert, update, delete on public.employee_hr_documents to authenticated;

drop policy if exists employee_hr_documents_select on public.employee_hr_documents;
create policy employee_hr_documents_select on public.employee_hr_documents
  for select to authenticated
  using (
    (
      public.current_admin_id() is not null
      and public.admin_has_access_to_enterprise(enterprise_id)
      and (
        public.encheck_custom_role_id() is null
        or public.encheck_custom_has_permission('employees', 'read', enterprise_id)
      )
    )
    or (
      employee_id = public.encheck_employe_courant()
      and employee_visible is true
      and exists (
        select 1 from public.employees e
         where e.id = employee_hr_documents.employee_id
           and e.is_active is true
           and e.employee_portal_enabled is true
      )
    )
  );

drop policy if exists employee_hr_documents_admin_insert on public.employee_hr_documents;
create policy employee_hr_documents_admin_insert on public.employee_hr_documents
  for insert to authenticated
  with check (
    public.current_admin_id() is not null
    and uploaded_by = public.current_admin_id()
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (
      public.encheck_custom_role_id() is null
      or public.encheck_custom_has_permission('employees', 'update', enterprise_id)
    )
    and exists (
      select 1 from public.employees e
       where e.id = employee_hr_documents.employee_id
         and e.enterprise_id = employee_hr_documents.enterprise_id
    )
  );

drop policy if exists employee_hr_documents_admin_update on public.employee_hr_documents;
create policy employee_hr_documents_admin_update on public.employee_hr_documents
  for update to authenticated
  using (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (
      public.encheck_custom_role_id() is null
      or public.encheck_custom_has_permission('employees', 'update', enterprise_id)
    )
  )
  with check (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (
      public.encheck_custom_role_id() is null
      or public.encheck_custom_has_permission('employees', 'update', enterprise_id)
    )
  );

drop policy if exists employee_hr_documents_admin_delete on public.employee_hr_documents;
create policy employee_hr_documents_admin_delete on public.employee_hr_documents
  for delete to authenticated
  using (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (
      public.encheck_custom_role_id() is null
      or public.encheck_custom_has_permission('employees', 'delete', enterprise_id)
    )
  );

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values (
  'employee-hr-documents', 'employee-hr-documents', false, 10485760,
  array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'text/plain', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.encheck_employee_hr_document_object_allowed(p_name text, p_action text)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin_id uuid := public.current_admin_id();
  v_employee_id uuid := public.encheck_employe_courant();
  v_parts text[] := string_to_array(coalesce(p_name, ''), '/');
  v_enterprise_id text;
  v_target_employee_id text;
begin
  if p_name is null or p_name = '' or p_action not in ('read', 'insert', 'delete') then
    return false;
  end if;

  if p_action = 'insert' then
    if v_admin_id is null or cardinality(v_parts) < 5 or v_parts[1] <> 'hr-documents' then
      return false;
    end if;
    v_enterprise_id := v_parts[2];
    v_target_employee_id := v_parts[3];
    return exists (
      select 1 from public.employees e
       where e.id::text = v_target_employee_id
         and e.enterprise_id::text = v_enterprise_id
         and public.admin_has_access_to_enterprise(e.enterprise_id)
         and (
           public.encheck_custom_role_id() is null
           or public.encheck_custom_has_permission('employees', 'update', e.enterprise_id)
         )
    );
  end if;

  if p_action = 'delete' and v_admin_id is not null
     and cardinality(v_parts) >= 5 and v_parts[1] = 'hr-documents' then
    return exists (
      select 1 from public.employees e
       where e.id::text = v_parts[3]
         and e.enterprise_id::text = v_parts[2]
         and public.admin_has_access_to_enterprise(e.enterprise_id)
         and (
           (exists (select 1 from public.employee_hr_documents d where d.file_path = p_name)
             and (public.encheck_custom_role_id() is null
               or public.encheck_custom_has_permission('employees', 'delete', e.enterprise_id)))
           or (not exists (select 1 from public.employee_hr_documents d where d.file_path = p_name)
             and (public.encheck_custom_role_id() is null
               or public.encheck_custom_has_permission('employees', 'update', e.enterprise_id)))
         )
    );
  end if;

  if v_admin_id is not null and exists (
    select 1 from public.employee_hr_documents d
     where d.file_path = p_name
       and public.admin_has_access_to_enterprise(d.enterprise_id)
       and (
         public.encheck_custom_role_id() is null
         or public.encheck_custom_has_permission('employees', 'read', d.enterprise_id)
       )
  ) then
    return true;
  end if;

  if p_action = 'read' and v_employee_id is not null then
    return exists (
      select 1 from public.employee_hr_documents d
      join public.employees e on e.id = d.employee_id
       where d.file_path = p_name
         and d.employee_id = v_employee_id
         and d.employee_visible is true
         and e.is_active is true
         and e.employee_portal_enabled is true
    );
  end if;

  return false;
end;
$$;

revoke all on function public.encheck_employee_hr_document_object_allowed(text, text) from public, anon, authenticated;
grant execute on function public.encheck_employee_hr_document_object_allowed(text, text) to authenticated;

drop policy if exists employee_hr_documents_storage_select on storage.objects;
create policy employee_hr_documents_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'employee-hr-documents'
    and public.encheck_employee_hr_document_object_allowed(name, 'read')
  );

drop policy if exists employee_hr_documents_storage_insert on storage.objects;
create policy employee_hr_documents_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'employee-hr-documents'
    and public.encheck_employee_hr_document_object_allowed(name, 'insert')
  );

drop policy if exists employee_hr_documents_storage_delete on storage.objects;
create policy employee_hr_documents_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'employee-hr-documents'
    and public.encheck_employee_hr_document_object_allowed(name, 'delete')
  );

comment on table public.employee_hr_documents is
  'Coffre privé de documents RH par salarié, catégorie, échéance et visibilité salarié.';
comment on column public.employee_hr_documents.employee_visible is
  'Autorise le salarié rattaché à consulter ce document depuis son espace personnel.';

commit;
