-- Combined employee HR vault folders, bulk actions, audit and explicit legal metadata.
-- Replaces the two previously staged migrations; deployed as one atomic schema change.

begin;

-- Configurable folders, audit log, and bulk actions for the HR vault.
create table if not exists public.employee_hr_document_folders (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  parent_id uuid references public.employee_hr_document_folders(id) on delete restrict,
  name text not null,
  legacy_category text not null default 'other'
    check (legacy_category in ('identity', 'contract', 'certificate', 'medical', 'other')),
  default_employee_visible boolean not null default false,
  require_expiry boolean not null default false,
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(trim(name)) between 1 and 80)
);

create unique index if not exists employee_hr_document_folders_root_name_idx
  on public.employee_hr_document_folders (enterprise_id, lower(name)) where parent_id is null;
create unique index if not exists employee_hr_document_folders_child_name_idx
  on public.employee_hr_document_folders (enterprise_id, parent_id, lower(name)) where parent_id is not null;
create index if not exists employee_hr_document_folders_enterprise_idx
  on public.employee_hr_document_folders (enterprise_id, is_active, name);

alter table public.employee_hr_documents
  add column if not exists folder_id uuid references public.employee_hr_document_folders(id) on delete set null,
  add column if not exists is_archived boolean not null default false;
create index if not exists employee_hr_documents_folder_idx
  on public.employee_hr_documents (enterprise_id, folder_id, created_at desc);

-- Preserve each old fixed category as a starter folder and map existing files to it.
insert into public.employee_hr_document_folders (enterprise_id, name, legacy_category)
select ent.id, seed.label, seed.category
  from public.enterprises ent
 cross join (values
   ('Identité', 'identity'), ('Contrats', 'contract'),
   ('Attestations', 'certificate'), ('Médical', 'medical'), ('Autres', 'other')
 ) as seed(label, category)
on conflict do nothing;

update public.employee_hr_documents d
   set folder_id = f.id
  from public.employee_hr_document_folders f
 where d.folder_id is null
   and f.enterprise_id = d.enterprise_id
   and f.parent_id is null
   and f.legacy_category = d.category;

alter table public.employee_hr_document_folders enable row level security;
revoke all on public.employee_hr_document_folders from public, anon;
grant select, insert, update on public.employee_hr_document_folders to authenticated;

drop policy if exists employee_hr_document_folders_admin_read on public.employee_hr_document_folders;
create policy employee_hr_document_folders_admin_read on public.employee_hr_document_folders
  for select to authenticated
  using (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (public.encheck_custom_role_id() is null
      or public.encheck_custom_has_permission('employees', 'read', enterprise_id))
  );

drop policy if exists employee_hr_document_folders_admin_insert on public.employee_hr_document_folders;
create policy employee_hr_document_folders_admin_insert on public.employee_hr_document_folders
  for insert to authenticated
  with check (
    public.current_admin_id() is not null
    and created_by = public.current_admin_id()
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (public.encheck_custom_role_id() is null
      or public.encheck_custom_has_permission('employees', 'update', enterprise_id))
  );

drop policy if exists employee_hr_document_folders_admin_update on public.employee_hr_document_folders;
create policy employee_hr_document_folders_admin_update on public.employee_hr_document_folders
  for update to authenticated
  using (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (public.encheck_custom_role_id() is null
      or public.encheck_custom_has_permission('employees', 'update', enterprise_id))
  )
  with check (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (public.encheck_custom_role_id() is null
      or public.encheck_custom_has_permission('employees', 'update', enterprise_id))
  );

