-- PRÉPARATION PRIVÉE, NON DÉPLOYÉE : ne crée aucune autorisation client.
-- Une future enveloppe ne doit pas confondre une lecture RLS filtrée avec une
-- liste complète. `row_security=off` ne contourne pas une politique : si le
-- propriétaire n'est pas autorisé à la contourner, PostgreSQL lève une erreur.
-- L'identité et TOUTES les autorisations ci-dessous sont vérifiées dans la même
-- requête STABLE que les données. Le propriétaire de cette fonction et les
-- véritables politiques/droits devront être revus avant tout GRANT.
begin;
create function public.encheck_photographie_admin_gardee_privee(
  p_enterprise uuid, p_employees uuid[], p_debut timestamptz, p_fin timestamptz
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public
set row_security = off as $$
declare v_photo jsonb;
begin
  if p_enterprise is null or public.current_admin_id() is null
     or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.admin_has_access_to_enterprise(p_enterprise) is not true
     or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
     or (public.encheck_custom_role_id() is not null and
         public.encheck_custom_has_permission('attendance','read',p_enterprise) is not true) then
    raise exception 'Photographie indisponible' using errcode='42501';
  end if;
  -- La fonction interne borne les paramètres, vérifie chaque employé et
  -- détecte les lignes inter-entreprises. Elle est SECURITY INVOKER : ici,
  -- elle hérite du propriétaire et de row_security=off de cette enveloppe.
  v_photo := public.encheck_pointages_pauses_photographie_privee(p_enterprise,p_employees,p_debut,p_fin);
  return v_photo || jsonb_build_object('usage','prototype_interne_non_payable');
end $$;
revoke all on function public.encheck_photographie_admin_gardee_privee(uuid,uuid[],timestamptz,timestamptz)
  from public, anon, authenticated;

-- Simulation réservée au futur calcul de paie : les seuils actuels et les
-- versions de configuration pays disponibles sont observés avec les badges,
-- pauses et horaires dans le même snapshot. Les seuils ne sont pas datés et
-- les premières configurations pays ne prouvent pas le passé. Absences, fériés,
-- données contractuelles et autres sources financières manquent toujours.
-- Ce JSON n'est pas un bulletin et ne garantit pas une paie complète.
create function public.encheck_calcul_snapshot_paie_privee(
  p_enterprise uuid, p_employees uuid[], p_du date, p_au date
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public
set row_security = off as $$
declare v_photo jsonb; v_lectures jsonb; v_fuseau text; v_pays text; v_seuils jsonb; v_versions jsonb;
begin
  if p_enterprise is null or p_du is null or p_au is null or not isfinite(p_du) or not isfinite(p_au)
     or p_au < p_du or p_au - p_du > 30 then
    raise exception 'Calcul indisponible' using errcode='22023';
  end if;
  if public.current_admin_id() is null or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.admin_has_access_to_enterprise(p_enterprise) is not true
     or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
     or (public.encheck_custom_role_id() is not null and
         (public.encheck_custom_has_permission('attendance','read',p_enterprise) is not true
          or public.encheck_custom_has_permission('payroll','read',p_enterprise) is not true)) then
    raise exception 'Calcul indisponible' using errcode='42501';
  end if;
  select e.timezone, e.country_code into v_fuseau, v_pays from public.enterprises e where e.id=p_enterprise and e.module_planning is true;
  if v_fuseau is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=v_fuseau) then
    raise exception 'Calcul indisponible' using errcode='22023';
  end if;
  -- La marge UTC est identique à celle de la prévisualisation actuelle :
  -- une fenêtre de 31 jours devient 50 jours maximum. La photographie interne
  -- vérifie les personnes, les anomalies de périmètre et la limite de volume.
  v_photo := public.encheck_photographie_admin_gardee_privee(p_enterprise,p_employees,
    (p_du-9)::timestamp at time zone 'UTC', (p_au+10)::timestamp at time zone 'UTC');
  select jsonb_agg(jsonb_build_object('employee_id',x.id,'lecture',
    public.encheck_semaine_transition_periode_interne(p_enterprise,x.id,p_du-11,p_au+11)) order by x.ordre)
    into v_lectures from unnest(p_employees) with ordinality x(id,ordre);
  -- Aucune valeur n'est inventée ni réparée ici. Les réglages courants n'ont
  -- pas de date d'effet : maj_le n'atteste pas de leur valeur lors du badge.
  select coalesce(jsonb_agg(jsonb_build_object('cle',r.cle,'valeur',r.valeur,
    'enterprise_id',r.enterprise_id,'maj_le',r.maj_le) order by r.cle,r.enterprise_id nulls first),'[]'::jsonb)
    into v_seuils from public.encheck_reglages_pointage r
    where (r.enterprise_id is null or r.enterprise_id=p_enterprise)
      and r.cle in ('appariement_heures','garde_max_heures','oubli_sortie_heures','seuil_rebond_secondes');
  if jsonb_array_length(v_seuils)>8 then raise exception 'Calcul indisponible' using errcode='22000'; end if;
  -- Les versions pays sont transmises comme observations non certifiées : le
  -- remplissage historique initial à 1970 ne prouve pas la règle d'alors.
  -- Pas de résolution silencieuse ni de choix d'un taux dans cette fonction.
  select coalesce(jsonb_agg(x.obj order by x.effet,x.cree,x.id),'[]'::jsonb) into v_versions from (
    select v.effective_date effet,v.cree_le cree,v.id,jsonb_build_object('id',v.id,'version',v.version,
      'effective_date',v.effective_date,'tax_brackets',v.tax_brackets,'contributions',v.contributions,
      'calculation_rules',v.calculation_rules,'currency',v.currency,'source',v.source,'cree_le',v.cree_le) obj
    from public.encheck_pays_config_versions v where v.country_code=v_pays and v.effective_date<=p_au
    order by v.effective_date,v.cree_le,v.id limit 1001
  ) x;
  if jsonb_array_length(v_versions)>1000 then raise exception 'Calcul indisponible' using errcode='54000'; end if;
  return jsonb_build_object('ok',true,'usage','simulation_hors_paie','du',p_du,'au',p_au,
    'fuseau',v_fuseau,'photographie',v_photo,'personnes',v_lectures,
    'seuils_pointage',jsonb_build_object('etat','configuration_actuelle_non_historisee','lignes',v_seuils),
    'configuration_pays',jsonb_build_object('pays',v_pays,'etat','couverture_passee_non_certifiee','versions',v_versions),
    'sources_financieres','partielles_non_validees');
end $$;
revoke all on function public.encheck_calcul_snapshot_paie_privee(uuid,uuid[],date,date)
  from public, anon, authenticated;
commit;
