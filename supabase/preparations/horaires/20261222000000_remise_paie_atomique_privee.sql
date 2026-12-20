-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Remise atomique des fiches de paie.
-- Le calcul reste côté client; un exécuteur NOLOGIN membre d'authenticated
-- conserve les mêmes politiques RLS sans devenir propriétaire des bulletins ni
-- disposer de BYPASSRLS. Les helpers privés ne sont pas appelables par Auth.
begin;

-- Exécuteur sans connexion, membre d'authenticated pour conserver les mêmes
-- privilèges de table et politiques RLS, mais distinct afin que les helpers
-- privés ne deviennent pas exécutables directement par les sessions Auth.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname='encheck_paie_rpc_executor') then
    create role encheck_paie_rpc_executor nologin inherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
  elsif exists (
    select 1 from pg_catalog.pg_roles
    where rolname='encheck_paie_rpc_executor'
      and (rolcanlogin or rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls or not rolinherit)
  ) then
    raise exception 'Le rôle encheck_paie_rpc_executor existant ne respecte pas les privilèges attendus';
  end if;
end $$;
revoke encheck_paie_rpc_executor from authenticated;
grant authenticated to encheck_paie_rpc_executor;
grant create on schema public to encheck_paie_rpc_executor;
-- Adhésion temporaire de l’acteur de migration pour transférer les deux RPC;
-- elle est retirée après les ALTER FUNCTION OWNER.
grant encheck_paie_rpc_executor to postgres with set true;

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

-- Le reçu ne contient aucun montant ni détail de paie. Il permet à une
-- répétition de la même requête, après une réponse réseau ambiguë, de retourner
-- les mêmes salariés sans créer une nouvelle rectification.
create table public.encheck_paie_remise_requetes_privees (
  enterprise_id uuid not null,
  acteur_id uuid not null,
  request_id uuid not null,
  empreinte text not null check (empreinte ~ '^[0-9a-f]{32}$'),
  employee_ids uuid[] not null check (cardinality(employee_ids) between 1 and 100),
  cree_le timestamptz not null default clock_timestamp(),
  primary key (enterprise_id,acteur_id,request_id)
);
alter table public.encheck_paie_remise_requetes_privees enable row level security;
revoke all on public.encheck_paie_remise_requetes_privees from public,anon,authenticated;

create function public.encheck_paie_remise_requete_lire_prive(p_enterprise uuid,p_request uuid)
returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,public set row_security=off as $$
declare v_admin uuid; v_resultat jsonb;
begin
  perform public.encheck_paie_verrou_historique_prive(p_enterprise);
  v_admin:=public.current_admin_id();
  if p_request is null then raise exception 'Requête de remise invalide' using errcode='22023'; end if;
  select jsonb_build_object('empreinte',r.empreinte,'employee_ids',to_jsonb(r.employee_ids))
    into v_resultat
    from public.encheck_paie_remise_requetes_privees r
    where r.enterprise_id=p_enterprise and r.acteur_id=v_admin and r.request_id=p_request;
  return v_resultat;
end $$;
revoke all on function public.encheck_paie_remise_requete_lire_prive(uuid,uuid) from public,anon,authenticated;

create function public.encheck_paie_remise_requete_ecrire_prive(
  p_enterprise uuid,p_request uuid,p_empreinte text,p_employee_ids uuid[]
) returns void language plpgsql volatile security definer
set search_path=pg_catalog,public set row_security=off as $$
declare v_admin uuid; v_lignes integer;
begin
  perform public.encheck_paie_verrou_historique_prive(p_enterprise);
  v_admin:=public.current_admin_id();
  if p_request is null or p_empreinte is null or p_empreinte !~ '^[0-9a-f]{32}$'
    or p_employee_ids is null or cardinality(p_employee_ids) not between 1 and 100
    or array_position(p_employee_ids,null::uuid) is not null then
    raise exception 'Reçu de remise invalide' using errcode='22023';
  end if;
  select count(*)::integer into v_lignes from unnest(p_employee_ids) x;
  if v_lignes<>(select count(distinct x) from unnest(p_employee_ids) x) then
    raise exception 'Reçu de remise invalide' using errcode='22023';
  end if;
  insert into public.encheck_paie_remise_requetes_privees
    (enterprise_id,acteur_id,request_id,empreinte,employee_ids)
  values(p_enterprise,v_admin,p_request,p_empreinte,p_employee_ids);
end $$;
revoke all on function public.encheck_paie_remise_requete_ecrire_prive(uuid,uuid,text,uuid[]) from public,anon,authenticated;

