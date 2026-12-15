-- Lecture limitée de l'horaire enregistré d'une personne. Aucune écriture :
-- l'historique des affectations et les lecteurs de calcul doivent être
-- harmonisés avant de proposer une modification depuis la fiche.
begin;
create or replace function public.encheck_fiche_horaire_lire(p_enterprise uuid, p_employee uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_active boolean; v_assignments jsonb; v_models jsonb;
begin
  if public.current_admin_id() is null
     or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.admin_has_access_to_enterprise(p_enterprise) is not true
     or (public.encheck_custom_role_id() is not null and public.encheck_custom_has_permission('planning', 'read', p_enterprise) is not true)
     or not exists (select 1 from public.employees e where e.id = p_employee and e.enterprise_id = p_enterprise)
  then
    raise exception 'Planning indisponible.' using errcode = '42501';
  end if;
  select module_planning into v_active from public.enterprises where id = p_enterprise;
  if v_active is not true then return jsonb_build_object('enabled', false); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'schedule_id', s.schedule_id, 'is_active', s.is_active, 'use_custom_hours', s.use_custom_hours,
    'custom_start_time', s.custom_start_time, 'custom_end_time', s.custom_end_time,
    'custom_work_days', s.custom_work_days, 'custom_has_break', s.custom_has_break,
    'custom_break_start', s.custom_break_start, 'custom_break_end', s.custom_break_end
  )), '[]'::jsonb) into v_assignments
  from public.employee_schedules s where s.employee_id = p_employee;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', w.id, 'name', w.name, 'enterprise_id', w.enterprise_id,
    'start_time', w.start_time, 'end_time', w.end_time, 'work_days', w.work_days,
    'has_break', w.has_break, 'break_start', w.break_start, 'break_end', w.break_end,
    'is_active', w.is_active, 'is_default', w.is_default,
    'valide_du', w.valide_du, 'valide_au', w.valide_au
  )), '[]'::jsonb) into v_models
  from public.work_schedules w where w.enterprise_id = p_enterprise and w.is_active is true;
  return jsonb_build_object('enabled', true, 'assignments', v_assignments, 'models', v_models);
end $$;
revoke all on function public.encheck_fiche_horaire_lire(uuid,uuid) from public, anon;
grant execute on function public.encheck_fiche_horaire_lire(uuid,uuid) to authenticated;
do $$ begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name, fingerprint)
    select p.proname, md5(pg_get_functiondef(p.oid)) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'encheck_fiche_horaire_lire'
    on conflict (name) do update set fingerprint = excluded.fingerprint;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