create or replace function public.encheck_employee_hr_folder_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_parent public.employee_hr_document_folders%rowtype;
begin
  if tg_op = 'UPDATE' and new.enterprise_id is distinct from old.enterprise_id then
    raise exception 'Un dossier ne peut pas être déplacé vers une autre entreprise.' using errcode = '42501';
  end if;
  new.name := btrim(new.name);
  if length(new.name) not between 1 and 80 then
    raise exception 'Le nom du dossier doit contenir de 1 à 80 caractères.' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := public.current_admin_id();
  end if;
  if new.parent_id is not null then
    select * into v_parent from public.employee_hr_document_folders where id = new.parent_id;
    if not found or v_parent.enterprise_id <> new.enterprise_id or v_parent.parent_id is not null then
      raise exception 'Un sous-dossier doit dépendre d’un dossier racine de la même entreprise.' using errcode = '22023';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.parent_id is not null and exists (
    select 1 from public.employee_hr_document_folders child where child.parent_id = new.id
  ) then
    raise exception 'Un dossier contenant des sous-dossiers ne peut pas devenir lui-même un sous-dossier.' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.encheck_employee_hr_folder_guard() from public, anon, authenticated;
drop trigger if exists employee_hr_document_folder_guard on public.employee_hr_document_folders;
create trigger employee_hr_document_folder_guard
  before insert or update on public.employee_hr_document_folders
  for each row execute function public.encheck_employee_hr_folder_guard();

create or replace function public.encheck_employee_hr_document_folder_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_folder public.employee_hr_document_folders%rowtype;
begin
  if new.folder_id is not null then
    select * into v_folder from public.employee_hr_document_folders where id = new.folder_id;
    if not found or v_folder.enterprise_id <> new.enterprise_id then
      raise exception 'Le dossier documentaire ne correspond pas à cette entreprise.' using errcode = '23514';
    end if;
    if tg_op = 'INSERT' or old.folder_id is distinct from new.folder_id then
      if not v_folder.is_active or (v_folder.parent_id is not null and not exists (
        select 1 from public.employee_hr_document_folders parent
         where parent.id = v_folder.parent_id and parent.is_active is true
      )) then
        raise exception 'Ce dossier est désactivé et ne peut plus recevoir de documents.' using errcode = '23514';
      end if;
      new.category := v_folder.legacy_category;
    end if;
    if v_folder.require_expiry and new.expires_on is null then
      raise exception 'Ce dossier exige une date d’échéance.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.encheck_employee_hr_document_folder_guard() from public, anon, authenticated;
drop trigger if exists employee_hr_document_folder_guard on public.employee_hr_documents;
create trigger employee_hr_document_folder_guard
  before insert or update of folder_id, expires_on, enterprise_id on public.employee_hr_documents
  for each row execute function public.encheck_employee_hr_document_folder_guard();

