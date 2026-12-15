-- Les permissions habituelles de la fiche donnent accès aux données RH
-- professionnelles. Le handicap reste masqué aux managers et préservé lors
-- de leurs écritures. Aucun accès direct à la table privée n'est accordé.
begin;
create or replace function public.encheck_hr_profile_allowed(p_enterprise uuid, p_action text)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select p_action in ('read', 'update')
    and public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(p_enterprise)
    and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees', p_action, p_enterprise));
$$;
revoke all on function public.encheck_hr_profile_allowed(uuid,text) from public, anon, authenticated;

create or replace function public.encheck_hr_sensitive_allowed(p_enterprise uuid, p_action text)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select public.encheck_hr_profile_allowed(p_enterprise, p_action)
    and exists (select 1 from public.admins a where a.id = public.current_admin_id() and a.role in ('admin', 'super_admin') and a.is_active is true);
$$;
revoke all on function public.encheck_hr_sensitive_allowed(uuid,text) from public, anon, authenticated;

create or replace function public.encheck_hr_profile_read(p_enterprise uuid, p_employee uuid default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_data jsonb; v_read boolean; v_write boolean; v_sensitive boolean;
begin
  v_read := public.encheck_hr_profile_allowed(p_enterprise, 'read');
  v_write := v_read and public.encheck_hr_profile_allowed(p_enterprise, 'update');
  v_sensitive := v_read and public.encheck_hr_sensitive_allowed(p_enterprise, 'read');
  if not v_read then return jsonb_build_object('can_read', false, 'can_write', false, 'can_read_sensitive', false, 'can_write_sensitive', false); end if;
  if p_employee is not null then
    if not exists (select 1 from public.employees e where e.id = p_employee and e.enterprise_id = p_enterprise) then
      raise exception 'Dossier indisponible.' using errcode = '42501';
    end if;
    select profile into v_data from public.employee_hr_profile_private where employee_id = p_employee and enterprise_id = p_enterprise;
  end if;
  if not v_sensitive then v_data := v_data - 'handicap'; end if;
  return jsonb_build_object('can_read', true, 'can_write', v_write,
    'can_read_sensitive', v_sensitive,
    'can_write_sensitive', v_write and public.encheck_hr_sensitive_allowed(p_enterprise, 'update'), 'profile', v_data);
end $$;
revoke all on function public.encheck_hr_profile_read(uuid,uuid) from public, anon;
grant execute on function public.encheck_hr_profile_read(uuid,uuid) to authenticated;

create or replace function public.encheck_hr_profile_save(p_enterprise uuid, p_employee uuid, p_profile jsonb)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_sensitive boolean; v_profile jsonb;
begin
  if not public.encheck_hr_profile_allowed(p_enterprise, 'read') or not public.encheck_hr_profile_allowed(p_enterprise, 'update')
     or not exists (select 1 from public.employees e where e.id = p_employee and e.enterprise_id = p_enterprise) then
    raise exception 'Dossier indisponible.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_profile) is distinct from 'object' or octet_length(p_profile::text) > 30000 then
    raise exception 'Informations invalides.' using errcode = '22023';
  end if;
  v_sensitive := public.encheck_hr_sensitive_allowed(p_enterprise, 'update');
  v_profile := case when v_sensitive then p_profile else p_profile - 'handicap' end;
  insert into public.employee_hr_profile_private(employee_id, enterprise_id, profile)
  values (p_employee, p_enterprise, v_profile)
  on conflict (employee_id) do update set
    profile = case when v_sensitive then excluded.profile
      else excluded.profile || case when public.employee_hr_profile_private.profile ? 'handicap'
        then jsonb_build_object('handicap', public.employee_hr_profile_private.profile -> 'handicap') else '{}'::jsonb end end,
    enterprise_id = excluded.enterprise_id, updated_at = now();
end $$;
revoke all on function public.encheck_hr_profile_save(uuid,uuid,jsonb) from public, anon;
grant execute on function public.encheck_hr_profile_save(uuid,uuid,jsonb) to authenticated;
-- Le coffre reste consultable en lecture seule ; ses propres politiques
-- continuent d'empêcher les dépôts si le rôle n'a pas le droit d'écrire.
create or replace function public.encheck_hr_vault_actor(p_enterprise uuid)
returns uuid language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if not public.encheck_hr_profile_allowed(p_enterprise, 'read') then
    raise exception 'Coffre indisponible.' using errcode = '42501';
  end if;
  return public.current_admin_id();
end $$;
revoke all on function public.encheck_hr_vault_actor(uuid) from public, anon;
grant execute on function public.encheck_hr_vault_actor(uuid) to authenticated;
do $$ begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name, fingerprint)
    select p.proname, md5(pg_get_functiondef(p.oid)) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('encheck_hr_profile_read', 'encheck_hr_profile_save', 'encheck_hr_vault_actor')
    on conflict (name) do update set fingerprint = excluded.fingerprint;
  end if;
end $$;
commit;
