-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ ET NON RACCORDÉ AUX CLIENTS.
-- Ce parcours conserve la RLS de l'appelant pour les bulletins. La garde
-- lit seulement le marqueur privé avec les droits de son propriétaire.
-- Il ne produit ni ne valide un calcul de paie et interdit le parcours
-- historique pour toute entreprise autorisée ou déjà basculée.
begin;
create function public.encheck_paie_verrou_historique_prive(p_enterprise uuid)
returns void language plpgsql volatile security definer
set search_path=pg_catalog,public set row_security=off as $$
begin
  if p_enterprise is null or public.current_admin_id() is null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or public.admin_has_access_to_enterprise(p_enterprise) is not true
    or (public.encheck_custom_role_id() is not null and
      (public.encheck_custom_has_permission('payroll','create',p_enterprise) is not true
       or public.encheck_custom_has_permission('payroll','update',p_enterprise) is not true)) then
    raise exception 'Remise indisponible' using errcode='42501';
  end if;
  -- Un snapshot antérieur aux verrous pourrait voir un ancien marqueur.
  if current_setting('transaction_isolation') <> 'read committed'
     or current_setting('session_replication_role') <> 'origin' then
    raise exception 'Transaction de remise incompatible' using errcode='55000';
  end if;
  -- La ligne peut ne pas exister : verrouiller uniquement la ligne ne suffit
  -- pas contre une insertion concurrente. SHARE s'oppose aussi aux insert,
  -- update, delete et truncate du marqueur, jusqu'au commit de l'appelant.
  lock table public.encheck_mode_pause_entreprise in share mode;
  if exists(select 1 from public.encheck_mode_pause_entreprise m
            where m.enterprise_id=p_enterprise
              and (m.bascule_effectuee or m.session_autorisee)) then
    raise exception 'Remise historique interdite après autorisation ou bascule' using errcode='55000';
  end if;
end $$;
revoke all on function public.encheck_paie_verrou_historique_prive(uuid) from public,anon,authenticated;

create function public.encheck_paie_remettre_lot_prive(p_enterprise uuid,p_lot jsonb,p_rectifier boolean)
returns uuid[] language plpgsql volatile security invoker set search_path=pg_catalog,public as $$
declare v_item jsonb; v_ligne public.employee_payslips%rowtype;
  v_original public.employee_payslips%rowtype; v_count integer; v_ids uuid[]:='{}';
begin
  if p_enterprise is null or p_rectifier is null or jsonb_typeof(p_lot) is distinct from 'array'
    or jsonb_array_length(p_lot) not between 1 and 100 then
    raise exception 'Lot invalide' using errcode='22023';
  end if;
  perform public.encheck_paie_verrou_historique_prive(p_enterprise);
  if exists(select 1 from jsonb_array_elements(p_lot) x
    where jsonb_typeof(x) is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(x) k where k <> all(array[
        'enterprise_id','employee_id','period_start','period_end','gross_salary','net_salary',
        'total_earnings','total_deductions','currency','worked_days','worked_hours','overtime_hours',
        'overtime_amount','absence_days','taxable_income','income_tax','employee_contributions',
        'employer_contributions','bonuses_total','deductions_total','details','sent_by','sent_at',
        'rectification_reason']))) then
    raise exception 'Lot invalide' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_lot) x
    group by x->>'employee_id',x->>'period_start',x->>'period_end' having count(*)>1) then
    raise exception 'Doublon dans le lot' using errcode='22023';
  end if;
  -- Un ordre global limite les interblocages entre lots concurrents.
  for v_item in select x from jsonb_array_elements(p_lot) x
    order by x->>'employee_id',x->>'period_start',x->>'period_end' loop
    v_ligne:=jsonb_populate_record(null::public.employee_payslips,v_item);
    if v_ligne.enterprise_id is distinct from p_enterprise or v_ligne.employee_id is null
      or v_ligne.period_start is null or v_ligne.period_end is null
      or v_ligne.period_start>v_ligne.period_end or not isfinite(v_ligne.period_start) or not isfinite(v_ligne.period_end)
      or v_ligne.currency is null or btrim(v_ligne.currency)=''
      or v_ligne.gross_salary is null or v_ligne.net_salary is null
      or v_ligne.gross_salary::text in ('NaN','Infinity','-Infinity')
      or v_ligne.net_salary::text in ('NaN','Infinity','-Infinity')
      or not exists(select 1 from public.employees e where e.id=v_ligne.employee_id and e.enterprise_id=p_enterprise) then
      raise exception 'Bulletin invalide ou salarié inaccessible' using errcode='22023';
    end if;
    -- SELECT et UPDATE restent soumis à la RLS. Un occupant masqué provoquera
    -- un conflit d'unicité à l'insertion : pas de ON CONFLICT qui écrase.
    select * into v_original from public.employee_payslips
      where enterprise_id=p_enterprise and employee_id=v_ligne.employee_id
        and period_start=v_ligne.period_start and period_end=v_ligne.period_end and est_vivant
      for update;
    if found then
      if not p_rectifier then raise exception 'Période déjà occupée' using errcode='23505'; end if;
      if v_original.is_rectification then raise exception 'Rectification déjà présente' using errcode='55000'; end if;
      update public.employee_payslips set est_vivant=false where id=v_original.id and est_vivant;
      get diagnostics v_count = row_count;
      if v_count<>1 then raise exception 'Libération de période refusée' using errcode='42501'; end if;
    else
      v_original:=null;
    end if;
    insert into public.employee_payslips (
      enterprise_id,employee_id,period_start,period_end,gross_salary,net_salary,total_earnings,total_deductions,
      currency,worked_days,worked_hours,overtime_hours,overtime_amount,absence_days,taxable_income,income_tax,
      employee_contributions,employer_contributions,bonuses_total,deductions_total,details,sent_by,sent_at,status,
      is_rectification,original_payslip_id,rectification_reason
    ) values (
      p_enterprise,v_ligne.employee_id,v_ligne.period_start,v_ligne.period_end,v_ligne.gross_salary,v_ligne.net_salary,
      v_ligne.total_earnings,v_ligne.total_deductions,v_ligne.currency,v_ligne.worked_days,v_ligne.worked_hours,
      v_ligne.overtime_hours,v_ligne.overtime_amount,v_ligne.absence_days,v_ligne.taxable_income,v_ligne.income_tax,
      v_ligne.employee_contributions,v_ligne.employer_contributions,v_ligne.bonuses_total,v_ligne.deductions_total,
      v_ligne.details,v_ligne.sent_by,v_ligne.sent_at,'sent',v_original.id is not null,v_original.id,
      case when v_original.id is not null then coalesce(nullif(v_ligne.rectification_reason,''),'Recalcul du bulletin.') else null end
    );
    v_ids:=array_append(v_ids,v_ligne.employee_id);
  end loop;
  return v_ids;
end $$;
revoke all on function public.encheck_paie_remettre_lot_prive(uuid,jsonb,boolean) from public,anon,authenticated;
commit;