-- Une RPC transactionnelle unique : libération et insertion d'une rectification
-- sont annulées ensemble en cas d'erreur. Son propriétaire dédié hérite du rôle
-- authenticated sans BYPASSRLS ni propriété des tables : les politiques RLS
-- des bulletins restent donc actives. Seul cet exécuteur peut appeler les
-- helpers privilégiés du reçu.
create function public.encheck_paie_remettre_lot_v1(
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

  perform public.encheck_paie_remise_requete_ecrire_prive(
    p_enterprise,p_request,v_fingerprint,v_ids);
  return v_ids;
end $$;
revoke all on function public.encheck_paie_remettre_lot_v1(uuid,uuid,jsonb,boolean) from public,anon,authenticated;

-- Retrait par RPC unique au lieu d'un DML client. Le rôle propriétaire est
-- le même exécuteur limité, afin de conserver les politiques RLS des bulletins.
create function public.encheck_paie_bulletin_retirer_v1(
  p_enterprise uuid,p_employee uuid,p_debut date,p_fin date
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,public as $$
declare v_admin uuid; v_id uuid; v_supprime boolean; v_vivant boolean; v_count integer;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin then
    raise exception 'Fiche indisponible' using errcode='22023';
  end if;
  perform public.encheck_paie_verrou_historique_prive(p_enterprise);
  v_admin:=public.current_admin_id();
  select p.id,p.is_deleted,p.est_vivant into v_id,v_supprime,v_vivant
    from public.employee_payslips p
    where p.enterprise_id=p_enterprise and p.employee_id=p_employee
      and p.period_start=p_debut and p.period_end=p_fin
    order by p.est_vivant desc,p.sent_at desc nulls last,p.id desc
    limit 1 for update;
  if not found then raise exception 'Fiche indisponible' using errcode='42501'; end if;
  if v_supprime is true then
    return jsonb_build_object('retiree',true,'deja_retiree',true,'id',v_id);
  end if;
  if v_vivant is not true then
    raise exception 'Fiche remplacée : retirez le bulletin courant de la période.' using errcode='55000';
  end if;
  update public.employee_payslips
    set is_deleted=true,deleted_at=clock_timestamp(),deleted_by=v_admin
    where id=v_id and is_deleted is distinct from true;
  get diagnostics v_count=row_count;
  if v_count<>1 then raise exception 'Retrait de fiche non confirmé' using errcode='42501'; end if;
  return jsonb_build_object('retiree',true,'deja_retiree',false,'id',v_id);
end $$;
revoke all on function public.encheck_paie_bulletin_retirer_v1(uuid,uuid,date,date) from public,anon,authenticated;

-- Les helpers SECURITY DEFINER lisent le marqueur et le registre privé. Ils
-- appartiennent au propriétaire DB et ne sont exécutables que par le rôle
-- sans login utilisé par les deux RPC; authenticated ne peut donc pas forger
-- un reçu en appelant directement l'écriture du registre.
revoke all on function
  public.encheck_paie_verrou_historique_prive(uuid),
  public.encheck_paie_remise_requete_lire_prive(uuid,uuid),
  public.encheck_paie_remise_requete_ecrire_prive(uuid,uuid,text,uuid[])
from public,anon,authenticated;
alter function public.encheck_paie_verrou_historique_prive(uuid) owner to postgres;
alter function public.encheck_paie_remise_requete_lire_prive(uuid,uuid) owner to postgres;
alter function public.encheck_paie_remise_requete_ecrire_prive(uuid,uuid,text,uuid[]) owner to postgres;
grant execute on function
  public.encheck_paie_verrou_historique_prive(uuid),
  public.encheck_paie_remise_requete_lire_prive(uuid,uuid),
  public.encheck_paie_remise_requete_ecrire_prive(uuid,uuid,text,uuid[])
to encheck_paie_rpc_executor;

-- Ces fonctions SECURITY DEFINER n'appartiennent ni à un rôle Auth ni à un
-- propriétaire de table, et ne contournent donc pas la RLS de employee_payslips.
revoke all on function
  public.encheck_paie_remettre_lot_v1(uuid,uuid,jsonb,boolean),
  public.encheck_paie_bulletin_retirer_v1(uuid,uuid,date,date)
from public,anon,authenticated;
alter function public.encheck_paie_remettre_lot_v1(uuid,uuid,jsonb,boolean) owner to encheck_paie_rpc_executor;
alter function public.encheck_paie_bulletin_retirer_v1(uuid,uuid,date,date) owner to encheck_paie_rpc_executor;
-- Après le transfert, seule l'ACL accordée par le propriétaire persiste.
set role encheck_paie_rpc_executor;
grant execute on function
  public.encheck_paie_remettre_lot_v1(uuid,uuid,jsonb,boolean),
  public.encheck_paie_bulletin_retirer_v1(uuid,uuid,date,date)
to authenticated;
reset role;
grant encheck_paie_rpc_executor to postgres with set false;
revoke create on schema public from encheck_paie_rpc_executor;

-- Les rôles personnalisés refusent les RPC non répertoriées. Enregistrer les
-- deux points d'entrée après définition afin que seuls leurs corps revus passent.
do $$ begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name,fingerprint)
    select p.proname,md5(pg_get_functiondef(p.oid))
      from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname in ('encheck_paie_remettre_lot_v1','encheck_paie_bulletin_retirer_v1')
    on conflict(name) do update set fingerprint=excluded.fingerprint;
  end if;
end $$;

notify pgrst,'reload schema';
commit;
