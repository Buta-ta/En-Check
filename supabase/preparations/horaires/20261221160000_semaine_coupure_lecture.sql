-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ : choisit une source, sans essayer de
-- reconstituer le passé ni lire les tables courantes en remplacement.
-- Aucun client ne peut l'appeler ; l'intégration des lecteurs reste à faire.
begin;
create function public.encheck_semaine_source_prototype(p_enterprise uuid,p_employee uuid,p_jour date)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_effet date;
begin
  if p_enterprise is null or p_employee is null or p_jour is null
     or not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then
    return jsonb_build_object('systeme','indisponible');
  end if;
  select effet_le into v_effet from public.encheck_semaine_transition_prototype where enterprise_id=p_enterprise;
  if not found or p_jour < v_effet then
    -- Un ancien lecteur autorisé reste responsable du résultat historique.
    -- Ce drapeau ne signifie ni que ce passé est connu, ni qu'il est immuable.
    return jsonb_build_object('systeme','ancien');
  end if;
  return jsonb_build_object('systeme','versionne',
    'horaire',public.encheck_semaine_prototype_resoudre(p_enterprise,p_employee,p_jour),
    'parametres',public.encheck_semaine_prototype_parametres(p_enterprise,p_employee,p_jour));
end $$;
revoke all on function public.encheck_semaine_source_prototype(uuid,uuid,date) from public, anon, authenticated;

-- Période mixte, routée côté serveur. « ancien » ne contient volontairement
-- aucune valeur d'horaire et ne prouve pas que les anciens calculs soient figés.
create function public.encheck_semaine_transition_periode_interne(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_liste jsonb;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null or p_fin<p_debut or p_fin-p_debut>365 then raise exception 'Période invalide' using errcode='22023'; end if;
  if not exists(select 1 from public.enterprises where id=p_enterprise and module_planning is true) then return jsonb_build_object('etat','desactive'); end if;
  select jsonb_agg(jsonb_build_object('jour',p_debut+i,'lecture',public.encheck_semaine_source_prototype(p_enterprise,p_employee,p_debut+i)) order by i)
    into v_liste from generate_series(0,p_fin-p_debut) i;
  return jsonb_build_object('etat','disponible','jours',v_liste);
end $$;
revoke all on function public.encheck_semaine_transition_periode_interne(uuid,uuid,date,date) from public, anon, authenticated;

create function public.encheck_semaine_transition_periode_admin(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true or not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then raise exception 'Planning indisponible' using errcode='42501'; end if;
  return public.encheck_semaine_transition_periode_interne(p_enterprise,p_employee,p_debut,p_fin);
end $$;
revoke all on function public.encheck_semaine_transition_periode_admin(uuid,uuid,date,date) from public, anon, authenticated;

-- Une grille peut comprendre de nombreuses personnes. L'ensemble est borné
-- et atomique : aucun résultat partiel si une personne sort du périmètre.
create function public.encheck_semaine_transition_grille_admin(p_enterprise uuid,p_employees uuid[],p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_liste jsonb;
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true then raise exception 'Planning indisponible' using errcode='42501'; end if;
  if p_employees is null or coalesce(array_ndims(p_employees),1)<>1 or cardinality(p_employees)<1 or cardinality(p_employees)>100
     or p_debut is null or p_fin is null or p_fin<p_debut or p_fin-p_debut>61
     or exists(select 1 from unnest(p_employees) x where x is null)
     or (select count(distinct x) from unnest(p_employees) x)<>cardinality(p_employees) then
    raise exception 'Période ou personnes invalides' using errcode='22023';
  end if;
  if exists(select 1 from unnest(p_employees) x where not exists(select 1 from public.employees e where e.id=x and e.enterprise_id=p_enterprise and e.is_active is true)) then raise exception 'Planning indisponible' using errcode='42501'; end if;
  select jsonb_agg(jsonb_build_object('employee_id',x.id,'lecture',public.encheck_semaine_transition_periode_interne(p_enterprise,x.id,p_debut,p_fin)) order by x.ordre)
    into v_liste from unnest(p_employees) with ordinality x(id,ordre);
  return jsonb_build_object('personnes',v_liste);
end $$;
revoke all on function public.encheck_semaine_transition_grille_admin(uuid,uuid[],date,date) from public, anon, authenticated;

create function public.encheck_semaine_transition_periode_salarie(p_jeton text,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope:=public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_employee:=nullif(v_scope#>>'{employee,id}','')::uuid; v_enterprise:=nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id where e.id=v_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_transition_periode_interne(v_enterprise,v_employee,p_debut,p_fin) || jsonb_build_object('ok',true);
end $$;
revoke all on function public.encheck_semaine_transition_periode_salarie(text,date,date) from public, anon, authenticated;

create function public.encheck_semaine_transition_periode_borne(p_jeton text,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_enterprise uuid;
begin
  v_scope:=public.encheck_borne_scope(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_enterprise:=nullif(v_scope->>'enterprise_id','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id where e.id=p_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_transition_periode_interne(v_enterprise,p_employee,p_debut,p_fin) || jsonb_build_object('ok',true);
end $$;
revoke all on function public.encheck_semaine_transition_periode_borne(text,uuid,date,date) from public, anon, authenticated;
commit;
