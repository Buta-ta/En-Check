-- Prépare une écriture transactionnelle versionnée. VOLONTAIREMENT PRIVÉE :
-- aucun droit EXECUTE client n'est accordé avant la bascule des lecteurs et la
-- protection des anciens écrivains. Cette fonction ne modifie pas les modèles,
-- le planning général ni employee_schedules.
begin;
alter table public.encheck_horaire_affectation_version add column auteur_id uuid;

create function public.encheck_horaire_affecter_preparer(
  p_enterprise uuid, p_employee uuid, p_effet date, p_portee text, p_mode text,
  p_modele uuid, p_details jsonb, p_version_attendue bigint
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_actor uuid;
  v_tz text;
  v_dernier public.encheck_horaire_affectation_version%rowtype;
  v_modele public.encheck_horaire_modele_version%rowtype;
  v_general public.encheck_horaire_general_version%rowtype;
  v_modele_a_verifier uuid;
  v_jours smallint[];
  v_pause boolean;
  v_debut time; v_fin time; v_pause_debut time; v_pause_fin time; v_bascule time;
  v_tolerance integer;
  v_service_secondes integer; v_pause_offset integer; v_pause_secondes integer;
  v_id bigint;
begin
  v_actor := public.current_admin_id();
  if v_actor is null or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or p_enterprise is null or p_employee is null
     or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'Affectation indisponible.' using errcode = '42501';
  end if;
  if public.encheck_custom_role_id() is not null and
     (public.encheck_custom_has_permission('planning', 'read', p_enterprise) is not true or
      public.encheck_custom_has_permission('planning', 'create', p_enterprise) is not true or
      public.encheck_custom_has_permission('planning', 'update', p_enterprise) is not true) then
    raise exception 'Affectation indisponible.' using errcode = '42501';
  end if;
  -- Une même personne ne peut pas recevoir deux décisions simultanées basées
  -- sur la même version. Le verrou et la comparaison restent transactionnels.
  perform pg_advisory_xact_lock(hashtextextended('encheck-horaire:' || p_employee::text, 0));
  perform 1 from public.employees where id = p_employee and enterprise_id = p_enterprise for update;
  if not found then raise exception 'Affectation indisponible.' using errcode = '42501'; end if;
  select e.timezone into v_tz from public.enterprises e
  where e.id = p_enterprise and e.module_planning is true;
  if not found or v_tz is null or not exists (select 1 from pg_timezone_names where name = v_tz) then
    raise exception 'Planning ou fuseau indisponible.' using errcode = '22023';
  end if;
  -- Mesure conservatrice : éviter de réécrire même le début du jour en cours.
  if p_effet is null or p_effet <= (clock_timestamp() at time zone v_tz)::date then
    raise exception 'Choisissez une date future.' using errcode = '22023';
  end if;
  if p_portee is null or p_portee not in ('habituel','jour') or p_mode is null or p_mode not in ('general','modele','personnel') then
    raise exception 'Choix de planning indisponible.' using errcode = '22023';
  end if;
  if (p_mode = 'modele') <> (p_modele is not null) then
    raise exception 'Modèle indisponible.' using errcode = '22023';
  end if;
  select * into v_dernier from public.encheck_horaire_affectation_version
  where enterprise_id = p_enterprise and employee_id = p_employee and portee = p_portee
    and (p_portee = 'habituel' or effet_le = p_effet)
  order by effet_le desc limit 1;
  if v_dernier.id is distinct from p_version_attendue then
    raise exception 'Cet horaire a changé. Rechargez la fiche.' using errcode = '40001';
  end if;
  if v_dernier.id is not null and (p_portee = 'jour' or v_dernier.effet_le >= p_effet) then
    raise exception 'Une décision existe déjà pour cette période.' using errcode = '23505';
  end if;
  if p_mode = 'general' then
    select * into v_general from public.encheck_horaire_general_version
    where enterprise_id = p_enterprise and effet_le <= p_effet order by effet_le desc limit 1;
    if not found or v_general.modele_id is null then
      raise exception 'Planning général indisponible à cette date.' using errcode = '22023';
    end if;
    v_modele_a_verifier := v_general.modele_id;
  elsif p_mode = 'modele' then
    v_modele_a_verifier := p_modele;
  end if;
  if v_modele_a_verifier is not null then
    perform 1 from public.work_schedules where id = v_modele_a_verifier and enterprise_id = p_enterprise and is_active is true for share;
    if not found then raise exception 'Modèle indisponible.' using errcode = '22023'; end if;
    select * into v_modele from public.encheck_horaire_modele_version
    where enterprise_id = p_enterprise and modele_id = v_modele_a_verifier and effet_le <= p_effet
    order by effet_le desc limit 1;
    if not found or v_modele.etat <> 'horaire' then raise exception 'Modèle indisponible.' using errcode = '22023'; end if;
  end if;
  if p_mode <> 'personnel' then
    if coalesce(p_details, '{}'::jsonb) <> '{}'::jsonb then raise exception 'Détails inattendus.' using errcode = '22023'; end if;
  else
    if jsonb_typeof(p_details) is distinct from 'object'
       or p_details - array['debut','fin','jours','pause','pause_debut','pause_fin','bascule','tolerance_minutes'] <> '{}'::jsonb
       or jsonb_typeof(p_details->'debut') is distinct from 'string'
       or jsonb_typeof(p_details->'fin') is distinct from 'string'
       or jsonb_typeof(p_details->'jours') is distinct from 'array'
       or jsonb_typeof(p_details->'pause') is distinct from 'boolean'
       or (p_details->>'debut') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
       or (p_details->>'fin') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
       or (p_details->>'pause_debut' is not null and (p_details->>'pause_debut') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$')
       or (p_details->>'pause_fin' is not null and (p_details->>'pause_fin') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$')
       or (p_details->>'bascule' is not null and (p_details->>'bascule') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$')
       or (p_details->>'tolerance_minutes' is not null and (p_details->>'tolerance_minutes') !~ '^[0-9]{1,4}$')
       or jsonb_array_length(p_details->'jours') not between 1 and 7
       or exists(select 1 from jsonb_array_elements(p_details->'jours') j where jsonb_typeof(j) <> 'number' or j::text !~ '^[1-7]$')
    then raise exception 'Horaire personnel incomplet.' using errcode = '22023'; end if;
    select array_agg((j::text)::smallint order by (j::text)::smallint) into v_jours from jsonb_array_elements(p_details->'jours') j;
    if cardinality(v_jours) <> (select count(distinct x) from unnest(v_jours) x) then
      raise exception 'Jours de travail invalides.' using errcode = '22023';
    end if;
    if p_portee = 'jour' and not (extract(isodow from p_effet)::smallint = any(v_jours)) then
      raise exception 'Le jour choisi doit faire partie des jours de travail.' using errcode = '22023';
    end if;
    begin
      v_debut := (p_details->>'debut')::time;
      v_fin := (p_details->>'fin')::time;
      v_pause := (p_details->>'pause')::boolean;
      v_pause_debut := nullif(p_details->>'pause_debut','')::time;
      v_pause_fin := nullif(p_details->>'pause_fin','')::time;
      v_bascule := nullif(p_details->>'bascule','')::time;
      v_tolerance := nullif(p_details->>'tolerance_minutes','')::integer;
    exception when invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range then
      raise exception 'Horaire personnel incomplet.' using errcode = '22023';
    end;
    if v_debut is null or v_fin is null or v_debut = v_fin
       or (v_pause and (v_pause_debut is null or v_pause_fin is null or v_pause_debut = v_pause_fin))
       or (not v_pause and (v_pause_debut is not null or v_pause_fin is not null))
       or (v_tolerance is not null and (v_tolerance < 0 or v_tolerance > 1439)) then
      raise exception 'Horaire personnel incomplet.' using errcode = '22023';
    end if;
    if v_pause then
      v_service_secondes := ((extract(epoch from v_fin)::integer - extract(epoch from v_debut)::integer + 86400) % 86400);
      v_pause_offset := ((extract(epoch from v_pause_debut)::integer - extract(epoch from v_debut)::integer + 86400) % 86400);
      v_pause_secondes := ((extract(epoch from v_pause_fin)::integer - extract(epoch from v_pause_debut)::integer + 86400) % 86400);
      if v_pause_offset + v_pause_secondes > v_service_secondes then
        raise exception 'La pause doit se trouver dans les horaires de travail.' using errcode = '22023';
      end if;
    end if;
  end if;
  insert into public.encheck_horaire_affectation_version(
    enterprise_id,employee_id,effet_le,portee,mode,modele_id,debut,fin,jours,pause,pause_debut,pause_fin,bascule,tolerance_minutes,auteur_id
  ) values (p_enterprise,p_employee,p_effet,p_portee,p_mode,p_modele,v_debut,v_fin,v_jours,v_pause,v_pause_debut,v_pause_fin,v_bascule,v_tolerance,v_actor)
  returning id into v_id;
  return jsonb_build_object('id',v_id::text,'effet_le',p_effet,'portee',p_portee);
end $$;
-- Pas d'activation : même authenticated n'a pas le droit d'appeler cette RPC.
revoke all on function public.encheck_horaire_affecter_preparer(uuid,uuid,date,text,text,uuid,jsonb,bigint) from public, anon, authenticated;
commit;
