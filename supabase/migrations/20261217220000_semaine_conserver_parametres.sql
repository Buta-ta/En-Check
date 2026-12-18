-- La modification des heures personnelles conserve les paramètres datés connus.
-- Cette migration ne donne aucun droit client et n'active aucune entreprise.
begin;
create or replace function public.encheck_semaine_prototype_ecrire(p_enterprise uuid,p_employee uuid,p_effet date,p_portee text,p_mode text,p_jours jsonb,p_attendu bigint,p_modele uuid default null)
returns bigint language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_tz text; v_dernier bigint; v_date date; v_id bigint; v_acteur uuid;
  v_mode_avant text; v_connus boolean; v_bascule time; v_tolerance integer; v_parametres jsonb;
begin
  v_acteur := public.current_admin_id();
  if v_acteur is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise and module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) or p_effet is null or p_effet <= (clock_timestamp() at time zone v_tz)::date then raise exception 'Date future et fuseau valides requis' using errcode='22023'; end if;
  if p_portee not in ('semaine','jour') or p_portee is null or p_mode not in ('general','personnel','herite','modele') or p_mode is null or (p_mode='general') <> (p_employee is null) or (p_portee='jour' and (p_employee is null or p_mode <> 'personnel')) then raise exception 'Portée invalide' using errcode='22023'; end if;
  if p_employee is not null and not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then raise exception 'Personne indisponible' using errcode='42501'; end if;
  if (p_mode in ('herite','modele') and p_jours is not null) or (p_mode not in ('herite','modele') and public.encheck_semaine_valide(p_jours) is not true) or (p_mode='modele') <> (p_modele is not null) then raise exception 'Semaine invalide' using errcode='22023'; end if;
  if p_mode='modele' and (not exists(select 1 from public.work_schedules where id=p_modele and enterprise_id=p_enterprise and is_active is true) or not exists(select 1 from public.encheck_modele_semaine_prototype where enterprise_id=p_enterprise and modele_id=p_modele and effet_le<=p_effet)) then raise exception 'Modèle indisponible à cette date' using errcode='22023'; end if;
  -- Les paramètres peuvent venir de la semaine générale ou d'un modèle.
  -- Empêcher toute nouvelle version de ces sources pendant leur copie et
  -- l'insertion de la semaine personnelle ; un snapshot antérieur au verrou
  -- ne doit pas être utilisé. Les verrous sont pris avant le verrou individuel.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Transaction incompatible' using errcode='55000';
  end if;
  lock table public.encheck_semaine_prototype, public.encheck_modele_semaine_prototype in share row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('semaine:'||p_enterprise::text||':'||coalesce(p_employee::text,'general'),0));
  if p_portee='semaine' then
    select id,effet_le,mode,parametres_connus,bascule,tolerance_minutes into v_dernier,v_date,v_mode_avant,v_connus,v_bascule,v_tolerance from public.encheck_semaine_prototype where enterprise_id=p_enterprise and employee_id is not distinct from p_employee order by effet_le desc,id desc limit 1;
    if v_dernier is distinct from p_attendu then raise exception 'La semaine a changé' using errcode='40001'; end if;
    if v_date is not null and v_date>p_effet then raise exception 'Une décision existe déjà pour cette période' using errcode='23505'; end if;
    -- Modifier les heures ne doit pas effacer la bascule et la tolérance
    -- réellement applicables. Au détachement, figer celles de la source à la
    -- date d'effet ; une source inconnue reste inconnue, même si ses valeurs
    -- SQL seraient NULL. Une future modification du modèle ne modifie pas
    -- cette copie personnelle.
    if p_mode='personnel' and v_mode_avant in ('herite','modele') then
      v_parametres:=public.encheck_semaine_prototype_parametres(p_enterprise,p_employee,p_effet);
      if v_parametres->>'etat'='connu' then
        v_connus:=true;
        v_bascule:=(v_parametres->>'bascule')::time;
        v_tolerance:=(v_parametres->>'tolerance_minutes')::integer;
        v_mode_avant:='personnel';
      end if;
    end if;
    insert into public.encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,modele_id,jours,auteur_id,parametres_connus,bascule,tolerance_minutes)
      values(p_enterprise,p_employee,p_effet,p_mode,p_modele,p_jours,v_acteur,
        case when p_mode in ('general','personnel') and v_mode_avant=p_mode then coalesce(v_connus,false) else false end,
        case when p_mode in ('general','personnel') and v_mode_avant=p_mode and v_connus then v_bascule else null end,
        case when p_mode in ('general','personnel') and v_mode_avant=p_mode and v_connus then v_tolerance else null end) returning id into v_id;
  else
    select id into v_dernier from public.encheck_exception_prototype where enterprise_id=p_enterprise and employee_id=p_employee and jour=p_effet order by id desc limit 1;
    if v_dernier is distinct from p_attendu then raise exception 'L’exception a changé' using errcode='40001'; end if;
    insert into public.encheck_exception_prototype(enterprise_id,employee_id,jour,jours,auteur_id) values(p_enterprise,p_employee,p_effet,p_jours,v_acteur) returning id into v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.encheck_semaine_prototype_ecrire(uuid,uuid,date,text,text,jsonb,bigint,uuid) from public, anon, authenticated;

commit;
