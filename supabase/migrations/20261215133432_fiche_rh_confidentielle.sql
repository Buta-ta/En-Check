-- Compléments RH : accès séparé de employees (pas exposés par SELECT *).
begin;
-- Colonnes déjà utilisées par la fiche historique, indispensables à sa sauvegarde.
alter table public.employees
  add column if not exists contrat_signe_url text,
  add column if not exists cni_url text,
  add column if not exists diplomes_url text,
  add column if not exists payment_frequency text,
  add column if not exists preferred_payment_day integer;
create table if not exists public.employee_hr_profile_private (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  profile jsonb not null default '{}'::jsonb check (jsonb_typeof(profile) = 'object' and octet_length(profile::text) <= 30000),
  updated_at timestamptz not null default now()
);
alter table public.employee_hr_profile_private enable row level security;
revoke all on public.employee_hr_profile_private from public, anon, authenticated;
-- La garde des rôles personnalisés exige quatre policies restrictives sur
-- chaque table, y compris les tables accessibles uniquement via RPC.
create policy encheck_custom_read on public.employee_hr_profile_private as restrictive for select to authenticated using (false);
create policy encheck_custom_create on public.employee_hr_profile_private as restrictive for insert to authenticated with check (false);
create policy encheck_custom_update on public.employee_hr_profile_private as restrictive for update to authenticated using (false) with check (false);
create policy encheck_custom_delete on public.employee_hr_profile_private as restrictive for delete to authenticated using (false);

-- Seuls les administrateurs de l'entreprise, y compris les rôles personnalisés
-- dotés de la permission employees, peuvent lire ou modifier ces données.
-- Les managers, le portail salarié et les autres entreprises sont exclus.
create or replace function public.encheck_hr_profile_allowed(p_enterprise uuid, p_action text)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select p_action in ('read', 'update')
    and public.current_admin_id() is not null
    and exists (select 1 from public.admins a where a.id = public.current_admin_id() and a.role in ('admin', 'super_admin') and a.is_active is true)
    and public.admin_has_access_to_enterprise(p_enterprise)
    and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees', p_action, p_enterprise));
$$;
revoke all on function public.encheck_hr_profile_allowed(uuid,text) from public, anon, authenticated;

create or replace function public.encheck_hr_profile_read(p_enterprise uuid, p_employee uuid default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_data jsonb; v_read boolean; v_write boolean;
begin
  v_read := public.encheck_hr_profile_allowed(p_enterprise, 'read');
  v_write := v_read and public.encheck_hr_profile_allowed(p_enterprise, 'update');
  if not v_read then return jsonb_build_object('can_read', false, 'can_write', false); end if;
  if p_employee is not null then
    if not exists (select 1 from public.employees e where e.id = p_employee and e.enterprise_id = p_enterprise) then
      raise exception 'Dossier indisponible.' using errcode = '42501';
    end if;
    select profile into v_data from public.employee_hr_profile_private where employee_id = p_employee and enterprise_id = p_enterprise;
  end if;
  return jsonb_build_object('can_read', true, 'can_write', v_write, 'profile', v_data);
end $$;
revoke all on function public.encheck_hr_profile_read(uuid,uuid) from public, anon;
grant execute on function public.encheck_hr_profile_read(uuid,uuid) to authenticated;

create or replace function public.encheck_hr_profile_save(p_enterprise uuid, p_employee uuid, p_profile jsonb)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if not public.encheck_hr_profile_allowed(p_enterprise, 'read') or not public.encheck_hr_profile_allowed(p_enterprise, 'update')
     or not exists (select 1 from public.employees e where e.id = p_employee and e.enterprise_id = p_enterprise) then
    raise exception 'Dossier indisponible.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_profile) is distinct from 'object' or octet_length(p_profile::text) > 30000 then
    raise exception 'Informations invalides.' using errcode = '22023';
  end if;
  insert into public.employee_hr_profile_private(employee_id, enterprise_id, profile)
  values (p_employee, p_enterprise, p_profile)
  on conflict (employee_id) do update set profile = excluded.profile, enterprise_id = excluded.enterprise_id, updated_at = now();
end $$;
revoke all on function public.encheck_hr_profile_save(uuid,uuid,jsonb) from public, anon;
grant execute on function public.encheck_hr_profile_save(uuid,uuid,jsonb) to authenticated;
-- Retourne uniquement l'identifiant du déposant authentifié, avec les mêmes
-- vérifications d'entreprise et de droits que le coffre RH.
create or replace function public.encheck_hr_vault_actor(p_enterprise uuid)
returns uuid language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if public.current_admin_id() is null or not public.admin_has_access_to_enterprise(p_enterprise)
     or (public.encheck_custom_role_id() is not null and not public.encheck_custom_has_permission('employees', 'update', p_enterprise)) then
    raise exception 'Coffre indisponible.' using errcode = '42501';
  end if;
  return public.current_admin_id();
end $$;
revoke all on function public.encheck_hr_vault_actor(uuid) from public, anon;
grant execute on function public.encheck_hr_vault_actor(uuid) to authenticated;

-- Le filtre PostgREST des rôles personnalisés autorise uniquement les RPC
-- revues explicitement et dont l'empreinte est inchangée.
do $$ begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name, fingerprint)
    select p.proname, md5(pg_get_functiondef(p.oid)) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('encheck_hr_profile_read', 'encheck_hr_profile_save', 'encheck_hr_vault_actor')
    on conflict (name) do update set fingerprint = excluded.fingerprint;
  end if;
end $$;

-- Les trois dossiers utilisent le coffre privé existant, sans nouveau bucket.
insert into public.employee_hr_document_folders (enterprise_id, name, legacy_category)
select e.id, n.name, 'identity' from public.enterprises e
cross join (values ('Visa'), ('Permis de travail'), ('Permis de conduire')) n(name)
on conflict do nothing;

create or replace function public.encheck_seed_employee_identity_folders()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  insert into public.employee_hr_document_folders (enterprise_id, name, legacy_category)
  values (new.id, 'Visa', 'identity'), (new.id, 'Permis de travail', 'identity'), (new.id, 'Permis de conduire', 'identity')
  on conflict do nothing;
  return new;
end $$;
revoke all on function public.encheck_seed_employee_identity_folders() from public, anon, authenticated;
drop trigger if exists encheck_seed_employee_identity_folders on public.enterprises;
create trigger encheck_seed_employee_identity_folders after insert on public.enterprises
for each row execute function public.encheck_seed_employee_identity_folders();
commit;
