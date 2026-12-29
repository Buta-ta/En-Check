-- Raccordement des prêts : calcul client conservé, remboursement atomique à l'établissement.
-- Déployer avec les migrations d'éléments de paie et le frontend correspondant.
-- Les soldes et bulletins antérieurs ne sont pas modifiés par cette migration.
begin;
-- Ne pas remplacer une RPC qui aurait évolué depuis la préparation.
do $$ begin
  if md5(pg_get_functiondef(to_regprocedure('public.encheck_paie_bulletin_etablir_v1(uuid,uuid,date,date,jsonb)'))) is distinct from '9119d36537e0c7acb3bc099803ff38fe'
    or md5(pg_get_functiondef(to_regprocedure('public.encheck_paie_bulletin_etablir_v2(uuid,uuid,date,date,jsonb,boolean)'))) is distinct from '7b6210912d087bc3c866671ced19e304'
    or md5(pg_get_functiondef(to_regprocedure('public.encheck_paie_remettre_lot_v1(uuid,uuid,jsonb,boolean)'))) is distinct from 'd7d78ef394769f5ffc9f24f2c6541ee6'
    or md5(pg_get_functiondef(to_regprocedure('public.encheck_paie_bulletin_retirer_v1(uuid,uuid,date,date)'))) is distinct from 'de00bf37436e2d46f71050f1ca204967'
    or md5(pg_get_functiondef(to_regprocedure('public.encheck_paie_rectification_finaliser_v1(uuid,uuid,boolean)'))) is distinct from '6665a844f7633431c97fad230dc325e8' then
    raise exception 'Un parcours de paie a changé : migration des prêts à revoir.';
  end if;
end $$;

-- evenement_remboursement_candidat.sql
-- CANDIDAT LOCAL : non branché à l'établissement ni à la rectification.
-- Un événement et la variation de solde partagent la même transaction.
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

-- garde_historique_candidat.sql
-- Préparation locale seulement : remplacement à vérifier contre la vraie définition et ses droits.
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

-- verification_montant_candidat.sql
-- Prototype isolé : à appeler uniquement après vérification serveur de la
-- rémunération/brut, des droits, des versions et de l'éligibilité du prêt.
-- Ne modifie aucun solde et ne constitue pas une migration.
-- Math.round JavaScript pour valeurs non négatives, en binaire IEEE-754.
-- Ne pas utiliser round(numeric), qui diffère sur certains seuils.
create function public.encheck_pret_arrondi_js_candidat(p_valeur double precision)
returns numeric language plpgsql immutable set search_path=pg_catalog as $$
declare v_entier double precision;
begin
  if p_valeur is null or p_valeur::text in ('NaN','Infinity','-Infinity')
    or p_valeur<0 or p_valeur>=9007199254740992::double precision then
    raise exception 'Montant hors limite de calcul sûr' using errcode='22023';
  end if;
  v_entier:=floor(p_valeur);
  return v_entier::bigint::numeric + case when p_valeur-v_entier>=0.5::double precision then 1 else 0 end;
end $$;
revoke all on function public.encheck_pret_arrondi_js_candidat(double precision) from public,anon,authenticated;

-- Compromis validé : le calcul de paie reste dans le navigateur. On contrôle
-- seulement que son brut non arrondi est présent et correspond au brut affiché.
-- Ce contrôle ne prouve pas indépendamment les sources ni le calcul du brut.
create function public.encheck_pret_brut_client_candidat(p_details jsonb,p_brut_affiche numeric)
returns numeric language plpgsql immutable security definer set search_path=pg_catalog,public as $$
declare v_brut numeric;
begin
  if jsonb_typeof(p_details->'brut_non_arrondi') is distinct from 'number'
    or p_brut_affiche is null or p_brut_affiche::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Brut non arrondi absent : recalculez le bulletin' using errcode='55000';
  end if;
  v_brut:=(p_details->>'brut_non_arrondi')::numeric;
  if v_brut<0 or v_brut>=9007199254740992
    or public.encheck_pret_arrondi_js_candidat(v_brut::double precision) is distinct from p_brut_affiche then
    raise exception 'Brut non arrondi incohérent : recalculez le bulletin' using errcode='55000';
  end if;
  return v_brut;
end $$;
revoke all on function public.encheck_pret_brut_client_candidat(jsonb,numeric) from public,anon,authenticated;

create function public.encheck_pret_verifier_montant_candidat(
  p_pret uuid, p_mensualite numeric, p_solde numeric, p_plafond_pourcent numeric,
  p_brut_verifie numeric, p_lignes jsonb
) returns numeric language plpgsql immutable set search_path=pg_catalog,public as $$
declare v_attendu numeric; v_ligne jsonb; v_compte integer; v_montant numeric; v_ligne_attendue boolean;
  v_mensuel double precision; v_solde double precision; v_brut double precision; v_pct double precision;
  v_calcule double precision; v_plafond double precision;
