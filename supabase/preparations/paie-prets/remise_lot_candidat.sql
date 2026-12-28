-- Candidat isolé : utilise le brut calculé par le client, sans vérification
-- indépendante de ce brut. Rectifications compensées dans la transaction.
-- Non raccordé aux parcours réels, non déployable en l'état.
begin;
create function public.encheck_paie_remettre_lot_pret_candidat_v1(
  p_enterprise uuid,p_request uuid,p_lot jsonb,p_rectifier boolean
) returns uuid[] language plpgsql volatile security definer
set search_path=pg_catalog,public as $$
declare
  v_item jsonb;
  v_ligne public.employee_payslips%rowtype;
  v_original public.employee_payslips%rowtype;
  v_count integer;
  v_ids uuid[]:='{}';
  v_fingerprint text;
  v_rejeu jsonb;
  v_nouveau uuid;
  v_avec_prets boolean;
begin
  if p_enterprise is null or p_request is null or p_rectifier is null
    or jsonb_typeof(p_lot) is distinct from 'array'
    or jsonb_array_length(p_lot) not between 1 and 100 then
    raise exception 'Lot invalide' using errcode='22023';
  end if;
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
    group by x->>'employee_id' having count(*)>1) then
    raise exception 'Doublon dans le lot' using errcode='22023';
  end if;

  perform public.encheck_paie_verrou_historique_prive(p_enterprise);
  -- Même request_id sérialisé : deux réponses réseau simultanées ne peuvent
  -- pas transformer un seul envoi en deux bulletins.
  perform pg_advisory_xact_lock(hashtextextended(
    'paie-remise:'||p_enterprise::text||':'||public.current_admin_id()::text||':'||p_request::text,0));
  v_fingerprint:=md5(p_lot::text||':'||p_rectifier::text);
  v_rejeu:=public.encheck_paie_remise_requete_lire_prive(p_enterprise,p_request);
  if v_rejeu is not null then
    if v_rejeu->>'empreinte' is distinct from v_fingerprint
      or jsonb_typeof(v_rejeu->'employee_ids') is distinct from 'array'
      or jsonb_array_length(v_rejeu->'employee_ids') not between 1 and 100 then
      raise exception 'Cette demande de remise a déjà été utilisée avec un autre contenu.' using errcode='23505';
    end if;
    select coalesce(array_agg(x.valeur::uuid order by x.ordinalite),'{}'::uuid[])
      into v_ids
      from jsonb_array_elements_text(v_rejeu->'employee_ids') with ordinality as x(valeur,ordinalite);
    return v_ids;
  end if;

  -- Avant tout verrou de bulletin ou de prêt, sérialiser tous les salariés du
  -- lot dans un ordre stable pour éviter une inversion entre deux parcours.
  for v_item in select x from jsonb_array_elements(p_lot) x order by x->>'employee_id' loop
    if nullif(v_item->>'employee_id','') is null then raise exception 'Salarié manquant' using errcode='22023'; end if;
    perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||(v_item->>'employee_id')::uuid::text,0));
  end loop;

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
    -- Le helper privé lit les prêts sans laisser un filtrage RLS masquer un prêt.
    v_avec_prets:=public.encheck_pret_controle_remise_candidat(p_enterprise,v_ligne.employee_id,
      v_ligne.period_start,v_ligne.period_end,v_original.id,v_ligne.details);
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
    ) returning id into v_nouveau;
    if v_avec_prets and v_original.id is null then
      perform public.encheck_pret_etablissement_candidat(p_enterprise,v_ligne.employee_id,v_nouveau,
        v_ligne.period_start,v_ligne.period_end,public.encheck_pret_brut_client_candidat(v_ligne.details,v_ligne.gross_salary),
        v_ligne.details->'deductions',v_ligne.details#>'{elements_paie_snapshot,recurringDeductions}');
    elsif v_avec_prets then
      perform public.encheck_pret_rectification_bulletin_candidat(p_enterprise,v_ligne.employee_id,v_original.id,v_nouveau,
        public.encheck_pret_brut_client_candidat(v_ligne.details,v_ligne.gross_salary));
    end if;
    v_ids:=array_append(v_ids,v_ligne.employee_id);
  end loop;

  perform public.encheck_paie_remise_requete_ecrire_prive(
    p_enterprise,p_request,v_fingerprint,v_ids);
  return v_ids;
end $$;
revoke all on function public.encheck_paie_remettre_lot_pret_candidat_v1(uuid,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.encheck_pret_controle_remise_candidat(uuid,uuid,date,date,uuid,jsonb) to encheck_paie_rpc_executor;
grant execute on function public.encheck_pret_brut_client_candidat(jsonb,numeric) to encheck_paie_rpc_executor;
grant execute on function public.encheck_pret_etablissement_candidat(uuid,uuid,uuid,date,date,numeric,jsonb,jsonb) to encheck_paie_rpc_executor;
grant execute on function public.encheck_pret_rectification_bulletin_candidat(uuid,uuid,uuid,uuid,numeric) to encheck_paie_rpc_executor;
alter function public.encheck_paie_remettre_lot_pret_candidat_v1(uuid,uuid,jsonb,boolean) owner to encheck_paie_rpc_executor;
grant execute on function public.encheck_paie_remettre_lot_pret_candidat_v1(uuid,uuid,jsonb,boolean) to authenticated;
commit;
