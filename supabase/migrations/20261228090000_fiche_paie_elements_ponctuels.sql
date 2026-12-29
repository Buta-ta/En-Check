-- Correction limitée aux éléments ponctuels d'une période sans bulletin ni
-- protection. Les règles récurrentes et les prêts ne passent pas ici.
begin;
-- Date d'arrêt exclusive : permet de détecter une paie à cheval sur la
-- frontière plutôt que d'appliquer une règle mensuelle deux fois.
alter table public.employee_allowances add column encheck_arret_date date;
alter table public.employee_deductions add column encheck_arret_date date;
-- Une clé stable identifie la même tentative, sans interdire plusieurs remboursements distincts sur une période.
alter table public.payroll_deductions add column encheck_cle_remboursement uuid;
create unique index encheck_paie_remboursement_cle_unique on public.payroll_deductions(encheck_cle_remboursement) where encheck_cle_remboursement is not null;
create table public.encheck_paie_elements_revisions (
  enterprise_id uuid not null, employee_id uuid not null,
  revision bigint not null default 0 check (revision >= 0),
  primary key (enterprise_id, employee_id)
);
alter table public.encheck_paie_elements_revisions enable row level security;
revoke all on public.encheck_paie_elements_revisions from public, anon, authenticated;
create table public.encheck_paie_elements_journal (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null, employee_id uuid not null,
  acteur uuid not null, nature text not null, action text not null,
  avant jsonb not null, apres jsonb, cree_le timestamptz not null default clock_timestamp()
);
alter table public.encheck_paie_elements_journal enable row level security;
revoke all on public.encheck_paie_elements_journal from public, anon, authenticated;

create function public.encheck_paie_elements_autorise(p_entreprise uuid, p_employee uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select public.current_admin_id() is not null
   and public.encheck_admin_channel_allowed() is true
   and public.encheck_mfa_access_allowed() is true
   and public.admin_has_access_to_enterprise(p_entreprise) is true
   and exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_entreprise)
$$;
revoke all on function public.encheck_paie_elements_autorise(uuid,uuid) from public,anon,authenticated;

create function public.encheck_paie_elements_revision(p_entreprise uuid, p_employee uuid)
returns bigint language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v bigint;
begin
  if public.encheck_paie_elements_autorise(p_entreprise,p_employee) is not true
    or (public.encheck_custom_role_id() is not null and public.encheck_custom_has_permission('payroll','read',p_entreprise) is not true) then
    raise exception 'Éléments de paie indisponibles.' using errcode='42501';
  end if;
  select revision into v from public.encheck_paie_elements_revisions where enterprise_id=p_entreprise and employee_id=p_employee;
  return coalesce(v,0);
end $$;
revoke all on function public.encheck_paie_elements_revision(uuid,uuid) from public,anon;
grant execute on function public.encheck_paie_elements_revision(uuid,uuid) to authenticated;