begin
  if p_pret is null or p_mensualite is null or p_solde is null or p_brut_verifie is null
    or p_mensualite::text in ('NaN','Infinity','-Infinity')
    or p_solde::text in ('NaN','Infinity','-Infinity')
    or p_brut_verifie::text in ('NaN','Infinity','-Infinity')
    or p_mensualite<0 or p_solde<0 or p_brut_verifie<0
    or (p_plafond_pourcent is not null and (p_plafond_pourcent::text in ('NaN','Infinity','-Infinity') or p_plafond_pourcent<0))
    or jsonb_typeof(p_lignes) is distinct from 'array' then
    raise exception 'Données de remboursement illisibles' using errcode='22023';
  end if;
  -- Reproduit le calcul actuel : le plafond nommé « net » est en réalité
  -- appliqué au brut dans payrollService. Ce choix métier reste à vérifier.
  begin
    v_mensuel:=p_mensualite::double precision; v_solde:=p_solde::double precision;
    v_brut:=p_brut_verifie::double precision; v_pct:=coalesce(p_plafond_pourcent,0)::double precision;
  exception when numeric_value_out_of_range then
    raise exception 'Montant hors limite de calcul sûr' using errcode='22023';
  end;
  if v_mensuel>=9007199254740992::double precision or v_solde>=9007199254740992::double precision
    or v_brut>=9007199254740992::double precision or v_pct>=9007199254740992::double precision then
    raise exception 'Montant hors limite de calcul sûr' using errcode='22023';
  end if;
  v_calcule:=least(v_mensuel,v_solde);
  if v_pct<>0 then
    v_plafond:=v_brut*(v_pct/100::double precision);
    v_plafond:=public.encheck_pret_arrondi_js_candidat(v_plafond)::double precision;
    v_calcule:=least(v_calcule,v_plafond);
  end if;
  v_ligne_attendue:=v_calcule>0;
  if v_ligne_attendue then v_attendu:=public.encheck_pret_arrondi_js_candidat(v_calcule); else v_attendu:=0; end if;
  select count(*) into v_compte from jsonb_array_elements(p_lignes) x
    where x->>'source'='recurring_deduction' and x->>'deduction_id'=p_pret::text;
  if v_compte <> (case when v_ligne_attendue then 1 else 0 end) then
    raise exception 'Retenue du prêt manquante ou dupliquée' using errcode='55000';
  end if;
  if v_compte=1 then
    select x into v_ligne from jsonb_array_elements(p_lignes) x
      where x->>'source'='recurring_deduction' and x->>'deduction_id'=p_pret::text;
    if jsonb_typeof(v_ligne->'amount') is distinct from 'number' then
      raise exception 'Montant de retenue illisible' using errcode='22023';
    end if;
    v_montant:=(v_ligne->>'amount')::numeric;
    if v_montant is distinct from v_attendu then
      raise exception 'Montant de retenue périmé ou incohérent' using errcode='55000';
    end if;
  end if;
  return v_attendu;
end $$;
revoke all on function public.encheck_pret_verifier_montant_candidat(uuid,numeric,numeric,numeric,numeric,jsonb) from public,anon,authenticated;

