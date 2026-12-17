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

-- Simulation réservée au futur calcul de paie : badges, pauses, fuseau et
-- versions de planning sont lus dans le même snapshot, pas le barème de paie,
-- les absences, seuils, fériés, taux ou autres données financières. Les
-- valeurs anciennes et sources inconnues restent telles que le lecteur les
-- renvoie. Ce JSON n'est pas un bulletin et ne garantit pas une paie complète.
create function public.encheck_calcul_snapshot_paie_privee(
  p_enterprise uuid, p_employees uuid[], p_du date, p_au date
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public
set row_security = off as $$
declare v_photo jsonb; v_lectures jsonb; v_fuseau text;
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
  select e.timezone into v_fuseau from public.enterprises e where e.id=p_enterprise and e.module_planning is true;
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
  return jsonb_build_object('ok',true,'usage','simulation_hors_paie','du',p_du,'au',p_au,
    'fuseau',v_fuseau,'photographie',v_photo,'personnes',v_lectures,
    'sources_financieres','non_incluses');
end $$;
revoke all on function public.encheck_calcul_snapshot_paie_privee(uuid,uuid[],date,date)
  from public, anon, authenticated;
commit;
