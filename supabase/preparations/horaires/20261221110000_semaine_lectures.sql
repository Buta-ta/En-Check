-- PROTOTYPE ISOLÉ : aucune permission client, aucun branchement applicatif.
-- Les dates antérieures à une décision explicite restent inconnues.
begin;
create function public.encheck_semaine_prototype_periode_interne(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_liste jsonb;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null or p_fin<p_debut or p_fin-p_debut>365 then raise exception 'Période invalide' using errcode='22023'; end if;
  if not exists(select 1 from public.enterprises where id=p_enterprise and module_planning is true) then return jsonb_build_object('etat','desactive'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('jour',p_debut+i,
    'horaire',public.encheck_semaine_prototype_resoudre(p_enterprise,p_employee,p_debut+i),
    'parametres',public.encheck_semaine_prototype_parametres(p_enterprise,p_employee,p_debut+i)) order by i),'[]'::jsonb) into v_liste from generate_series(0,p_fin-p_debut) as i;
  return jsonb_build_object('etat','disponible','jours',v_liste);
end $$;
revoke all on function public.encheck_semaine_prototype_periode_interne(uuid,uuid,date,date) from public, anon, authenticated;

create function public.encheck_semaine_prototype_periode_admin(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true or not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then raise exception 'Planning indisponible' using errcode='42501'; end if;
  return public.encheck_semaine_prototype_periode_interne(p_enterprise,p_employee,p_debut,p_fin);
end $$;
revoke all on function public.encheck_semaine_prototype_periode_admin(uuid,uuid,date,date) from public, anon, authenticated;

create function public.encheck_semaine_prototype_periode_salarie(p_jeton text,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope:=public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_employee:=nullif(v_scope#>>'{employee,id}','')::uuid; v_enterprise:=nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id where e.id=v_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_prototype_periode_interne(v_enterprise,v_employee,p_debut,p_fin) || jsonb_build_object('ok',true);
end $$;
revoke all on function public.encheck_semaine_prototype_periode_salarie(text,date,date) from public, anon, authenticated;

create function public.encheck_semaine_prototype_periode_borne(p_jeton text,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_enterprise uuid;
begin
  v_scope:=public.encheck_borne_scope(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_enterprise:=nullif(v_scope->>'enterprise_id','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id where e.id=p_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_prototype_periode_interne(v_enterprise,p_employee,p_debut,p_fin) || jsonb_build_object('ok',true);
end $$;
revoke all on function public.encheck_semaine_prototype_periode_borne(text,uuid,date,date) from public, anon, authenticated;

-- État complet d'une série pour son éditeur (et non la résolution d'un jour).
-- Renvoie la dernière version même future afin que l'écriture détecte les
-- conflits ; les bigint sont des chaînes pour éviter leur arrondi en JS.
create function public.encheck_semaine_prototype_editeur(p_enterprise uuid,p_employee uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_tz text; v_version public.encheck_semaine_prototype%rowtype;
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  if p_employee is not null and not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise and module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  select * into v_version from public.encheck_semaine_prototype
    where enterprise_id=p_enterprise and employee_id is not distinct from p_employee
    order by effet_le desc,id desc limit 1;
  return jsonb_build_object('date_minimale', greatest((clock_timestamp() at time zone v_tz)::date + 1, coalesce(v_version.effet_le, (clock_timestamp() at time zone v_tz)::date + 1)),
    'version',case when v_version.id is null then null else jsonb_build_object(
      'id',v_version.id::text,'effet_le',v_version.effet_le,'mode',v_version.mode,
      'jours',v_version.jours,'modele_id',v_version.modele_id) end);
end $$;
revoke all on function public.encheck_semaine_prototype_editeur(uuid,uuid) from public, anon, authenticated;

-- Lecture d'une seule exception, y compris son annulation la plus récente.
-- Son identifiant reste nécessaire pour détecter une modification concurrente.
create function public.encheck_exception_prototype_editeur(p_enterprise uuid,p_employee uuid,p_jour date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_tz text; v_version public.encheck_exception_prototype%rowtype;
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
     or not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise and module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) or p_jour is null then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  select * into v_version from public.encheck_exception_prototype
    where enterprise_id=p_enterprise and employee_id=p_employee and jour=p_jour order by id desc limit 1;
  return jsonb_build_object('jour',p_jour,'date_minimale',(clock_timestamp() at time zone v_tz)::date + 1,
    'version',case when v_version.id is null then null else jsonb_build_object(
      'id',v_version.id::text,'supprime',v_version.supprime,'jours',v_version.jours) end);
end $$;
revoke all on function public.encheck_exception_prototype_editeur(uuid,uuid,date) from public, anon, authenticated;
commit;
