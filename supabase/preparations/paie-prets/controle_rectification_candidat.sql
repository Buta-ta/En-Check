-- Ancien contrôle de rectification inchangée, conservé pour référence.
-- La remise candidate utilise désormais la compensation de rectification.
begin;
create function public.encheck_pret_rectification_inchangee_candidat(p_enterprise uuid,p_employee uuid,p_original uuid,p_details jsonb)
returns void language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare o public.employee_payslips%rowtype; v_source uuid; v_anciens jsonb; v_nouveaux jsonb; v_item jsonb;
  v_avant jsonb; v_apres jsonb; v_count integer; v_montant numeric;
begin
  perform public.encheck_paie_elements_revision(p_enterprise,p_employee);
  select * into o from public.employee_payslips where id=p_original and enterprise_id=p_enterprise and employee_id=p_employee;
  if not found or o.is_rectification is true then raise exception 'Bulletin original de prêt indisponible' using errcode='55000'; end if;
  select r.etablissement_id into v_source from public.encheck_paie_bulletins_remis r where r.payslip_id=p_original;
  v_source:=coalesce(v_source,p_original);
  v_anciens:=o.details#>'{elements_paie_snapshot,recurringDeductions}';
  v_nouveaux:=p_details#>'{elements_paie_snapshot,recurringDeductions}';
  if jsonb_typeof(v_anciens) is distinct from 'array' or jsonb_typeof(v_nouveaux) is distinct from 'array'
    or jsonb_typeof(o.details->'deductions') is distinct from 'array' or jsonb_typeof(p_details->'deductions') is distinct from 'array' then
    raise exception 'Historique du prêt incomplet : rapprochement requis' using errcode='55000';
  end if;
  select coalesce(jsonb_agg(x->>'id' order by x->>'id'),'[]'::jsonb) into v_avant
    from jsonb_array_elements(v_anciens) x where x->>'calculation_type'='remaining';
  select coalesce(jsonb_agg(x->>'id' order by x->>'id'),'[]'::jsonb) into v_apres
    from jsonb_array_elements(v_nouveaux) x where x->>'calculation_type'='remaining';
  if v_avant is distinct from v_apres or exists(select 1 from jsonb_array_elements(v_anciens) x
    where x->>'calculation_type'='remaining' and nullif(x->>'id','') is null)
    or exists(select 1 from jsonb_array_elements(v_anciens) x where x->>'calculation_type'='remaining' group by x->>'id' having count(*)>1) then
    raise exception 'Changement des prêts : rectification à rapprocher' using errcode='55000';
  end if;
  if exists(select 1 from jsonb_array_elements(p_details->'deductions') x join public.employee_deductions d
    on d.id::text=x->>'deduction_id' and d.calculation_type='remaining'
    where x->>'source'='recurring_deduction' and not exists(select 1 from jsonb_array_elements(v_nouveaux) y
      where y->>'calculation_type'='remaining' and y->>'id'=x->>'deduction_id')) then
    raise exception 'Ligne de prêt absente de la photographie' using errcode='55000';
  end if;
  if exists(select 1 from public.encheck_pret_evenements_candidat e where e.source_type='etablissement' and e.source_id=v_source
    and e.enterprise_id=p_enterprise and e.employee_id=p_employee and not exists(select 1 from jsonb_array_elements(v_anciens) x
      where x->>'calculation_type'='remaining' and x->>'id'=e.pret_id::text)) then
    raise exception 'Historique de remboursement incomplet' using errcode='55000';
  end if;
  for v_item in select x from jsonb_array_elements(v_anciens) x where x->>'calculation_type'='remaining' loop
    select count(*) into v_count from jsonb_array_elements(o.details->'deductions') x
      where x->>'source'='recurring_deduction' and x->>'deduction_id'=v_item->>'id';
    if v_count>1 then raise exception 'Retenue originale dupliquée' using errcode='55000'; end if;
    select x into v_avant from jsonb_array_elements(o.details->'deductions') x
      where x->>'source'='recurring_deduction' and x->>'deduction_id'=v_item->>'id';
    select count(*) into v_count from jsonb_array_elements(p_details->'deductions') x
      where x->>'source'='recurring_deduction' and x->>'deduction_id'=v_item->>'id';
    if v_count>1 then raise exception 'Retenue rectifiée dupliquée' using errcode='55000'; end if;
    select x into v_apres from jsonb_array_elements(p_details->'deductions') x
      where x->>'source'='recurring_deduction' and x->>'deduction_id'=v_item->>'id';
    if (v_avant is null) is distinct from (v_apres is null)
      or (v_avant is not null and (jsonb_typeof(v_avant->'amount') is distinct from 'number'
        or v_avant->'amount' is distinct from v_apres->'amount')) then
      raise exception 'Montant du prêt modifié : rectification à rapprocher' using errcode='55000';
    end if;
    v_montant:=coalesce((v_avant->>'amount')::numeric,0);
    if v_montant<0 or (v_montant>0 and not exists(select 1 from public.encheck_pret_evenements_candidat e
      where e.enterprise_id=p_enterprise and e.employee_id=p_employee and e.source_type='etablissement'
        and e.source_id=v_source and e.pret_id::text=v_item->>'id' and e.montant=v_montant)) then
      raise exception 'Remboursement original absent ou incompatible : rapprochement requis' using errcode='55000';
    end if;
  end loop;
end $$;
revoke all on function public.encheck_pret_rectification_inchangee_candidat(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
commit;