-- Immutable, metadata-only audit trail; no file contents or Storage paths are copied.
create table if not exists public.employee_hr_document_events (
  id bigint generated always as identity primary key,
  batch_id uuid,
  enterprise_id uuid not null,
  employee_id uuid not null,
  document_id uuid not null,
  actor_user_id uuid,
  action text not null check (action in ('created', 'updated', 'archived', 'unarchived', 'deleted')),
  changed_fields jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create index if not exists employee_hr_document_events_document_idx
  on public.employee_hr_document_events (enterprise_id, employee_id, document_id, occurred_at desc);
alter table public.employee_hr_document_events enable row level security;
revoke all on public.employee_hr_document_events from public, anon, authenticated;

create or replace function public.encheck_employee_hr_document_events_immutable()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'Le journal du coffre RH est immuable.' using errcode = '42501';
end;
$$;
revoke all on function public.encheck_employee_hr_document_events_immutable() from public, anon, authenticated;
drop trigger if exists employee_hr_document_events_immutable on public.employee_hr_document_events;
create trigger employee_hr_document_events_immutable
  before update or delete on public.employee_hr_document_events
  for each row execute function public.encheck_employee_hr_document_events_immutable();

create or replace function public.encheck_employee_hr_document_audit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  v_new jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  v_changes jsonb := '{}'::jsonb;
  v_key text;
  v_doc_id uuid := coalesce(new.id, old.id);
  v_ent_id uuid := coalesce(new.enterprise_id, old.enterprise_id);
  v_emp_id uuid := coalesce(new.employee_id, old.employee_id);
  v_action text;
  v_batch_id uuid;
begin
  for v_key in select unnest(array['category','folder_id','employee_visible','expires_on','is_archived','file_name']::text[]) loop
    if v_old -> v_key is distinct from v_new -> v_key then
      v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('before', v_old -> v_key, 'after', v_new -> v_key));
    end if;
  end loop;
  if v_changes = '{}'::jsonb and tg_op = 'UPDATE' then return new; end if;
  if tg_op = 'INSERT' then v_action := 'created';
  elsif tg_op = 'DELETE' then v_action := 'deleted';
  elsif (v_new->>'is_archived') = 'true' and (v_old->>'is_archived') = 'false' then v_action := 'archived';
  elsif (v_new->>'is_archived') = 'false' and (v_old->>'is_archived') = 'true' then v_action := 'unarchived';
  else v_action := 'updated'; end if;
  begin v_batch_id := nullif(current_setting('app.encheck_employee_hr_bulk_id', true), '')::uuid;
  exception when others then v_batch_id := null; end;
  insert into public.employee_hr_document_events (
    batch_id, enterprise_id, employee_id, document_id, actor_user_id, action, changed_fields
  ) values (
    v_batch_id, v_ent_id, v_emp_id, v_doc_id, auth.uid(), v_action, v_changes
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.encheck_employee_hr_document_audit() from public, anon, authenticated;
drop trigger if exists employee_hr_document_audit on public.employee_hr_documents;
create trigger employee_hr_document_audit
  after insert or update or delete on public.employee_hr_documents
  for each row execute function public.encheck_employee_hr_document_audit();

-- The RPC is the only group-update entry point: all selected documents must be
-- in one enterprise, within the caller's scope, and the audit trigger groups them.
create or replace function public.encheck_admin_bulk_update_employee_hr_documents(
  p_document_ids uuid[],
  p_changes jsonb
)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_enterprise_id uuid;
  v_enterprise_count integer;
  v_count integer;
  v_batch_id uuid := gen_random_uuid();
  v_folder public.employee_hr_document_folders%rowtype;
begin
  if public.current_admin_id() is null then
    raise exception 'Accès réservé à l’administration.' using errcode = '42501';
  end if;
  if p_document_ids is null or cardinality(p_document_ids) < 1 or cardinality(p_document_ids) > 200
     or array_position(p_document_ids, null) is not null then
    raise exception 'Sélectionnez de 1 à 200 documents valides.' using errcode = '22023';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' or p_changes = '{}'::jsonb
     or exists (select 1 from jsonb_object_keys(p_changes) as k(key)
                where k.key <> all(array['employee_visible','expires_on','folder_id','is_archived']::text[])) then
    raise exception 'Les changements groupés demandés ne sont pas autorisés.' using errcode = '22023';
  end if;
  if (p_changes ? 'employee_visible' and jsonb_typeof(p_changes->'employee_visible') <> 'boolean')
     or (p_changes ? 'is_archived' and jsonb_typeof(p_changes->'is_archived') <> 'boolean')
     or (p_changes ? 'expires_on' and jsonb_typeof(p_changes->'expires_on') not in ('string','null'))
     or (p_changes ? 'folder_id' and jsonb_typeof(p_changes->'folder_id') not in ('string','null')) then
    raise exception 'Le format d’un changement groupé est invalide.' using errcode = '22023';
  end if;
  if p_changes ? 'expires_on' and nullif(p_changes->>'expires_on','') is not null then
    perform (p_changes->>'expires_on')::date;
  end if;
  if p_changes ? 'folder_id' and nullif(p_changes->>'folder_id','') is not null then
    select * into v_folder from public.employee_hr_document_folders where id=(p_changes->>'folder_id')::uuid;
    if not found or not v_folder.is_active or (v_folder.parent_id is not null and not exists (
      select 1 from public.employee_hr_document_folders parent
       where parent.id = v_folder.parent_id and parent.is_active is true
    )) then
      raise exception 'Le dossier cible est introuvable ou désactivé.' using errcode = '22023';
    end if;
  end if;

  select count(*), count(distinct d.enterprise_id) into v_count, v_enterprise_count
    from public.employee_hr_documents d where d.id = any(p_document_ids);
  if v_count <> cardinality(p_document_ids) then
    raise exception 'Un ou plusieurs documents de la sélection ne sont plus disponibles.' using errcode = '22023';
  end if;
  if v_enterprise_count <> 1 then
    raise exception 'Une action groupée ne peut pas mélanger plusieurs entreprises.' using errcode = '22023';
  end if;
  select d.enterprise_id into v_enterprise_id from public.employee_hr_documents d
   where d.id = any(p_document_ids) limit 1;
  if not public.admin_has_access_to_enterprise(v_enterprise_id)
     or (public.encheck_custom_role_id() is not null
       and not public.encheck_custom_has_permission('employees','update',v_enterprise_id)) then
    raise exception 'Votre rôle ne permet pas de modifier ces documents.' using errcode = '42501';
  end if;
  if v_folder.id is not null and v_folder.enterprise_id <> v_enterprise_id then
    raise exception 'Le dossier cible appartient à une autre entreprise.' using errcode = '42501';
  end if;

  perform set_config('app.encheck_employee_hr_bulk_id', v_batch_id::text, true);
  update public.employee_hr_documents d set
    employee_visible = case when p_changes ? 'employee_visible' then (p_changes->>'employee_visible')::boolean else d.employee_visible end,
    expires_on = case when p_changes ? 'expires_on' then nullif(p_changes->>'expires_on','')::date else d.expires_on end,
    folder_id = case when p_changes ? 'folder_id' then nullif(p_changes->>'folder_id','')::uuid else d.folder_id end,
    category = case when p_changes ? 'folder_id' and v_folder.id is not null then v_folder.legacy_category else d.category end,
    is_archived = case when p_changes ? 'is_archived' then (p_changes->>'is_archived')::boolean else d.is_archived end
   where d.id = any(p_document_ids) and d.enterprise_id = v_enterprise_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.encheck_admin_bulk_update_employee_hr_documents(uuid[],jsonb) from public, anon;
grant execute on function public.encheck_admin_bulk_update_employee_hr_documents(uuid[],jsonb) to authenticated, service_role;

create or replace function public.encheck_admin_list_employee_hr_documents(
  p_enterprise_id uuid,
  p_limit integer default 500
)
returns table (
  id uuid,
  enterprise_id uuid,
  employee_id uuid,
  employee_name text,
  matricule text,
  category text,
  folder_id uuid,
  file_name text,
  file_path text,
  mime_type text,
  size_bytes bigint,
  expires_on date,
  employee_visible boolean,
  is_archived boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 500), 1000));