create function public.encheck_paie_element_ponctuel_modifier(
  p_entreprise uuid, p_employee uuid, p_nature text, p_action text,
  p_observe jsonb, p_nom text default null, p_montant numeric default null, p_motif text default null
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare v_avant jsonb; v_apres jsonb; v_table text; v_id uuid; v_debut date; v_fin date; v_revision bigint;
begin
  if public.encheck_paie_elements_autorise(p_entreprise,p_employee) is not true then raise exception 'Accès refusé.' using errcode='42501'; end if;
  if p_nature is null or p_action is null or p_nature not in ('prime','retenue') or p_action not in ('modifier','supprimer') or jsonb_typeof(p_observe) is distinct from 'object' then raise exception 'Action invalide.' using errcode='22023'; end if;
  v_table := case p_nature when 'prime' then 'payroll_bonuses' else 'payroll_deductions' end;
  if p_action='modifier' and (p_nom is null or length(btrim(p_nom)) not between 1 and 200 or p_montant is null or p_montant <= 0 or p_montant::text in ('NaN','Infinity','-Infinity') or length(coalesce(p_motif,'')) > 1000) then raise exception 'Libellé ou montant invalide.' using errcode='22023'; end if;
  begin v_id := (p_observe->>'id')::uuid; exception when others then raise exception 'Élément invalide.' using errcode='22023'; end;
  if current_setting('transaction_isolation') <> 'read committed' or current_setting('session_replication_role') <> 'origin' then
    raise exception 'Transaction de paie incompatible.' using errcode='55000';
  end if;
  -- Même verrou que l'établissement de paie : l'ordre des deux transactions est stable.
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_entreprise::text||':'||p_employee::text,0));
  if p_nature='prime' then
    select to_jsonb(t) into v_avant from public.payroll_bonuses t where t.id=v_id and t.enterprise_id=p_entreprise and t.employee_id=p_employee for update;
  else
    select to_jsonb(t) into v_avant from public.payroll_deductions t where t.id=v_id and t.enterprise_id=p_entreprise and t.employee_id=p_employee for update;
  end if;
  if v_avant is null or v_avant is distinct from p_observe
    or public.encheck_custom_row_allowed(v_table,'read',v_avant) is not true
    or public.encheck_custom_row_allowed(v_table,case p_action when 'modifier' then 'update' else 'delete' end,v_avant) is not true then
    raise exception 'Élément modifié, inaccessible ou non autorisé. Relisez la fiche.' using errcode='55000';
  end if;
  if p_nature='retenue' and nullif(v_avant->>'employee_deduction_id','') is not null then
    raise exception 'Cette retenue est liée à un prêt : vérifiez son solde dans Paie avant toute correction.' using errcode='55000';
  end if;
  v_debut := (v_avant->>'period_start')::date; v_fin := (v_avant->>'period_end')::date;
  if v_debut is null or v_fin is null or v_debut>v_fin then raise exception 'Période invalide.' using errcode='55000'; end if;
  if exists(select 1 from public.encheck_planning_bulletin_periodes b where b.enterprise_id=p_entreprise and b.employee_id=p_employee and b.period_start<=v_fin and b.period_end>=v_debut)
     or exists(select 1 from public.employee_payslips b where b.enterprise_id=p_entreprise and b.employee_id=p_employee and b.period_start<=v_fin and b.period_end>=v_debut)
     or exists(select 1 from public.encheck_paie_bulletins_etablis b where b.enterprise_id=p_entreprise and b.employee_id=p_employee and b.period_start<=v_fin and b.period_end>=v_debut) then
    raise exception 'Un bulletin ou une protection couvre cette période : utilisez le parcours de correction.' using errcode='55000';
  end if;
  if p_action='modifier' then
    v_apres := v_avant || jsonb_build_object('name',btrim(p_nom),'amount',p_montant,'reason',nullif(btrim(p_motif),''));
    if public.encheck_custom_row_allowed(v_table,'update',v_apres) is not true then raise exception 'Modification non autorisée.' using errcode='42501'; end if;
    if p_nature='prime' then
      update public.payroll_bonuses set name=btrim(p_nom), amount=p_montant, reason=nullif(btrim(p_motif),''), updated_at=clock_timestamp() where id=v_id;
      select to_jsonb(t) into v_apres from public.payroll_bonuses t where t.id=v_id;
    else
      update public.payroll_deductions set name=btrim(p_nom), amount=p_montant, reason=nullif(btrim(p_motif),'') where id=v_id;
      select to_jsonb(t) into v_apres from public.payroll_deductions t where t.id=v_id;
    end if;
  else
    if p_nature='prime' then delete from public.payroll_bonuses where id=v_id; else delete from public.payroll_deductions where id=v_id; end if;
  end if;
  insert into public.encheck_paie_elements_journal(enterprise_id,employee_id,acteur,nature,action,avant,apres)
    values(p_entreprise,p_employee,public.current_admin_id(),p_nature,p_action,v_avant,v_apres);
  select revision into strict v_revision from public.encheck_paie_elements_revisions where enterprise_id=p_entreprise and employee_id=p_employee;
  return jsonb_build_object('enregistre',true,'id',v_id,'revision',v_revision,'action',p_action);
end $$;
revoke all on function public.encheck_paie_element_ponctuel_modifier(uuid,uuid,text,text,jsonb,text,numeric,text) from public,anon;
grant execute on function public.encheck_paie_element_ponctuel_modifier(uuid,uuid,text,text,jsonb,text,numeric,text) to authenticated;

-- Les écritures héritées restent soumises aux mêmes protections temporelles.
create function public.encheck_paie_elements_periode_protegee(p_ent uuid, p_emp uuid, p_debut date, p_fin date)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select exists(select 1 from public.encheck_planning_bulletin_periodes b where b.enterprise_id=p_ent and b.employee_id=p_emp and b.period_end>=p_debut and (p_fin is null or b.period_start<=p_fin))
      or exists(select 1 from public.employee_payslips b where b.enterprise_id=p_ent and b.employee_id=p_emp and b.period_end>=p_debut and (p_fin is null or b.period_start<=p_fin))
      or exists(select 1 from public.encheck_paie_bulletins_etablis b where b.enterprise_id=p_ent and b.employee_id=p_emp and b.period_end>=p_debut and (p_fin is null or b.period_start<=p_fin))
