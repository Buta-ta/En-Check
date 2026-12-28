-- Préparation locale uniquement, appelée par la RPC de remise candidate.
begin;
create function public.encheck_pret_controle_remise_candidat(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,p_original uuid,p_details jsonb)
returns boolean language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare v_present boolean; v_revision bigint; v_source uuid;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin then
    raise exception 'Contrôle des prêts indisponible' using errcode='22023';
  end if;
  -- Cette fonction est privée mais ne doit pas dépendre de la seule confiance
  -- envers son appelant pour le contexte d'entreprise et de session.
  v_revision:=public.encheck_paie_elements_revision(p_enterprise,p_employee);
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  -- Lire la révision après verrouillage, pas avant.
  v_revision:=public.encheck_paie_elements_revision(p_enterprise,p_employee);
  if p_original is not null then
    -- Les anciens bulletins n'ont jamais débité automatiquement les prêts.
    -- Ne pas inventer de compensation pour un événement qui n'existe pas.
    select etablissement_id into v_source from public.encheck_paie_bulletins_remis where payslip_id=p_original;
    v_source:=coalesce(v_source,p_original);
    return exists(select 1 from public.encheck_pret_etablissement_rejeu_candidat r
      where r.etablissement_id=v_source and r.enterprise_id=p_enterprise and r.employee_id=p_employee
        and r.period_start=p_debut and r.period_end=p_fin);
  end if;
  select exists(select 1 from public.employee_deductions d
    where d.enterprise_id=p_enterprise and d.employee_id=p_employee and d.calculation_type='remaining'
      and d.is_active is true and d.status='active' and d.start_date<=p_fin and (d.end_date is null or d.end_date>=p_debut))
    or exists(select 1 from public.encheck_pret_evenements_candidat e
      where e.enterprise_id=p_enterprise and e.employee_id=p_employee and e.period_start<=p_fin and e.period_end>=p_debut)
    or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_details#>'{elements_paie_snapshot,recurringDeductions}')='array'
      then p_details#>'{elements_paie_snapshot,recurringDeductions}' else '[]'::jsonb end) x where x->>'calculation_type'='remaining')
    into v_present;
  if v_present then
    if jsonb_typeof(p_details->'elements_paie_revision') is distinct from 'number'
      or p_details->'elements_paie_revision' is distinct from to_jsonb(v_revision) then
      raise exception 'Les éléments de paie ont changé : recalculez' using errcode='55000';
    end if;
  end if;
  return v_present;
end $$;
revoke all on function public.encheck_pret_controle_remise_candidat(uuid,uuid,date,date,uuid,jsonb) from public,anon,authenticated;
commit;