begin
  if public.current_admin_id() is null
     or not public.admin_has_access_to_enterprise(p_enterprise_id)
     or (public.encheck_custom_role_id() is not null
       and not public.encheck_custom_has_permission('employees','read',p_enterprise_id)) then
    raise exception 'Votre rôle ne permet pas de consulter ce coffre RH.' using errcode = '42501';
  end if;
  return query
    select d.id, d.enterprise_id, d.employee_id,
           nullif(trim(concat_ws(' ', e.first_name, e.last_name)), ''),
           e.matricule::text, d.category, d.folder_id, d.file_name, d.file_path,
           d.mime_type, d.size_bytes, d.expires_on, d.employee_visible,
           d.is_archived, d.created_at
      from public.employee_hr_documents d
      join public.employees e on e.id=d.employee_id and e.enterprise_id=d.enterprise_id
     where d.enterprise_id=p_enterprise_id
     order by d.created_at desc, d.id desc
     limit v_limit;
end;
$$;
revoke all on function public.encheck_admin_list_employee_hr_documents(uuid,integer) from public, anon;
grant execute on function public.encheck_admin_list_employee_hr_documents(uuid,integer) to authenticated, service_role;

-- Archived documents stay available to administrators for recovery/audit, but not to employees.
drop policy if exists employee_hr_documents_select on public.employee_hr_documents;
create policy employee_hr_documents_select on public.employee_hr_documents
  for select to authenticated
  using (
    (
      public.current_admin_id() is not null
      and public.admin_has_access_to_enterprise(enterprise_id)
      and (public.encheck_custom_role_id() is null
        or public.encheck_custom_has_permission('employees', 'read', enterprise_id))
    )
    or (
      employee_id = public.encheck_employe_courant()
      and employee_visible is true
      and is_archived is false
      and exists (select 1 from public.employees e
        where e.id = employee_hr_documents.employee_id
          and e.is_active is true and e.employee_portal_enabled is true)
    )
  );

