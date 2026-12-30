-- CANDIDAT LOCAL UNIQUEMENT ; à installer après candidat.sql.
-- Lecture exhaustive pour une liste explicite de salariés : refus plutôt que
-- retourner une liste partielle quand un droit ou une fiche est inaccessible.
create function public.encheck_corrections_temps_lire_candidat(p_entreprise uuid,p_debut date,p_fin date,p_employes uuid[])
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_emp uuid; v_result jsonb; v_conflit boolean;
begin
  if public.current_admin_id() is null or p_entreprise is null or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true or public.admin_has_access_to_enterprise(p_entreprise) is not true then
    raise exception 'Accès paie non autorisé.' using errcode='42501';
  end if;
  if p_debut is null or p_fin is null or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or p_employes is null or cardinality(p_employes)<1 or cardinality(p_employes)>2000
    or array_position(p_employes,null) is not null
    or cardinality(p_employes)<>(select count(distinct e) from unnest(p_employes) e) then
    raise exception 'Périmètre invalide.' using errcode='22023';
  end if;
  foreach v_emp in array p_employes loop
    if not exists(select 1 from public.employees e where e.id=v_emp and e.enterprise_id=p_entreprise and e.is_active is true)
      or public.encheck_custom_row_allowed('payroll_bonuses','read',jsonb_build_object('enterprise_id',p_entreprise,'employee_id',v_emp)) is not true
      or public.encheck_custom_row_allowed('payroll_deductions','read',jsonb_build_object('enterprise_id',p_entreprise,'employee_id',v_emp)) is not true then
      raise exception 'Périmètre paie inaccessible.' using errcode='42501';
    end if;
  end loop;
  -- Contrôle des périodes chevauchantes et lecture dans la même instruction :
  -- une insertion concurrente ne peut pas séparer leurs instantanés SQL.
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'lot_id',c.lot_id,'enterprise_id',c.enterprise_id,'employee_id',c.employee_id,
    'period_start',c.period_start,'period_end',c.period_end,'nature',c.nature,'action',c.action,
    'base',c.base,'quantite',c.quantite,'lundi',c.lundi,'palier',c.palier,'motif',c.motif,
    'created_by',c.created_by,'created_at',c.created_at,'source',l.source
  ) order by c.employee_id,c.nature,c.lundi,c.palier,c.id),'[]'::jsonb),
    exists(select 1 from encheck_variables_prive.corrections_temps_candidat autre
      where autre.enterprise_id=p_entreprise and autre.employee_id=any(p_employes)
        and autre.period_start<=p_fin and autre.period_end>=p_debut
        and (autre.period_start,autre.period_end) is distinct from (p_debut,p_fin))
    into v_result,v_conflit
    from (select * from encheck_variables_prive.corrections_temps_candidat c0
      where c0.enterprise_id=p_entreprise and c0.period_start=p_debut and c0.period_end=p_fin and c0.employee_id=any(p_employes)
      order by c0.employee_id,c0.nature,c0.lundi,c0.palier,c0.id limit 2001) c
    join encheck_variables_prive.corrections_lots_candidat l on l.id=c.lot_id and l.enterprise_id=c.enterprise_id;
  if v_conflit then raise exception 'Une vérification préalable est nécessaire pour cette période.' using errcode='55000'; end if;
  if jsonb_array_length(v_result)>2000 then raise exception 'Trop de corrections : lecture refusée.' using errcode='54000'; end if;
  return v_result;
end $$;
revoke all on function public.encheck_corrections_temps_lire_candidat(uuid,date,date,uuid[]) from public,anon,authenticated;
do $role$ begin execute format('grant encheck_variables_executor to %I with set true',current_user); end $role$;
grant create on schema public to encheck_variables_executor;
alter function public.encheck_corrections_temps_lire_candidat(uuid,date,date,uuid[]) owner to encheck_variables_executor;
revoke create on schema public from encheck_variables_executor;
do $role$ begin execute format('grant encheck_variables_executor to %I with set false',current_user); end $role$;
grant execute on function public.encheck_corrections_temps_lire_candidat(uuid,date,date,uuid[]) to authenticated;