-- raccordement_etablissement_candidat.sql
-- Préparation isolée, PAS UNE MIGRATION. La fonction appelante doit :
-- autoriser l'acte, contrôler la photographie et le brut client, établir le bulletin
-- et appeler ceci dans la même transaction avec un identifiant d'établissement
-- serveur. Non compatible en l'état avec la garde historique de production.
create table public.encheck_pret_etablissement_rejeu_candidat (
  etablissement_id uuid primary key, enterprise_id uuid not null, employee_id uuid not null,
  period_start date not null, period_end date not null, brut numeric not null,
  lignes jsonb not null, photographie jsonb not null, resultat jsonb not null
);
alter table public.encheck_pret_etablissement_rejeu_candidat enable row level security;
revoke all on public.encheck_pret_etablissement_rejeu_candidat from public,anon,authenticated;
create trigger encheck_pret_etablissement_rejeu_immuable_candidat before update or delete on public.encheck_pret_etablissement_rejeu_candidat
for each row execute function public.encheck_pret_evenement_immuable_candidat();
create function public.encheck_pret_etablissement_candidat(
  p_enterprise uuid,p_employee uuid,p_etablissement uuid,p_debut date,p_fin date,
  p_brut_verifie numeric,p_lignes jsonb,p_snapshot jsonb
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare p public.employee_deductions%rowtype; v_montant numeric; v_evenements jsonb:='[]'::jsonb;
  v_attendus uuid[]; v_photographies uuid[]; v_source jsonb; v_photo jsonb; r public.encheck_pret_etablissement_rejeu_candidat%rowtype;
begin
  if p_enterprise is null or p_employee is null or p_etablissement is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or p_brut_verifie is null or p_brut_verifie::text in ('NaN','Infinity','-Infinity') or p_brut_verifie<0
    or jsonb_typeof(p_lignes) is distinct from 'array' or jsonb_typeof(p_snapshot) is distinct from 'array' then
    raise exception 'Données de prêts incomplètes' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select * into r from public.encheck_pret_etablissement_rejeu_candidat where etablissement_id=p_etablissement;
  if found then
    if r.enterprise_id is distinct from p_enterprise or r.employee_id is distinct from p_employee
      or r.period_start is distinct from p_debut or r.period_end is distinct from p_fin or r.brut is distinct from p_brut_verifie
      or r.lignes is distinct from p_lignes or r.photographie is distinct from p_snapshot then
      raise exception 'Établissement déjà utilisé avec une autre photographie' using errcode='23505';
    end if;
    return r.resultat;
  end if;
  -- Verrouiller dans un ordre déterministe, puis comparer l'ensemble, pas
  -- seulement les prêts que le client aurait choisi de transmettre.
  perform 1 from public.employee_deductions d where d.enterprise_id=p_enterprise and d.employee_id=p_employee
    and d.calculation_type='remaining' and d.is_active is true and d.status='active'
    and d.start_date<=p_fin and (d.end_date is null or d.end_date>=p_debut) order by d.id for update;
  if exists(select 1 from public.employee_deductions d where d.enterprise_id=p_enterprise and d.employee_id=p_employee
    and d.calculation_type='remaining' and d.is_active is true and d.status='active'
    and d.start_date<=p_fin and (d.end_date is null or d.end_date>=p_debut)
    and d.encheck_arret_date is not null and p_debut<d.encheck_arret_date and p_fin>=d.encheck_arret_date) then
    raise exception 'La période traverse l’arrêt d’un prêt' using errcode='55000';
  end if;
  select coalesce(array_agg(d.id order by d.id),'{}'::uuid[]) into v_attendus from public.employee_deductions d
    where d.enterprise_id=p_enterprise and d.employee_id=p_employee and d.calculation_type='remaining'
    and d.is_active is true and d.status='active' and d.start_date<=p_fin and (d.end_date is null or d.end_date>=p_debut);
  begin
    select coalesce(array_agg((x->>'id')::uuid order by (x->>'id')::uuid),'{}'::uuid[]) into v_photographies
      from jsonb_array_elements(p_snapshot) x where x->>'calculation_type'='remaining';
  exception when invalid_text_representation then raise exception 'Photographie des prêts illisible' using errcode='22023'; end;
  if exists(select 1 from jsonb_array_elements(p_lignes) x join public.employee_deductions d
    on d.id::text=x->>'deduction_id' and d.calculation_type='remaining'
    where x->>'source'='recurring_deduction'
      and (d.enterprise_id is distinct from p_enterprise or d.employee_id is distinct from p_employee or not (d.id=any(v_attendus)))) then
    raise exception 'Une ligne de prêt ne correspond pas au salarié ou à la période' using errcode='55000';
  end if;
  if v_photographies is distinct from v_attendus then
    raise exception 'Liste des prêts périmée ou incomplète' using errcode='55000';
  end if;
  for p in select d.* from public.employee_deductions d where d.id=any(v_attendus) order by d.id loop
    -- Les champs de calcul archivés serviront aux rectifications : vérifier
    -- leur contenu contre la ligne verrouillée, pas seulement son identifiant.
    select x into v_photo from jsonb_array_elements(p_snapshot) x where x->>'id'=p.id::text;
    begin
      if nullif(v_photo->>'monthly_amount','')::numeric is distinct from p.monthly_amount
        or nullif(v_photo->>'remaining_balance','')::numeric is distinct from p.remaining_balance
        or nullif(v_photo->>'max_percentage_of_net','')::numeric is distinct from p.max_percentage_of_net then
        raise exception 'Photographie du prêt périmée ou incohérente' using errcode='55000';
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Photographie du prêt illisible' using errcode='22023';
    end;
    if exists(select 1 from public.payroll_deductions x where x.enterprise_id=p_enterprise and x.employee_id=p_employee
      and x.employee_deduction_id=p.id and x.period_start<=p_fin and x.period_end>=p_debut) then
      raise exception 'Une échéance de prêt existe déjà sur la période : rapprochement requis' using errcode='55000';
    end if;
    v_montant:=public.encheck_pret_verifier_montant_candidat(p.id,p.monthly_amount,p.remaining_balance,p.max_percentage_of_net,p_brut_verifie,p_lignes);
    if v_montant>0 then
      v_source:=public.encheck_pret_evenement_candidat(p_enterprise,p_employee,p.id,'etablissement',p_etablissement,p_debut,p_fin,v_montant,null);
      v_evenements:=v_evenements||jsonb_build_array(v_source);
    end if;
  end loop;
  insert into public.encheck_pret_etablissement_rejeu_candidat(etablissement_id,enterprise_id,employee_id,period_start,period_end,brut,lignes,photographie,resultat)
    values(p_etablissement,p_enterprise,p_employee,p_debut,p_fin,p_brut_verifie,p_lignes,p_snapshot,v_evenements);
  return v_evenements;
end $$;
revoke all on function public.encheck_pret_etablissement_candidat(uuid,uuid,uuid,date,date,numeric,jsonb,jsonb) from public,anon,authenticated;

-- controle_remise_candidat.sql
-- Préparation locale uniquement, appelée par la RPC de remise candidate.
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

-- ajustement_rectification_candidat.sql
-- Prototype privé : le montant est contrôlé à partir du calcul navigateur
-- et des données de prêt photographiées, sans recalcul indépendant du brut.
create table public.encheck_pret_ajustements_candidat (
  origine_id uuid not null references public.encheck_pret_evenements_candidat(id),
  source_type text not null check(source_type in ('rectification','annulation')),
  source_id uuid not null,
  nouveau_montant numeric not null check(nouveau_montant>=0),
  resultat jsonb not null,
  primary key(source_type,source_id,origine_id)
);
alter table public.encheck_pret_ajustements_candidat enable row level security;
revoke all on public.encheck_pret_ajustements_candidat from public,anon,authenticated;
create trigger encheck_pret_ajustement_immuable_candidat before update or delete on public.encheck_pret_ajustements_candidat
for each row execute function public.encheck_pret_evenement_immuable_candidat();

create function public.encheck_pret_ajuster_candidat(p_enterprise uuid,p_employee uuid,p_origine uuid,
  p_source_type text,p_source_id uuid,p_nouveau_montant_verifie numeric)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare o public.encheck_pret_evenements_candidat%rowtype; r public.encheck_pret_ajustements_candidat%rowtype;
  v_actuel numeric; v_delta numeric; v_resultat jsonb;
begin
  if p_enterprise is null or p_employee is null or p_origine is null or p_source_type is null
    or p_source_type not in ('rectification','annulation') or p_source_id is null
    or p_nouveau_montant_verifie is null or p_nouveau_montant_verifie::text in ('NaN','Infinity','-Infinity')
    or p_nouveau_montant_verifie<0 or (p_source_type='annulation' and p_nouveau_montant_verifie<>0) then
    raise exception 'Ajustement de prêt invalide' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select * into o from public.encheck_pret_evenements_candidat where id=p_origine and source_type='etablissement'
    and enterprise_id=p_enterprise and employee_id=p_employee;
  if not found then raise exception 'Remboursement original introuvable' using errcode='55000'; end if;
  select * into r from public.encheck_pret_ajustements_candidat where source_type=p_source_type and source_id=p_source_id and origine_id=p_origine;
  if found then
    if r.nouveau_montant is distinct from p_nouveau_montant_verifie then
      raise exception 'Rectification déjà utilisée avec un autre montant' using errcode='23505';
    end if;
    return r.resultat;
  end if;
  if exists(select 1 from public.encheck_pret_ajustements_candidat where origine_id=p_origine and source_type='annulation')
    or exists(select 1 from public.encheck_pret_evenements_candidat where origine_id=p_origine and source_type='annulation') then
    raise exception 'Remboursement déjà annulé' using errcode='55000';
  end if;
  select o.montant+coalesce(sum(montant),0) into v_actuel from public.encheck_pret_evenements_candidat where origine_id=p_origine;
  v_delta:=p_nouveau_montant_verifie-v_actuel;
  if v_delta=0 then
    v_resultat:=jsonb_build_object('ajuste',false,'montant',p_nouveau_montant_verifie,'evenement',null);
  else
    v_resultat:=jsonb_build_object('ajuste',true,'montant',p_nouveau_montant_verifie,'evenement',
      public.encheck_pret_evenement_candidat(p_enterprise,p_employee,o.pret_id,p_source_type,p_source_id,o.period_start,o.period_end,v_delta,p_origine));
  end if;
  insert into public.encheck_pret_ajustements_candidat(origine_id,source_type,source_id,nouveau_montant,resultat)
    values(p_origine,p_source_type,p_source_id,p_nouveau_montant_verifie,v_resultat);
  return v_resultat;
end $$;
revoke all on function public.encheck_pret_ajuster_candidat(uuid,uuid,uuid,text,uuid,numeric) from public,anon,authenticated;

-- rectification_calculee_candidat.sql
-- Préparation privée uniquement. Le brut NON ARRONDI vient du calcul
-- navigateur : il n'est pas recalculé indépendamment côté serveur.
-- L'appelant doit vérifier sa cohérence, le lien au bulletin et les droits.
create table public.encheck_pret_rectifications_rejeu_candidat (
  rectification_id uuid primary key, enterprise_id uuid not null, employee_id uuid not null,
  etablissement_id uuid not null, brut_verifie numeric not null, lignes jsonb not null,
  photographie jsonb not null, resultat jsonb not null
);
alter table public.encheck_pret_rectifications_rejeu_candidat enable row level security;
revoke all on public.encheck_pret_rectifications_rejeu_candidat from public,anon,authenticated;
create trigger encheck_pret_rectification_rejeu_immuable_candidat before update or delete on public.encheck_pret_rectifications_rejeu_candidat
for each row execute function public.encheck_pret_evenement_immuable_candidat();

create function public.encheck_pret_rectification_calculee_candidat(
  p_enterprise uuid,p_employee uuid,p_etablissement uuid,p_rectification uuid,
  p_brut_non_arrondi_verifie numeric,p_lignes jsonb,p_snapshot jsonb
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare r public.encheck_pret_etablissement_rejeu_candidat%rowtype;
  deja public.encheck_pret_rectifications_rejeu_candidat%rowtype;
  v_ids_init uuid[]; v_ids_nouveaux uuid[]; v_initial jsonb; v_nouveau jsonb;
  v_ligne jsonb; v_origine public.encheck_pret_evenements_candidat%rowtype;
  v_montant_initial numeric; v_montant numeric; v_resultats jsonb:='[]'::jsonb; v_ajustement jsonb;
begin
  if p_enterprise is null or p_employee is null or p_etablissement is null or p_rectification is null
    or p_brut_non_arrondi_verifie is null or p_brut_non_arrondi_verifie::text in ('NaN','Infinity','-Infinity')
    or p_brut_non_arrondi_verifie<0 or jsonb_typeof(p_lignes) is distinct from 'array'
    or jsonb_typeof(p_snapshot) is distinct from 'array' then
    raise exception 'Rectification de prêt illisible' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select * into deja from public.encheck_pret_rectifications_rejeu_candidat where rectification_id=p_rectification;
  if found then
    if deja.enterprise_id is distinct from p_enterprise or deja.employee_id is distinct from p_employee
      or deja.etablissement_id is distinct from p_etablissement or deja.brut_verifie is distinct from p_brut_non_arrondi_verifie
      or deja.lignes is distinct from p_lignes or deja.photographie is distinct from p_snapshot then
      raise exception 'Rectification déjà utilisée avec un autre contenu' using errcode='23505';
    end if;
    return deja.resultat;
  end if;
  select * into r from public.encheck_pret_etablissement_rejeu_candidat where etablissement_id=p_etablissement
    and enterprise_id=p_enterprise and employee_id=p_employee;
  if not found then raise exception 'Photographie du remboursement original indisponible' using errcode='55000'; end if;
  begin
    select coalesce(array_agg((x->>'id')::uuid order by (x->>'id')::uuid),'{}'::uuid[]) into v_ids_init
      from jsonb_array_elements(r.photographie) x where x->>'calculation_type'='remaining';
    select coalesce(array_agg((x->>'id')::uuid order by (x->>'id')::uuid),'{}'::uuid[]) into v_ids_nouveaux
      from jsonb_array_elements(p_snapshot) x where x->>'calculation_type'='remaining';
  exception when invalid_text_representation then raise exception 'Identifiant de prêt illisible' using errcode='22023'; end;
  if v_ids_init is distinct from v_ids_nouveaux then
    raise exception 'Liste des prêts historiques modifiée' using errcode='55000';
  end if;
  for v_initial in select x from jsonb_array_elements(r.photographie) x
    where x->>'calculation_type'='remaining' order by x->>'id' loop
    select x into v_nouveau from jsonb_array_elements(p_snapshot) x where x->>'id'=v_initial->>'id' and x->>'calculation_type'='remaining';
    if v_nouveau->'monthly_amount' is distinct from v_initial->'monthly_amount'
      or v_nouveau->'remaining_balance' is distinct from v_initial->'remaining_balance'
      or v_nouveau->'max_percentage_of_net' is distinct from v_initial->'max_percentage_of_net' then
      raise exception 'Photographie historique du prêt modifiée' using errcode='55000';
    end if;
    v_montant:=public.encheck_pret_verifier_montant_candidat((v_initial->>'id')::uuid,
      nullif(v_initial->>'monthly_amount','')::numeric,nullif(v_initial->>'remaining_balance','')::numeric,
      nullif(v_initial->>'max_percentage_of_net','')::numeric,p_brut_non_arrondi_verifie,p_lignes);
    select x into v_ligne from jsonb_array_elements(r.lignes) x where x->>'source'='recurring_deduction'
      and x->>'deduction_id'=v_initial->>'id';
    v_montant_initial:=coalesce((v_ligne->>'amount')::numeric,0);
    select * into v_origine from public.encheck_pret_evenements_candidat e where e.enterprise_id=p_enterprise
      and e.employee_id=p_employee and e.source_type='etablissement' and e.source_id=p_etablissement
      and e.pret_id=(v_initial->>'id')::uuid;
    if v_montant_initial>0 and (v_origine.id is null or v_origine.montant is distinct from v_montant_initial) then
      raise exception 'Remboursement initial absent ou incohérent' using errcode='55000';
    end if;
    if v_montant_initial=0 and (v_origine.id is not null or v_montant>0) then
      raise exception 'Remboursement initial nul : rapprochement requis' using errcode='55000';
    end if;
    if v_origine.id is not null then
      v_ajustement:=public.encheck_pret_ajuster_candidat(p_enterprise,p_employee,v_origine.id,'rectification',p_rectification,v_montant);
      v_resultats:=v_resultats||jsonb_build_array(jsonb_build_object('pret_id',v_origine.pret_id,'ajustement',v_ajustement));
    end if;
  end loop;
  insert into public.encheck_pret_rectifications_rejeu_candidat(rectification_id,enterprise_id,employee_id,etablissement_id,brut_verifie,lignes,photographie,resultat)
    values(p_rectification,p_enterprise,p_employee,p_etablissement,p_brut_non_arrondi_verifie,p_lignes,p_snapshot,v_resultats);
  return v_resultats;
end $$;
revoke all on function public.encheck_pret_rectification_calculee_candidat(uuid,uuid,uuid,uuid,numeric,jsonb,jsonb) from public,anon,authenticated;

-- rectification_bulletin_candidat.sql
-- Prototype privé : doit être appelé dans la transaction de finalisation,
-- après insertion de la rectification. Le brut NON ARRONDI provient du calcul
-- navigateur ; sa cohérence est contrôlée mais il n'est pas recalculé serveur.
create function public.encheck_pret_rectification_bulletin_candidat(
  p_enterprise uuid,p_employee uuid,p_original uuid,p_rectification uuid,p_brut_verifie numeric
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare o public.employee_payslips%rowtype; c public.employee_payslips%rowtype; v_source uuid;
begin
  if p_enterprise is null or p_employee is null or p_original is null or p_rectification is null
    or p_brut_verifie is null or p_brut_verifie::text in ('NaN','Infinity','-Infinity') or p_brut_verifie<0 then
    raise exception 'Rectification du prêt indisponible' using errcode='22023';
  end if;
  perform public.encheck_paie_elements_revision(p_enterprise,p_employee);
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select * into o from public.employee_payslips where id=p_original and enterprise_id=p_enterprise and employee_id=p_employee for share;
  if not found or o.is_rectification is not false or o.is_deleted is distinct from false or o.status is distinct from 'sent' then
    raise exception 'Bulletin initial indisponible' using errcode='55000';
  end if;
  select * into c from public.employee_payslips where id=p_rectification and enterprise_id=p_enterprise and employee_id=p_employee for share;
  if not found or c.is_rectification is not true or c.original_payslip_id is distinct from p_original
    or c.is_deleted is distinct from false or c.status not in ('established','sent') or c.status is null
    or c.period_start is distinct from o.period_start or c.period_end is distinct from o.period_end then
    raise exception 'Rectification et original ne correspondent pas' using errcode='55000';
  end if;
  if c.gross_salary is distinct from public.encheck_pret_arrondi_js_candidat(p_brut_verifie::double precision) then
    raise exception 'Brut de la rectification incohérent' using errcode='55000';
  end if;
  select etablissement_id into v_source from public.encheck_paie_bulletins_remis where payslip_id=p_original;
  v_source:=coalesce(v_source,p_original);
  if not exists(select 1 from public.encheck_pret_etablissement_rejeu_candidat r where r.etablissement_id=v_source
    and r.enterprise_id=p_enterprise and r.employee_id=p_employee and r.period_start=o.period_start and r.period_end=o.period_end) then
    raise exception 'Photographie originale du prêt introuvable ou hors période' using errcode='55000';
  end if;
  return public.encheck_pret_rectification_calculee_candidat(p_enterprise,p_employee,v_source,p_rectification,p_brut_verifie,
    c.details->'deductions',c.details#>'{elements_paie_snapshot,recurringDeductions}');
end $$;
revoke all on function public.encheck_pret_rectification_bulletin_candidat(uuid,uuid,uuid,uuid,numeric) from public,anon,authenticated;

-- Parcours privé candidat : le retrait et la compensation sont atomiques.
-- Il reprend la RPC de retrait existante ; pas encore raccordé ni déployé.
create function public.encheck_pret_annuler_bulletin_candidat(p_enterprise uuid,p_employee uuid,p_id uuid,p_original uuid,p_debut date,p_fin date)
returns void language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare v_source uuid; v_evenement record;
begin
  perform public.encheck_paie_elements_revision(p_enterprise,p_employee);
  p_original:=coalesce(p_original,p_id);
  select r.etablissement_id into v_source from public.encheck_paie_bulletins_remis r where r.payslip_id=p_original;
  v_source:=coalesce(v_source,p_original);
  for v_evenement in select e.id from public.encheck_pret_evenements_candidat e
    where e.enterprise_id=p_enterprise and e.employee_id=p_employee and e.source_type='etablissement'
      and e.source_id=v_source and e.period_start=p_debut and e.period_end=p_fin order by e.pret_id loop
    perform public.encheck_pret_ajuster_candidat(p_enterprise,p_employee,v_evenement.id,'annulation',p_id,0);
  end loop;
end $$;
revoke all on function public.encheck_pret_annuler_bulletin_candidat(uuid,uuid,uuid,uuid,date,date) from public,anon,authenticated;


grant execute on function public.encheck_pret_controle_remise_candidat(uuid,uuid,date,date,uuid,jsonb),
 public.encheck_pret_brut_client_candidat(jsonb,numeric),
 public.encheck_pret_etablissement_candidat(uuid,uuid,uuid,date,date,numeric,jsonb,jsonb),
 public.encheck_pret_rectification_bulletin_candidat(uuid,uuid,uuid,uuid,numeric),
 public.encheck_pret_annuler_bulletin_candidat(uuid,uuid,uuid,uuid,date,date) to encheck_paie_rpc_executor;

-- L'établissement v2 conserve ses gardes Planning et appelle toujours v1.
create or replace function public.encheck_paie_bulletin_etablir_v1(
  p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,p_photographie jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_snapshot jsonb;
  v_ent uuid;
  v_emp uuid;
  v_du date;
  v_au date;
  v_clef text;
  v_nombre numeric;
  v_id uuid;
  v_etabli_le timestamptz;
  v_impot_a_verifier boolean;
  v_avec_prets boolean;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or p_enterprise is null or v_role is null
    or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'Établissement indisponible.' using errcode='42501';
  end if;
  if p_employee is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or jsonb_typeof(p_photographie) is distinct from 'object'
    or octet_length(p_photographie::text)>5242880
    or jsonb_typeof(p_photographie->'details') is distinct from 'object'
    or nullif(btrim(p_photographie->>'currency'),'') is null then
    raise exception 'Photographie du bulletin invalide.' using errcode='22023';
  end if;
  begin
    v_ent:=(p_photographie->>'enterprise_id')::uuid;
    v_emp:=(p_photographie->>'employee_id')::uuid;
    v_du:=(p_photographie->>'period_start')::date;
    v_au:=(p_photographie->>'period_end')::date;
  exception when others then
    raise exception 'Identité ou période de la photographie illisible.' using errcode='22023';
  end;
  if v_ent is distinct from p_enterprise or v_emp is distinct from p_employee
    or v_du is distinct from p_debut or v_au is distinct from p_fin
    or not exists(select 1 from public.employees e
      where e.id=p_employee and e.enterprise_id=p_enterprise) then
    raise exception 'La photographie ne correspond pas au salarié ou à la période.' using errcode='22023';
  end if;

  -- Les montants sont une photographie calculée côté Paie, jamais une preuve
  -- d'aperçu. Les valeurs absentes, textuelles ou non finies refusent l'acte.
  foreach v_clef in array array[
    'gross_salary','net_salary','total_earnings','total_deductions','worked_days',
    'worked_hours','overtime_hours','overtime_amount','absence_days','taxable_income',
    'income_tax','employee_contributions','employer_contributions','bonuses_total','deductions_total'
  ] loop
    if p_photographie->v_clef is null or p_photographie->v_clef='null'::jsonb then
      if v_clef in ('gross_salary','net_salary') then
        raise exception 'Brut ou net inconnu : établissement bloqué.' using errcode='22023';
      end if;
    else
      if jsonb_typeof(p_photographie->v_clef) is distinct from 'number' then
        raise exception 'Montant invalide dans la photographie.' using errcode='22023';
      end if;
      begin
        v_nombre:=(p_photographie->>v_clef)::numeric;
      exception when others then
        raise exception 'Montant illisible dans la photographie.' using errcode='22023';
      end;
      if v_nombre::text in ('NaN','Infinity','-Infinity') then
        raise exception 'Montant non fini : établissement bloqué.' using errcode='22023';
      end if;
    end if;
  end loop;

  v_impot_a_verifier :=
    coalesce(p_photographie#>>'{details,impot_a_verifier}'='true',false)
    or coalesce(p_photographie#>>'{details,taxation,impot_a_verifier}'='true',false);
  if v_impot_a_verifier and not (
    p_photographie#>>'{details,tax_delivery_override,acknowledged}'='true'
    and p_photographie#>>'{details,tax_delivery_override,confirmed_by}'=v_admin::text
    and nullif(p_photographie#>>'{details,tax_delivery_override,confirmed_at}','') is not null
  ) then
    raise exception 'Règles fiscales à vérifier : une confirmation explicite est requise.' using errcode='42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    'horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  if public.encheck_paie_historique_ecarte_prive(p_enterprise,p_employee,p_debut,p_fin,null) is not true then
    raise exception 'Période déjà couverte par un bulletin ou un établissement.' using errcode='23505';
  end if;

  v_avec_prets:=public.encheck_pret_controle_remise_candidat(p_enterprise,p_employee,p_debut,p_fin,null,p_photographie->'details');

  -- Ne conserver que les champs que l'insertion d'un bulletin peut utiliser;
  -- le statut d'envoi et ses dates ne naissent qu'à l'étape séparée de remise.
  v_snapshot:=jsonb_build_object(
    'enterprise_id',p_enterprise,'employee_id',p_employee,
    'period_start',p_debut,'period_end',p_fin,
    'currency',p_photographie->>'currency',
    'gross_salary',(p_photographie->>'gross_salary')::numeric,
    'net_salary',(p_photographie->>'net_salary')::numeric,
    'total_earnings',nullif(p_photographie->>'total_earnings','')::numeric,
    'total_deductions',nullif(p_photographie->>'total_deductions','')::numeric,
    'worked_days',nullif(p_photographie->>'worked_days','')::numeric,
    'worked_hours',nullif(p_photographie->>'worked_hours','')::numeric,
    'overtime_hours',nullif(p_photographie->>'overtime_hours','')::numeric,
    'overtime_amount',nullif(p_photographie->>'overtime_amount','')::numeric,
    'absence_days',nullif(p_photographie->>'absence_days','')::numeric,
    'taxable_income',nullif(p_photographie->>'taxable_income','')::numeric,
    'income_tax',nullif(p_photographie->>'income_tax','')::numeric,
    'employee_contributions',nullif(p_photographie->>'employee_contributions','')::numeric,
    'employer_contributions',nullif(p_photographie->>'employer_contributions','')::numeric,
    'bonuses_total',nullif(p_photographie->>'bonuses_total','')::numeric,
    'deductions_total',nullif(p_photographie->>'deductions_total','')::numeric,
    'details',p_photographie->'details'
  );
  insert into public.encheck_paie_bulletins_etablis
    (enterprise_id,employee_id,period_start,period_end,photographie,etabli_par)
  values(p_enterprise,p_employee,p_debut,p_fin,v_snapshot,v_admin)
  returning id,etabli_le into v_id,v_etabli_le;
  if v_avec_prets then
    perform public.encheck_pret_etablissement_candidat(p_enterprise,p_employee,v_id,p_debut,p_fin,
      public.encheck_pret_brut_client_candidat(v_snapshot->'details',(v_snapshot->>'gross_salary')::numeric),v_snapshot#>'{details,deductions}',
      v_snapshot#>'{details,elements_paie_snapshot,recurringDeductions}');
  end if;
  perform public.encheck_planning_periode_bulletin_proteger(
    p_enterprise,p_employee,p_debut,p_fin,'etablissement',v_id::text);
  return jsonb_build_object('id',v_id,'employee_id',p_employee,
    'period_start',p_debut,'period_end',p_fin,'etabli',true,'etabli_le',v_etabli_le);
end $$;

-- Les deux RPC suivantes conservent leur propriétaire existant et la RLS.
grant create on schema public to encheck_paie_rpc_executor;
grant encheck_paie_rpc_executor to postgres with set true;
set local role encheck_paie_rpc_executor;
create or replace function public.encheck_paie_remettre_lot_v1(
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

create or replace function public.encheck_paie_bulletin_retirer_v1(
  p_enterprise uuid,p_employee uuid,p_debut date,p_fin date
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare v_admin uuid; v_id uuid; v_original uuid; v_supprime boolean; v_vivant boolean;
  v_count integer;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin then
    raise exception 'Fiche indisponible' using errcode='22023';
  end if;
  perform public.encheck_paie_verrou_historique_prive(p_enterprise);
  v_admin:=public.current_admin_id();
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select p.id,p.original_payslip_id,p.is_deleted,p.est_vivant into v_id,v_original,v_supprime,v_vivant
    from public.employee_payslips p where p.enterprise_id=p_enterprise and p.employee_id=p_employee
      and p.period_start=p_debut and p.period_end=p_fin
    order by p.est_vivant desc,p.sent_at desc nulls last,p.id desc limit 1 for update;
  if not found then raise exception 'Fiche indisponible' using errcode='42501'; end if;
  if v_supprime is true then return jsonb_build_object('retiree',true,'deja_retiree',true,'id',v_id); end if;
  if v_vivant is not true then
    raise exception 'Fiche remplacée : retirez le bulletin courant de la période.' using errcode='55000';
  end if;
  -- Une rectification pointe sur l'original ; un bulletin remis depuis un
  -- établissement durable pointe sur l'identifiant d'établissement associé.
  perform public.encheck_pret_annuler_bulletin_candidat(p_enterprise,p_employee,v_id,v_original,p_debut,p_fin);
  update public.employee_payslips set is_deleted=true,deleted_at=clock_timestamp(),deleted_by=v_admin
    where id=v_id and is_deleted is distinct from true;
  get diagnostics v_count=row_count;
  if v_count<>1 then raise exception 'Retrait de fiche non confirmé' using errcode='42501'; end if;
  return jsonb_build_object('retiree',true,'deja_retiree',false,'id',v_id);
end $$;

reset role;
revoke encheck_paie_rpc_executor from postgres;
revoke create on schema public from encheck_paie_rpc_executor;

-- Conserver l'accès des rôles personnalisés aux RPC auditées après mise à jour.
do $$ begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name,fingerprint)
    select p.proname,md5(pg_get_functiondef(p.oid)) from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname in ('encheck_paie_remettre_lot_v1','encheck_paie_bulletin_retirer_v1')
    on conflict(name) do update set fingerprint=excluded.fingerprint;
  end if;
end $$;

-- La finalisation du parcours de conflit crée déjà le bulletin rectificatif.
-- Cette compensation s'effectue dans la même transaction, pas à la remise.
create function public.encheck_pret_rectification_finalisee_candidat() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare d public.encheck_paie_rectifications_demandes%rowtype; b public.employee_payslips%rowtype;
begin
  select * into d from public.encheck_paie_rectifications_demandes where rectification_id=new.rectification_id;
  select * into b from public.employee_payslips where id=new.payslip_id;
  if not found or d.rectification_id is null or b.enterprise_id is distinct from d.enterprise_id
    or b.employee_id is distinct from d.employee_id or b.original_payslip_id is distinct from d.original_id then
    raise exception 'Rectification ou original indisponible pour les prêts' using errcode='55000';
  end if;
  if public.encheck_pret_controle_remise_candidat(d.enterprise_id,d.employee_id,d.period_start,d.period_end,d.original_id,b.details) then
    perform public.encheck_pret_rectification_bulletin_candidat(d.enterprise_id,d.employee_id,d.original_id,b.id,
      public.encheck_pret_brut_client_candidat(b.details,b.gross_salary));
  end if;
  return new;
end $$;
revoke all on function public.encheck_pret_rectification_finalisee_candidat() from public,anon,authenticated;
create trigger encheck_pret_rectification_finalisee_candidat after insert on public.encheck_paie_rectifications_finalisees
for each row execute function public.encheck_pret_rectification_finalisee_candidat();
notify pgrst,'reload schema';
commit;