-- Storage grants remain untouched; RLS continues to decide access to private objects.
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
begin
  if p_name is null or p_name = '' or p_action not in ('read', 'insert', 'delete') then return false; end if;
  if p_action = 'insert' then
    if v_admin_id is null or cardinality(v_parts) < 5 or v_parts[1] <> 'hr-documents' then return false; end if;
    return exists (select 1 from public.employees e
      where e.id::text = v_parts[3] and e.enterprise_id::text = v_parts[2]
        and public.admin_has_access_to_enterprise(e.enterprise_id)
        and (public.encheck_custom_role_id() is null
          or public.encheck_custom_has_permission('employees','update',e.enterprise_id)));
  end if;
  if p_action = 'delete' and v_admin_id is not null and cardinality(v_parts) >= 5 and v_parts[1] = 'hr-documents' then
    return exists (select 1 from public.employees e
      where e.id::text = v_parts[3] and e.enterprise_id::text = v_parts[2]
        and public.admin_has_access_to_enterprise(e.enterprise_id)
        and ((exists(select 1 from public.employee_hr_documents d where d.file_path=p_name)
          and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','delete',e.enterprise_id)))
          or (not exists(select 1 from public.employee_hr_documents d where d.file_path=p_name)
          and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','update',e.enterprise_id)))));
  end if;
  if v_admin_id is not null and exists (select 1 from public.employee_hr_documents d
    where d.file_path=p_name and public.admin_has_access_to_enterprise(d.enterprise_id)
      and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','read',d.enterprise_id))) then
    return true;
  end if;
  if p_action = 'read' and v_employee_id is not null then
    return exists (select 1 from public.employee_hr_documents d join public.employees e on e.id=d.employee_id
      where d.file_path=p_name and d.employee_id=v_employee_id and d.employee_visible is true
        and d.is_archived is false and e.is_active is true and e.employee_portal_enabled is true);
  end if;
  return false;
end;
$$;
revoke all on function public.encheck_employee_hr_document_object_allowed(text,text) from public, anon, authenticated;
grant execute on function public.encheck_employee_hr_document_object_allowed(text,text) to authenticated;

comment on table public.employee_hr_document_folders is
  'Dossiers documentaires configurables par entreprise; sous-dossiers limités à un niveau.';
comment on column public.employee_hr_document_folders.default_employee_visible is
  'Valeur par défaut de partage définie par l’entreprise; ne constitue pas une conclusion juridique sur le droit d’accès.';
comment on column public.employee_hr_document_folders.require_expiry is
  'Règle de saisie configurée par l’entreprise; ne déduit aucune échéance légale du pays.';
comment on column public.employee_hr_documents.expires_on is
  'Échéance documentaire explicitement renseignée; ce n’est ni une durée légale de conservation ni une suppression automatique.';
comment on table public.employee_hr_document_events is
  'Journal append-only des événements de documents RH, groupés par lot si action groupée.';

-- Explicit legal-document qualification and enriched administrator listing RPC.
alter table public.employee_hr_documents
  add column if not exists legal_document_type text
    check (legal_document_type in ('cdd', 'cdi', 'temps_partiel', 'clause_essai', 'autre'));

comment on column public.employee_hr_documents.legal_document_type is
  'Nature juridique déclarée manuellement par l’administration; ne certifie ni le contenu du fichier ni sa conformité.';

-- Keep the existing immutable event log informative when an administrator
-- changes or clears the document qualification.
create or replace function public.encheck_employee_hr_document_audit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  v_new jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  v_changes jsonb := '{}'::jsonb;
  v_key text;
  v_doc_id uuid := coalesce(new.id, old.id);
  v_ent_id uuid := coalesce(new.enterprise_id, old.enterprise_id);
  v_emp_id uuid := coalesce(new.employee_id, old.employee_id);
  v_action text;
  v_batch_id uuid;
begin
  for v_key in select unnest(array[
    'category','folder_id','legal_document_type','employee_visible','expires_on',
    'is_archived','file_name'
  ]::text[]) loop
    if v_old -> v_key is distinct from v_new -> v_key then
      v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('before', v_old -> v_key, 'after', v_new -> v_key));
    end if;
  end loop;
  if v_changes = '{}'::jsonb and tg_op = 'UPDATE' then return new; end if;
  if tg_op = 'INSERT' then v_action := 'created';
  elsif tg_op = 'DELETE' then v_action := 'deleted';
  elsif (v_new->>'is_archived') = 'true' and (v_old->>'is_archived') = 'false' then v_action := 'archived';
  elsif (v_new->>'is_archived') = 'false' and (v_old->>'is_archived') = 'true' then v_action := 'unarchived';
  else v_action := 'updated'; end if;
  begin v_batch_id := nullif(current_setting('app.encheck_employee_hr_bulk_id', true), '')::uuid;
  exception when others then v_batch_id := null; end;
  insert into public.employee_hr_document_events (
    batch_id, enterprise_id, employee_id, document_id, actor_user_id, action, changed_fields
  ) values (
    v_batch_id, v_ent_id, v_emp_id, v_doc_id, auth.uid(), v_action, v_changes
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.encheck_employee_hr_document_audit() from public, anon, authenticated;

-- A Postgres function's table return shape cannot be changed with CREATE OR
-- REPLACE. Recreate the existing admin-only RPC with the explicit metadata.
drop function if exists public.encheck_admin_list_employee_hr_documents(uuid, integer);
create function public.encheck_admin_list_employee_hr_documents(
  p_enterprise_id uuid,
  p_limit integer default 500
)
returns table (
  id uuid,
  enterprise_id uuid,
  employee_id uuid,
  employee_name text,
  matricule text,
  category text,
  folder_id uuid,
  legal_document_type text,
  file_name text,
  file_path text,
  mime_type text,
  size_bytes bigint,
  expires_on date,
  employee_visible boolean,
  is_archived boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 500), 1000));
begin
  if public.current_admin_id() is null
     or not public.admin_has_access_to_enterprise(p_enterprise_id)
     or (public.encheck_custom_role_id() is not null
       and not public.encheck_custom_has_permission('employees','read',p_enterprise_id)) then
    raise exception 'Votre rôle ne permet pas de consulter ce coffre RH.' using errcode = '42501';
  end if;
  return query
    select d.id, d.enterprise_id, d.employee_id,
           nullif(trim(concat_ws(' ', e.first_name, e.last_name)), ''),
           e.matricule::text, d.category, d.folder_id, d.legal_document_type,
           d.file_name, d.file_path, d.mime_type, d.size_bytes, d.expires_on,
           d.employee_visible, d.is_archived, d.created_at
      from public.employee_hr_documents d
      join public.employees e on e.id=d.employee_id and e.enterprise_id=d.enterprise_id
     where d.enterprise_id=p_enterprise_id
     order by d.created_at desc, d.id desc
     limit v_limit;
end;
$$;
revoke all on function public.encheck_admin_list_employee_hr_documents(uuid,integer) from public, anon;
grant execute on function public.encheck_admin_list_employee_hr_documents(uuid,integer) to authenticated, service_role;

commit;
