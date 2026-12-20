-- Planning rule settings are intentionally limited to admins and super admins.
-- Managers are not in scope for this modal until their page-level permission
-- model is explicitly implemented.
create or replace function public.encheck_planning_regles_v1_lire(p_enterprise uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=pg_catalog,public
as $$
declare
  v_jours integer;
  v_revision integer;
  v_role text;
  v_peut boolean;
  v_admin uuid;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role
  from public.admins a
  where a.id=v_admin and a.is_active is true;

  if p_enterprise is null or v_admin is null or v_role is null
    or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true then
    raise exception 'Réglages indisponibles.' using errcode='42501';
  end if;

  select delai_jours,revision
  into v_jours,v_revision
  from public.encheck_planning_regles
  where enterprise_id=p_enterprise;

  v_peut:=v_role in ('admin','super_admin')
    and public.encheck_custom_role_id() is null
    and public.encheck_fiche_planning_autorise(p_enterprise,'update') is true;

  return jsonb_build_object(
    'entreprise_id',p_enterprise,
    'delai_jours',coalesce(v_jours,7),
    'revision',coalesce(v_revision,0),
    'peut_modifier',coalesce(v_peut,false),
    'protection_active',true
  );
end;
$$;

-- Preserve authenticated RPC access while keeping anonymous/public execution denied.
revoke all on function public.encheck_planning_regles_v1_lire(uuid)
  from public,anon,authenticated;
grant execute on function public.encheck_planning_regles_v1_lire(uuid)
  to authenticated,service_role;

notify pgrst,'reload schema';
