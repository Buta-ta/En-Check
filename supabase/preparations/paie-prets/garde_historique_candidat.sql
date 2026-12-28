-- Préparation locale seulement : remplacement à vérifier contre la vraie définition et ses droits.
begin;
create or replace function public.encheck_paie_elements_maj_revision() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_entreprise uuid; v_employee uuid; v_avant jsonb; v_apres jsonb; v_debut date; v_fin date; v_arret date; v_arret_seul boolean := false; v_reglement boolean := false; v_pret jsonb;
begin
  if tg_table_name in ('employee_allowances','employee_deductions') and tg_op <> 'DELETE'
     and nullif(to_jsonb(new)->>'encheck_arret_date','') is not null
     and nullif(to_jsonb(new)->>'end_date','')::date is distinct from (to_jsonb(new)->>'encheck_arret_date')::date-1 then
    raise exception 'Dates de fin incohérentes : relisez la règle.' using errcode='55000';
  end if;
  if tg_op='UPDATE' and (old.enterprise_id is distinct from new.enterprise_id or old.employee_id is distinct from new.employee_id) then
    raise exception 'Le salarié ou l’entreprise d’un élément de paie ne peut pas être remplacé.' using errcode='55000';
  end if;
  if tg_op='DELETE' then v_entreprise:=old.enterprise_id; v_employee:=old.employee_id;
  else v_entreprise:=new.enterprise_id; v_employee:=new.employee_id; end if;
  if v_entreprise is null or v_employee is null then raise exception 'Périmètre de paie invalide.' using errcode='55000'; end if;
  if current_setting('transaction_isolation') <> 'read committed' or current_setting('session_replication_role') <> 'origin' then
    raise exception 'Transaction de paie incompatible.' using errcode='55000';
  end if;
  -- Une ancienne écriture peut déjà tenir le verrou de ligne : ne pas attendre
  -- ici un verrou consultatif détenu par une RPC qui attendrait cette ligne.
  if not pg_try_advisory_xact_lock(hashtextextended('horaire-exception:'||v_entreprise::text||':'||v_employee::text,0)) then
    raise exception 'Une autre opération de paie est en cours : relisez et réessayez.' using errcode='55000';
  end if;
  if tg_op<>'INSERT' then v_avant:=to_jsonb(old); end if;
  if tg_op<>'DELETE' then v_apres:=to_jsonb(new); end if;
  if tg_table_name='payroll_deductions' and tg_op='UPDATE'
    and (v_avant->>'employee_deduction_id' is distinct from v_apres->>'employee_deduction_id'
      or v_avant->>'encheck_cle_remboursement' is distinct from v_apres->>'encheck_cle_remboursement') then
    raise exception 'Le prêt et la clé d’une retenue ne peuvent pas être remplacés.' using errcode='55000';
  end if;
  if tg_table_name='payroll_deductions' and tg_op='INSERT' and nullif(v_apres->>'employee_deduction_id','') is null and nullif(v_apres->>'encheck_cle_remboursement','') is not null then
    raise exception 'Une clé de remboursement exige un prêt lié.' using errcode='22023';
  end if;
  if tg_table_name='payroll_deductions' and tg_op='INSERT' and nullif(v_apres->>'employee_deduction_id','') is not null then
    if nullif(v_apres->>'encheck_cle_remboursement','') is null then
      raise exception 'Clé de remboursement manquante : relisez avant de réessayer.' using errcode='22023';
    end if;
    select to_jsonb(d) into v_pret from public.employee_deductions d
      where d.id=(v_apres->>'employee_deduction_id')::uuid and d.enterprise_id=v_entreprise and d.employee_id=v_employee for update;
    if v_pret is null or v_pret->>'calculation_type' is distinct from 'remaining'
      or coalesce((v_pret->>'remaining_balance')::numeric,(v_pret->>'total_amount')::numeric) is null
      or nullif(v_apres->>'amount','') is null
      or v_apres->>'amount' in ('NaN','Infinity','-Infinity')
      or (v_apres->>'amount')::numeric <= 0
      or (v_apres->>'amount')::numeric > coalesce((v_pret->>'remaining_balance')::numeric,(v_pret->>'total_amount')::numeric) then
      raise exception 'Prêt ou montant de remboursement invalide : relisez le solde.' using errcode='55000';
    end if;
  end if;
  -- Le trigger historique met à jour le solde après insertion de l'échéance.
  -- Seule sa mise à jour imbriquée correspondant exactement à une retenue de
  -- cette transaction peut traverser la protection des règles historiques.
  if tg_table_name='employee_deductions' and tg_op='UPDATE' and pg_trigger_depth()>1
    and v_avant->>'calculation_type'='remaining'
    and (v_avant - array['remaining_balance','status','is_active','updated_at']) = (v_apres - array['remaining_balance','status','is_active','updated_at']) then
    select exists(select 1 from public.payroll_deductions d
      where d.employee_deduction_id=(v_avant->>'id')::uuid and d.enterprise_id=v_entreprise and d.employee_id=v_employee
        and d.xmin::text=pg_current_xact_id()::text and d.amount>0
        and d.amount<=coalesce((v_avant->>'remaining_balance')::numeric,(v_avant->>'total_amount')::numeric)
        and (v_apres->>'remaining_balance')::numeric=greatest(0,coalesce((v_avant->>'remaining_balance')::numeric,(v_avant->>'total_amount')::numeric)-d.amount)
        and (v_apres->>'status') is not distinct from (case when (v_apres->>'remaining_balance')::numeric<=0 then 'completed' else v_avant->>'status' end)
        and (v_apres->>'is_active')::boolean is not distinct from (case when (v_apres->>'remaining_balance')::numeric<=0 then false else (v_avant->>'is_active')::boolean end)
    ) into v_reglement;
  end if;
  -- Candidat : seule une écriture imbriquée correspondant exactement à un
  -- événement privé inséré dans la transaction peut franchir la protection.
  if not v_reglement and tg_table_name='employee_deductions' and tg_op='UPDATE' and pg_trigger_depth()>1
    and v_avant->>'calculation_type'='remaining'
    and (v_avant - array['remaining_balance','status','is_active','updated_at']) = (v_apres - array['remaining_balance','status','is_active','updated_at']) then
    select exists(select 1 from public.encheck_pret_evenements_candidat e
      where e.pret_id=(v_avant->>'id')::uuid and e.enterprise_id=v_entreprise and e.employee_id=v_employee
        and pg_xact_status((e.xmin::text)::xid8)='in progress'
        and e.solde_avant=(v_avant->>'remaining_balance')::numeric
        and e.solde_apres=(v_apres->>'remaining_balance')::numeric
        and (v_apres->>'status') is not distinct from
          (case when e.solde_apres=0 then 'completed' when v_avant->>'status'='completed' then 'active' else v_avant->>'status' end)
        and (v_apres->>'is_active')::boolean is not distinct from
          (case when e.solde_apres=0 then false when v_avant->>'status'='completed' then true else (v_avant->>'is_active')::boolean end)
    ) into v_reglement;
  end if;
  if tg_table_name='payroll_deductions' and tg_op<>'INSERT' and nullif(v_avant->>'employee_deduction_id','') is not null then
    raise exception 'Retenue liée à un prêt : vérifiez le solde avant correction.' using errcode='55000';
  end if;
  if tg_table_name in ('employee_allowances','employee_deductions') and tg_op='UPDATE' then
    v_arret:=nullif(v_apres->>'encheck_arret_date','')::date;
    v_arret_seul:=v_arret is not null
      and v_arret >= (date_trunc('month',current_date)+interval '1 month')::date
      and v_arret > nullif(v_avant->>'start_date','')::date
      and (nullif(v_avant->>'end_date','') is null or v_arret <= (v_avant->>'end_date')::date)
      and (v_avant - array['end_date','encheck_arret_date','updated_at']) = (v_apres - array['end_date','encheck_arret_date','updated_at']);
  end if;
  if v_reglement then
    null; -- solde modifié uniquement par l’échéance vérifiée ci-dessus
  elsif v_arret_seul then
    if public.encheck_custom_row_allowed(tg_table_name,'delete',v_avant) is not true then
      raise exception 'Arrêt non autorisé.' using errcode='42501';
    end if;
    if public.encheck_paie_elements_periode_protegee(v_entreprise,v_employee,v_arret,nullif(v_avant->>'end_date','')::date) then
      raise exception 'Un bulletin ou une protection couvre la période après l’arrêt demandé.' using errcode='55000';
    end if;
  else
    for v_debut,v_fin in
      select nullif(j->>case when tg_table_name in ('employee_allowances','employee_deductions') then 'start_date' else 'period_start' end,'')::date,
             nullif(j->>case when tg_table_name in ('employee_allowances','employee_deductions') then 'end_date' else 'period_end' end,'')::date
      from (values(v_avant),(v_apres)) x(j) where j is not null
    loop
      if v_debut is null or (tg_table_name in ('payroll_bonuses','payroll_deductions') and v_fin is null) or (v_fin is not null and v_fin<v_debut) then raise exception 'Période de paie invalide.' using errcode='55000'; end if;
      if public.encheck_paie_elements_periode_protegee(v_entreprise,v_employee,v_debut,v_fin) then
        raise exception 'Un bulletin ou une protection couvre cette période : utilisez le parcours de correction.' using errcode='55000';
      end if;
    end loop;
  end if;
  insert into public.encheck_paie_elements_revisions(enterprise_id,employee_id,revision) values(v_entreprise,v_employee,1)
    on conflict(enterprise_id,employee_id) do update set revision=public.encheck_paie_elements_revisions.revision+1;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function public.encheck_paie_elements_maj_revision() from public,anon,authenticated;
commit;
