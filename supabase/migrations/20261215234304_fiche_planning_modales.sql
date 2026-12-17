-- Les fenêtres utilisent les tables historiques : ce n'est PAS un historique.
-- Une affectation habituelle peut donc changer le résultat des périodes passées.
begin;
create or replace function public.encheck_fiche_planning_autorise(p_enterprise uuid, p_action text)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select public.current_admin_id() is not null
    and public.encheck_admin_channel_allowed() is true
    and public.encheck_mfa_access_allowed() is true
    and public.admin_has_access_to_enterprise(p_enterprise) is true
    and exists(select 1 from public.enterprises e where e.id=p_enterprise and e.module_planning is true)
    and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('planning', p_action, p_enterprise) is true)
$$;
revoke all on function public.encheck_fiche_planning_autorise(uuid,text) from public, anon, authenticated;

-- p_employee NULL sert uniquement au brouillon d'une personne pas encore créée.
create or replace function public.encheck_fiche_planning_catalogue(p_enterprise uuid, p_employee uuid default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_models jsonb; v_affectation jsonb;
begin
  if not public.encheck_fiche_planning_autorise(p_enterprise, 'read') or
     (p_employee is not null and not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise)) then
    raise exception 'Planning indisponible.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(w) order by w.name), '[]'::jsonb) into v_models
  from public.work_schedules w where w.enterprise_id=p_enterprise and w.is_active is true;
  if p_employee is not null then
    select to_jsonb(s) into v_affectation from public.employee_schedules s where s.employee_id=p_employee;
  end if;
  return jsonb_build_object('models',v_models,'assignment',v_affectation,
    'can_create',public.encheck_fiche_planning_autorise(p_enterprise,'create'),
    'can_update',public.encheck_fiche_planning_autorise(p_enterprise,'update'));
end $$;

create or replace function public.encheck_fiche_planning_affecter(p_enterprise uuid, p_employee uuid, p_mode text, p_modele uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_exists boolean; v_debut time; v_fin time; v_pause boolean; v_pdebut time; v_pfin time; v_jours integer[]; v_modele uuid; v_color text;
begin
  if p_employee is null or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise) then
    raise exception 'Personne indisponible.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_employee::text));
  select exists(select 1 from public.employee_schedules where employee_id=p_employee) into v_exists;
  if not public.encheck_fiche_planning_autorise(p_enterprise,'read') or not public.encheck_fiche_planning_autorise(p_enterprise,case when v_exists then 'update' else 'create' end) then
    raise exception 'Modification du planning non autorisée.' using errcode='42501';
  end if;
  if p_mode not in ('general','modele','personnel') or p_mode is null then raise exception 'Choix invalide.' using errcode='22023'; end if;
  if p_mode='general' then
    select case when count(*)=1 then (array_agg(w.id))[1] else null end into v_modele
      from public.work_schedules w where w.enterprise_id=p_enterprise and w.is_active is true and w.is_default is true and w.valide_du is null and w.valide_au is null;
    if v_modele is null then raise exception 'Le planning général est absent ou ambigu.' using errcode='22023'; end if;
  elsif p_mode='modele' then
    select w.id into v_modele from public.work_schedules w where w.id=p_modele and w.enterprise_id=p_enterprise and w.is_active is true;
    if v_modele is null then raise exception 'Modèle indisponible.' using errcode='22023'; end if;
  else
    if jsonb_typeof(p_details) is distinct from 'object' or jsonb_typeof(p_details->'jours') is distinct from 'array' or jsonb_typeof(p_details->'pause') is distinct from 'boolean' then raise exception 'Horaires incomplets.' using errcode='22023'; end if;
    v_debut := nullif(p_details->>'debut','')::time; v_fin := nullif(p_details->>'fin','')::time;
    v_pause := (p_details->>'pause')::boolean;
    v_pdebut := nullif(p_details->>'pause_debut','')::time; v_pfin := nullif(p_details->>'pause_fin','')::time;
    select array_agg(x::integer order by x::integer) into v_jours from jsonb_array_elements_text(p_details->'jours') x;
    if v_debut is null or v_fin is null or v_debut=v_fin or coalesce(cardinality(v_jours),0)=0 or exists(select 1 from unnest(v_jours) j where j not between 1 and 7) or (select count(distinct j) from unnest(v_jours) j) <> cardinality(v_jours) or (v_pause and (v_pdebut is null or v_pfin is null or v_pdebut=v_pfin)) then raise exception 'Horaires incomplets.' using errcode='22023'; end if;
    if v_pause and mod((extract(epoch from v_pfin-v_pdebut)::integer+86400),86400) + mod((extract(epoch from v_pdebut-v_debut)::integer+86400),86400) > mod((extract(epoch from v_fin-v_debut)::integer+86400),86400) then raise exception 'Pause hors du service.' using errcode='22023'; end if;
  end if;
  v_color := nullif(p_details->>'couleur','');
  if v_color is not null and v_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Couleur invalide.' using errcode='22023'; end if;
  insert into public.employee_schedules(employee_id, schedule_id, is_active, use_custom_hours, custom_start_time, custom_end_time, custom_has_break, custom_break_start, custom_break_end, custom_work_days, custom_color, updated_at)
    values(p_employee, v_modele, true, p_mode='personnel', v_debut, v_fin, case when p_mode='personnel' then v_pause else false end, case when v_pause then v_pdebut end, case when v_pause then v_pfin end, v_jours, v_color, now())
  on conflict(employee_id) do update set schedule_id=excluded.schedule_id, is_active=true, use_custom_hours=excluded.use_custom_hours,
    custom_start_time=excluded.custom_start_time, custom_end_time=excluded.custom_end_time, custom_has_break=excluded.custom_has_break,
    custom_break_start=excluded.custom_break_start, custom_break_end=excluded.custom_break_end, custom_work_days=excluded.custom_work_days,
    custom_color=coalesce(excluded.custom_color,public.employee_schedules.custom_color), updated_at=now();
