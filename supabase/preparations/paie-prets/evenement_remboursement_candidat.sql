-- CANDIDAT LOCAL : non branché à l'établissement ni à la rectification.
-- Un événement et la variation de solde partagent la même transaction.
begin;
create table public.encheck_pret_evenements_candidat (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null,
  employee_id uuid not null,
  pret_id uuid not null,
  source_type text not null check (source_type in ('etablissement','rectification','annulation')),
  source_id uuid not null,
  origine_id uuid references public.encheck_pret_evenements_candidat(id),
  period_start date not null,
  period_end date not null,
  montant numeric not null,
  solde_avant numeric not null,
  solde_apres numeric not null,
  cree_le timestamptz not null default clock_timestamp(),
  unique(source_type,source_id,pret_id),
  check ((source_type='etablissement' and origine_id is null) or (source_type<>'etablissement' and origine_id is not null)),
  check (period_start<=period_end),
  check (solde_avant>=0 and solde_apres>=0 and solde_apres=solde_avant-montant)
);
alter table public.encheck_pret_evenements_candidat enable row level security;
revoke all on public.encheck_pret_evenements_candidat from public,anon,authenticated;
-- Le cumul des corrections suppose que les événements ne soient jamais réécrits.
create function public.encheck_pret_evenement_immuable_candidat() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  raise exception 'Un événement de remboursement ne peut pas être modifié ou supprimé' using errcode='55000';
end $$;
revoke all on function public.encheck_pret_evenement_immuable_candidat() from public,anon,authenticated;
create trigger encheck_pret_evenement_immuable_candidat before update or delete on public.encheck_pret_evenements_candidat
for each row execute function public.encheck_pret_evenement_immuable_candidat();

-- Le solde est mis à jour dans le trigger de l'événement, dans la même
-- transaction. La garde historique peut ainsi vérifier l'écriture imbriquée.
create function public.encheck_pret_appliquer_evenement_candidat() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  update public.employee_deductions set remaining_balance=new.solde_apres,
    status=case when new.solde_apres=0 then 'completed' when status='completed' then 'active' else status end,
    is_active=case when new.solde_apres=0 then false when status='completed' then true else is_active end,
    updated_at=clock_timestamp()
  where id=new.pret_id and enterprise_id=new.enterprise_id and employee_id=new.employee_id
    and remaining_balance=new.solde_avant;
  if not found then raise exception 'Solde de prêt modifié : relisez' using errcode='55000'; end if;
  return new;
end $$;
revoke all on function public.encheck_pret_appliquer_evenement_candidat() from public,anon,authenticated;
create trigger encheck_pret_appliquer_evenement_candidat after insert on public.encheck_pret_evenements_candidat
for each row execute function public.encheck_pret_appliquer_evenement_candidat();

create function public.encheck_pret_evenement_candidat(
  p_enterprise uuid,p_employee uuid,p_pret uuid,p_source_type text,p_source_id uuid,
  p_debut date,p_fin date,p_montant numeric,p_origine uuid
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare p public.employee_deductions%rowtype; v public.encheck_pret_evenements_candidat%rowtype;
  v_avant numeric; v_apres numeric; v_origine public.encheck_pret_evenements_candidat%rowtype; v_deja numeric;
begin
  if p_enterprise is null or p_employee is null or p_pret is null or p_source_id is null
    or p_source_type is null or p_source_type not in ('etablissement','rectification','annulation')
    or p_debut is null or p_fin is null or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or p_montant is null or p_montant::text in ('NaN','Infinity','-Infinity') or p_montant=0
    or (p_source_type='etablissement' and (p_montant<0 or p_origine is not null))
    or (p_source_type<>'etablissement' and p_origine is null)
    or (p_source_type='annulation' and p_montant>0) then
    raise exception 'Événement de remboursement invalide' using errcode='22023';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' or current_setting('session_replication_role') <> 'origin' then
    raise exception 'Transaction de remboursement incompatible' using errcode='55000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select * into v from public.encheck_pret_evenements_candidat where source_type=p_source_type and source_id=p_source_id and pret_id=p_pret;
  if found then
    if v.enterprise_id is distinct from p_enterprise or v.employee_id is distinct from p_employee
      or v.period_start is distinct from p_debut or v.period_end is distinct from p_fin or v.montant is distinct from p_montant
      or v.origine_id is distinct from p_origine then
      raise exception 'Cet événement de remboursement existe avec d’autres valeurs' using errcode='23505';
    end if;
    return jsonb_build_object('id',v.id,'deja_enregistre',true,'solde_avant',v.solde_avant,'solde_apres',v.solde_apres);
  end if;
  if p_source_type='etablissement' and exists(select 1 from public.encheck_pret_evenements_candidat e
    where e.enterprise_id=p_enterprise and e.employee_id=p_employee and e.pret_id=p_pret
      and e.source_type='etablissement' and e.period_start<=p_fin and e.period_end>=p_debut) then
    raise exception 'Un remboursement du prêt occupe déjà cette période : rapprochement requis' using errcode='23505';
  end if;
  if p_source_type<>'etablissement' then
    select * into v_origine from public.encheck_pret_evenements_candidat where id=p_origine and source_type='etablissement'
      and enterprise_id=p_enterprise and employee_id=p_employee and pret_id=p_pret
      and period_start=p_debut and period_end=p_fin;
    if not found then raise exception 'Remboursement original introuvable ou différent' using errcode='55000'; end if;
    if exists(select 1 from public.encheck_pret_evenements_candidat where origine_id=p_origine and source_type='annulation') then
      raise exception 'Remboursement déjà annulé' using errcode='55000';
    end if;
    select v_origine.montant+coalesce(sum(montant),0) into v_deja
      from public.encheck_pret_evenements_candidat where origine_id=p_origine;
    if v_deja+p_montant<0 or (p_source_type='annulation' and v_deja+p_montant<>0) then
      raise exception 'Correction incompatible avec le remboursement initial' using errcode='55000';
    end if;
  end if;
  select * into p from public.employee_deductions where id=p_pret and enterprise_id=p_enterprise and employee_id=p_employee for update;
  if not found or p.calculation_type is distinct from 'remaining' or p.remaining_balance is null
    or p.remaining_balance::text in ('NaN','Infinity','-Infinity') or p.remaining_balance<0
    or p.status not in ('active','completed') or p.status is null then
    raise exception 'Prêt ou solde indisponible' using errcode='55000';
  end if;
  v_avant:=p.remaining_balance; v_apres:=v_avant-p_montant;
  if v_apres<0 or (p.total_amount is not null and v_apres>p.total_amount) then
    raise exception 'Montant incompatible avec le solde ou le capital' using errcode='55000';
  end if;
  if p.status='completed' and p_montant>0 then raise exception 'Prêt déjà soldé' using errcode='55000'; end if;
  insert into public.encheck_pret_evenements_candidat(enterprise_id,employee_id,pret_id,source_type,source_id,origine_id,period_start,period_end,montant,solde_avant,solde_apres)
    values(p_enterprise,p_employee,p_pret,p_source_type,p_source_id,p_origine,p_debut,p_fin,p_montant,v_avant,v_apres) returning * into v;
  return jsonb_build_object('id',v.id,'deja_enregistre',false,'solde_avant',v_avant,'solde_apres',v_apres);
end $$;
revoke all on function public.encheck_pret_evenement_candidat(uuid,uuid,uuid,text,uuid,date,date,numeric,uuid) from public,anon,authenticated;
commit;