$$;
revoke all on function public.encheck_paie_elements_periode_protegee(uuid,uuid,date,date) from public,anon,authenticated;

-- Tous les chemins d'écriture existants invalident les aperçus, pas seulement
-- le nouveau formulaire. Le même verrou sérialise écriture et établissement.
create function public.encheck_paie_elements_maj_revision() returns trigger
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
create trigger encheck_paie_elements_revision_avant before insert or update or delete on public.employee_allowances for each row execute function public.encheck_paie_elements_maj_revision();
create trigger encheck_paie_elements_revision_avant before insert or update or delete on public.employee_deductions for each row execute function public.encheck_paie_elements_maj_revision();
create trigger encheck_paie_elements_revision_avant before insert or update or delete on public.payroll_bonuses for each row execute function public.encheck_paie_elements_maj_revision();
create trigger encheck_paie_elements_revision_avant before insert or update or delete on public.payroll_deductions for each row execute function public.encheck_paie_elements_maj_revision();

-- Modification limitée aux règles qui n'ont encore servi à aucune période
-- protégée. Une désactivation conserve la ligne et ne solde jamais un prêt.
create function public.encheck_paie_regle_recurrente_modifier(
  p_entreprise uuid, p_employee uuid, p_nature text, p_action text,
  p_observe jsonb, p_montant numeric default null
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare v_avant jsonb; v_apres jsonb; v_table text; v_id uuid; v_debut date; v_fin date; v_revision bigint;
begin
  if public.encheck_paie_elements_autorise(p_entreprise,p_employee) is not true then raise exception 'Accès refusé.' using errcode='42501'; end if;
  if p_nature is null or p_action is null or p_nature not in ('prime','retenue') or p_action not in ('modifier','desactiver') or jsonb_typeof(p_observe) is distinct from 'object' then raise exception 'Action invalide.' using errcode='22023'; end if;
  if p_action='modifier' and (p_montant is null or p_montant <= 0 or p_montant::text in ('NaN','Infinity','-Infinity')) then raise exception 'Montant invalide.' using errcode='22023'; end if;
  begin v_id:=(p_observe->>'id')::uuid; exception when others then raise exception 'Élément invalide.' using errcode='22023'; end;
  if current_setting('transaction_isolation') <> 'read committed' or current_setting('session_replication_role') <> 'origin' then raise exception 'Transaction de paie incompatible.' using errcode='55000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_entreprise::text||':'||p_employee::text,0));
  if p_nature='prime' then
    v_table:='employee_allowances';
    select to_jsonb(t) into v_avant from public.employee_allowances t where t.id=v_id and t.enterprise_id=p_entreprise and t.employee_id=p_employee for update;
  else
    v_table:='employee_deductions';
    select to_jsonb(t) into v_avant from public.employee_deductions t where t.id=v_id and t.enterprise_id=p_entreprise and t.employee_id=p_employee for update;
  end if;
  if v_avant is null or v_avant is distinct from p_observe
    or public.encheck_custom_row_allowed(v_table,'read',v_avant) is not true
    or public.encheck_custom_row_allowed(v_table,'update',v_avant) is not true then
    raise exception 'Règle modifiée, inaccessible ou non autorisée. Relisez la fiche.' using errcode='55000';
  end if;
  if p_action='desactiver' and public.encheck_custom_row_allowed(v_table,'delete',v_avant) is not true then
    raise exception 'Désactivation non autorisée.' using errcode='42501';
  end if;
  if v_avant->>'is_active' is distinct from 'true' then raise exception 'Cette règle n’est plus active.' using errcode='55000'; end if;
  if p_nature='retenue' and v_avant->>'calculation_type'='remaining'
    and (p_action='desactiver' or coalesce((v_avant->>'remaining_balance')::numeric,0)<=0) then
    raise exception 'Un prêt ne peut pas être supprimé ou modifié sans vérifier son solde.' using errcode='55000';
  end if;
  v_debut:=nullif(v_avant->>'start_date','')::date; v_fin:=nullif(v_avant->>'end_date','')::date;
  if v_debut is null or (v_fin is not null and v_fin<v_debut) then raise exception 'Dates de la règle invalides.' using errcode='55000'; end if;
  if exists(select 1 from public.encheck_planning_bulletin_periodes b where b.enterprise_id=p_entreprise and b.employee_id=p_employee and b.period_end>=v_debut and (v_fin is null or b.period_start<=v_fin))
    or exists(select 1 from public.employee_payslips b where b.enterprise_id=p_entreprise and b.employee_id=p_employee and b.period_end>=v_debut and (v_fin is null or b.period_start<=v_fin))
    or exists(select 1 from public.encheck_paie_bulletins_etablis b where b.enterprise_id=p_entreprise and b.employee_id=p_employee and b.period_end>=v_debut and (v_fin is null or b.period_start<=v_fin)) then
    raise exception 'Une période couverte possède déjà un bulletin ou une protection : ne modifiez pas la règle historique.' using errcode='55000';
  end if;
  if p_action='desactiver' then
    v_apres:=v_avant || jsonb_build_object('is_active',false);
  elsif p_nature='prime' and v_avant->>'calculation_type'='percentage' then
    v_apres:=v_avant || jsonb_build_object('percentage',p_montant);
  elsif p_nature='prime' then
    v_apres:=v_avant || jsonb_build_object('amount',p_montant);
  else
    v_apres:=v_avant || jsonb_build_object('monthly_amount',p_montant);
  end if;
  if public.encheck_custom_row_allowed(v_table,'update',v_apres) is not true then raise exception 'Modification non autorisée.' using errcode='42501'; end if;
  if p_nature='prime' then
    update public.employee_allowances set
      is_active=case when p_action='desactiver' then false else is_active end,
      percentage=case when p_action='modifier' and calculation_type='percentage' then p_montant else percentage end,
      amount=case when p_action='modifier' and coalesce(calculation_type,'fixed')<>'percentage' then p_montant else amount end,
      updated_at=clock_timestamp() where id=v_id;
    select to_jsonb(t) into v_apres from public.employee_allowances t where t.id=v_id;
  else
    update public.employee_deductions set
      is_active=case when p_action='desactiver' then false else is_active end,
      monthly_amount=case when p_action='modifier' then p_montant else monthly_amount end,
      updated_at=clock_timestamp() where id=v_id;
    select to_jsonb(t) into v_apres from public.employee_deductions t where t.id=v_id;
  end if;
  insert into public.encheck_paie_elements_journal(enterprise_id,employee_id,acteur,nature,action,avant,apres)
    values(p_entreprise,p_employee,public.current_admin_id(),'recurrente_'||p_nature,p_action,v_avant,v_apres);
  select revision into strict v_revision from public.encheck_paie_elements_revisions where enterprise_id=p_entreprise and employee_id=p_employee;
  return jsonb_build_object('enregistre',true,'id',v_id,'revision',v_revision,'action',p_action);
end $$;
revoke all on function public.encheck_paie_regle_recurrente_modifier(uuid,uuid,text,text,jsonb,numeric) from public,anon;
grant execute on function public.encheck_paie_regle_recurrente_modifier(uuid,uuid,text,text,jsonb,numeric) to authenticated;

-- Met fin aux retenues ou primes à partir d'un mois FUTUR, sans effacer la
-- règle passée ni solder le prêt. Les périodes à cheval exigent vérification.
create function public.encheck_paie_regle_arreter(
  p_entreprise uuid, p_employee uuid, p_nature text, p_observe jsonb, p_date date
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare v_avant jsonb; v_apres jsonb; v_table text; v_id uuid; v_debut date; v_fin date; v_revision bigint;
begin
  if public.encheck_paie_elements_autorise(p_entreprise,p_employee) is not true then raise exception 'Accès refusé.' using errcode='42501'; end if;
  if p_nature is null or p_nature not in ('prime','retenue') or jsonb_typeof(p_observe) is distinct from 'object'
    or p_date is null or not isfinite(p_date) or p_date<>date_trunc('month',p_date)::date
    or p_date<(date_trunc('month',current_date)+interval '1 month')::date then
    raise exception 'Choisissez le premier jour d’un mois futur.' using errcode='22023';
  end if;
  begin v_id:=(p_observe->>'id')::uuid; exception when others then raise exception 'Élément invalide.' using errcode='22023'; end;
  if current_setting('transaction_isolation') <> 'read committed' or current_setting('session_replication_role') <> 'origin' then raise exception 'Transaction de paie incompatible.' using errcode='55000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_entreprise::text||':'||p_employee::text,0));
  if p_nature='prime' then
    v_table:='employee_allowances';
    select to_jsonb(t) into v_avant from public.employee_allowances t where t.id=v_id and t.enterprise_id=p_entreprise and t.employee_id=p_employee for update;
  else
    v_table:='employee_deductions';
    select to_jsonb(t) into v_avant from public.employee_deductions t where t.id=v_id and t.enterprise_id=p_entreprise and t.employee_id=p_employee for update;
  end if;
  if v_avant is null or v_avant is distinct from p_observe
    or public.encheck_custom_row_allowed(v_table,'read',v_avant) is not true
    or public.encheck_custom_row_allowed(v_table,'update',v_avant) is not true
    or public.encheck_custom_row_allowed(v_table,'delete',v_avant) is not true then
    raise exception 'Règle modifiée, inaccessible ou non autorisée. Relisez la fiche.' using errcode='55000';
  end if;
  v_debut:=nullif(v_avant->>'start_date','')::date; v_fin:=nullif(v_avant->>'end_date','')::date;
  if v_avant->>'is_active' is distinct from 'true' or v_debut is null or p_date<=v_debut or (v_fin is not null and p_date>v_fin) then
    raise exception 'Cette règle ne peut pas être arrêtée à cette date.' using errcode='55000';
  end if;
  if exists(select 1 from public.encheck_planning_bulletin_periodes b where b.enterprise_id=p_entreprise and b.employee_id=p_employee and b.period_end>=p_date and (v_fin is null or b.period_start<=v_fin))
    or exists(select 1 from public.employee_payslips b where b.enterprise_id=p_entreprise and b.employee_id=p_employee and b.period_end>=p_date and (v_fin is null or b.period_start<=v_fin))
    or exists(select 1 from public.encheck_paie_bulletins_etablis b where b.enterprise_id=p_entreprise and b.employee_id=p_employee and b.period_end>=p_date and (v_fin is null or b.period_start<=v_fin)) then
    raise exception 'Un bulletin ou une protection couvre la période après l’arrêt demandé.' using errcode='55000';
  end if;
  v_apres:=v_avant || jsonb_build_object('end_date',p_date-1,'encheck_arret_date',p_date);
  if public.encheck_custom_row_allowed(v_table,'update',v_apres) is not true then raise exception 'Arrêt non autorisé.' using errcode='42501'; end if;
  if p_nature='prime' then
    update public.employee_allowances set end_date=p_date-1,encheck_arret_date=p_date,updated_at=clock_timestamp() where id=v_id;
    select to_jsonb(t) into v_apres from public.employee_allowances t where t.id=v_id;
  else
    update public.employee_deductions set end_date=p_date-1,encheck_arret_date=p_date,updated_at=clock_timestamp() where id=v_id;
    select to_jsonb(t) into v_apres from public.employee_deductions t where t.id=v_id;
  end if;
  insert into public.encheck_paie_elements_journal(enterprise_id,employee_id,acteur,nature,action,avant,apres)
    values(p_entreprise,p_employee,public.current_admin_id(),'recurrente_'||p_nature,'arreter',v_avant,v_apres);
  select revision into strict v_revision from public.encheck_paie_elements_revisions where enterprise_id=p_entreprise and employee_id=p_employee;
  return jsonb_build_object('enregistre',true,'id',v_id,'revision',v_revision,'action','arreter');
end $$;
revoke all on function public.encheck_paie_regle_arreter(uuid,uuid,text,jsonb,date) from public,anon;
grant execute on function public.encheck_paie_regle_arreter(uuid,uuid,text,jsonb,date) to authenticated;

-- Refuse un aperçu calculé avant une correction. Les anciens clients restent
-- compatibles tant qu'aucun élément n'a été modifié par cette fonction.
create function public.encheck_paie_elements_revision_garde() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_revision bigint; v_vue jsonb;
begin
  if current_setting('transaction_isolation') <> 'read committed' or current_setting('session_replication_role') <> 'origin' then
    raise exception 'Transaction de paie incompatible.' using errcode='55000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||new.enterprise_id::text||':'||new.employee_id::text,0));
  select revision into v_revision from public.encheck_paie_elements_revisions where enterprise_id=new.enterprise_id and employee_id=new.employee_id;
  v_revision := coalesce(v_revision,0);
  v_vue := new.photographie#>'{details,elements_paie_revision}';
  if v_revision > 0 and (jsonb_typeof(v_vue) is distinct from 'number' or v_vue is distinct from to_jsonb(v_revision)) then
    raise exception 'Primes ou retenues modifiées depuis l’aperçu : recalculez avant établissement.' using errcode='55000';
  end if;
  return new;
end $$;
revoke all on function public.encheck_paie_elements_revision_garde() from public,anon,authenticated;
create trigger encheck_paie_elements_revision_garde before insert on public.encheck_paie_bulletins_etablis
for each row execute function public.encheck_paie_elements_revision_garde();
notify pgrst,'reload schema';
commit;