end $$;

create or replace function public.encheck_fiche_planning_modele_creer(p_enterprise uuid, p_modele jsonb)
returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_id uuid; v_debut time; v_fin time; v_pause boolean; v_pdebut time; v_pfin time; v_jours integer[]; v_tolerance integer;
begin
  if not public.encheck_fiche_planning_autorise(p_enterprise,'read') or not public.encheck_fiche_planning_autorise(p_enterprise,'create') then raise exception 'Création non autorisée.' using errcode='42501'; end if;
  if jsonb_typeof(p_modele) is distinct from 'object' or length(trim(coalesce(p_modele->>'name',''))) not between 1 and 120 or jsonb_typeof(p_modele->'work_days') is distinct from 'array' or jsonb_typeof(p_modele->'has_break') is distinct from 'boolean' then raise exception 'Modèle incomplet.' using errcode='22023'; end if;
  v_debut:=nullif(p_modele->>'start_time','')::time; v_fin:=nullif(p_modele->>'end_time','')::time;
  v_pause:=(p_modele->>'has_break')::boolean; v_pdebut:=nullif(p_modele->>'break_start','')::time; v_pfin:=nullif(p_modele->>'break_end','')::time;
  v_tolerance:=coalesce(nullif(p_modele->>'late_tolerance_minutes','')::integer,0);
  select array_agg(x::integer order by x::integer) into v_jours from jsonb_array_elements_text(p_modele->'work_days') x;
  if v_debut is null or v_fin is null or v_debut=v_fin or coalesce(cardinality(v_jours),0)=0 or exists(select 1 from unnest(v_jours) j where j not between 1 and 7) or (select count(distinct j) from unnest(v_jours) j) <> cardinality(v_jours) or v_tolerance not between 0 and 1439 or (v_pause and (v_pdebut is null or v_pfin is null or v_pdebut=v_pfin)) then raise exception 'Modèle incomplet.' using errcode='22023'; end if;
  if v_pause and mod((extract(epoch from v_pfin-v_pdebut)::integer+86400),86400) + mod((extract(epoch from v_pdebut-v_debut)::integer+86400),86400) > mod((extract(epoch from v_fin-v_debut)::integer+86400),86400) then raise exception 'Pause hors du service.' using errcode='22023'; end if;
  insert into public.work_schedules(enterprise_id,name,start_time,end_time,has_break,break_start,break_end,work_days,late_tolerance_minutes,is_default,is_active)
  values(p_enterprise,trim(p_modele->>'name'),v_debut,v_fin,v_pause,case when v_pause then v_pdebut end,case when v_pause then v_pfin end,v_jours,v_tolerance,false,true) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.encheck_fiche_planning_catalogue(uuid,uuid), public.encheck_fiche_planning_affecter(uuid,uuid,text,uuid,jsonb), public.encheck_fiche_planning_modele_creer(uuid,jsonb) from public, anon;
grant execute on function public.encheck_fiche_planning_catalogue(uuid,uuid), public.encheck_fiche_planning_affecter(uuid,uuid,text,uuid,jsonb), public.encheck_fiche_planning_modele_creer(uuid,jsonb) to authenticated;
do $$ begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name,fingerprint)
    select p.proname,md5(pg_get_functiondef(p.oid)) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('encheck_fiche_planning_catalogue','encheck_fiche_planning_affecter','encheck_fiche_planning_modele_creer')
    on conflict(name) do update set fingerprint=excluded.fingerprint;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
