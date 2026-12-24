-- Lecture des instantanés publiés pour calculer les rappels Planning côté admin.
begin;

create or replace function public.encheck_planning_publications_admin_lire(
  p_du date, p_au date, p_personnes jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_admin uuid;
  v_role text;
  v_personne jsonb;
  v_ent uuid;
  v_emp uuid;
  v_publications jsonb;
begin
  v_admin := public.current_admin_id();
  select a.role into v_role from public.admins a where a.id = v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin', 'super_admin', 'manager')
    or public.encheck_custom_role_id() is not null then
    raise exception 'Accès Planning non autorisé.' using errcode = '42501';
  end if;
  if p_du is null or p_au is null or not isfinite(p_du) or not isfinite(p_au)
    or extract(isodow from p_du) <> 1 or p_au <> p_du + 6 then
    raise exception 'La lecture doit porter sur une semaine complète du lundi au dimanche.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_personnes) is distinct from 'array' then
    raise exception 'Liste de collaborateurs invalide.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_personnes) > 2000 then
    raise exception 'Liste de collaborateurs trop longue.' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_array_elements(p_personnes)) <>
     (select count(distinct (value->>'enterprise_id') || ':' || (value->>'employee_id')) from jsonb_array_elements(p_personnes)) then
    raise exception 'Liste de collaborateurs dupliquée.' using errcode = '22023';
  end if;

  for v_personne in select value from jsonb_array_elements(p_personnes) loop
    if jsonb_typeof(v_personne) is distinct from 'object'
      or coalesce(v_personne->>'enterprise_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(v_personne->>'employee_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Collaborateur invalide.' using errcode = '22023';
    end if;
    v_ent := (v_personne->>'enterprise_id')::uuid;
    v_emp := (v_personne->>'employee_id')::uuid;
    if public.encheck_fiche_planning_autorise(v_ent, 'read') is not true
      or (v_role = 'manager' and public.encheck_planning_manager_cible_autorise(v_ent, v_emp) is not true)
      or not exists (
        select 1 from public.employees e
        join public.enterprises ent on ent.id = e.enterprise_id
        where e.id = v_emp and e.enterprise_id = v_ent and e.is_active is true and ent.module_planning is true
      ) then
      raise exception 'Lecture Planning indisponible pour un collaborateur du périmètre.' using errcode = '42501';
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'enterprise_id', p.enterprise_id,
    'employee_id', p.employee_id,
    'revision', p.revision,
    'publie_le', p.publie_le,
    'jours', p.jours
  ) order by p.enterprise_id, p.employee_id), '[]'::jsonb)
  into v_publications
  from public.encheck_planning_semaine_publiee p
  where p.period_start = p_du and p.period_end = p_au
    and exists (
      select 1 from jsonb_array_elements(p_personnes) x(value)
      where x.value->>'enterprise_id' = p.enterprise_id::text
        and x.value->>'employee_id' = p.employee_id::text
    );

  return jsonb_build_object('complet', true, 'du', p_du, 'au', p_au, 'publications', v_publications);
end $$;

revoke all on function public.encheck_planning_publications_admin_lire(date, date, jsonb) from public, anon, authenticated;
grant execute on function public.encheck_planning_publications_admin_lire(date, date, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
