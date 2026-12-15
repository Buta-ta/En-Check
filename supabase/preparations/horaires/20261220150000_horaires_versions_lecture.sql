-- Première interface de lecture des versions explicites. Aucun client existant
-- ne l'utilise encore. La fonction ne transforme pas les données historiques
-- manquantes en horaires supposés.
begin;
create function public.encheck_horaire_version_lire(p_enterprise uuid, p_employee uuid, p_jour date)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if p_enterprise is null or p_employee is null or p_jour is null
     or public.current_admin_id() is null
     or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.admin_has_access_to_enterprise(p_enterprise) is not true
     or (public.encheck_custom_role_id() is not null and public.encheck_custom_has_permission('planning', 'read', p_enterprise) is not true)
     or not exists (select 1 from public.employees e where e.id = p_employee and e.enterprise_id = p_enterprise)
  then
    raise exception 'Planning indisponible.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.enterprises e where e.id = p_enterprise and e.module_planning is true) then
    return jsonb_build_object('etat', 'desactive');
  end if;
  return public.encheck_horaire_version_resoudre(p_enterprise, p_employee, p_jour);
end $$;
revoke all on function public.encheck_horaire_version_lire(uuid,uuid,date) from public, anon;
grant execute on function public.encheck_horaire_version_lire(uuid,uuid,date) to authenticated;
do $$ begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name, fingerprint)
    select p.proname, md5(pg_get_functiondef(p.oid)) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'encheck_horaire_version_lire'
    on conflict (name) do update set fingerprint = excluded.fingerprint;
  end if;
end $$;
commit;
