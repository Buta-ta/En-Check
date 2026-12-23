-- Inventaire et décisions tracées : aucune protection n'est supprimée.
-- Une décision d'écartement n'autorise pas l'établissement sur historique.
begin;
create table public.encheck_paie_conflits_decisions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  enterprise_id uuid not null,
  employee_id uuid not null,
  period_start date not null,
  period_end date not null,
  protection_id bigint not null,
  source_id text not null,
  decision text not null check (decision in ('conserver','ecarter')),
  motif text not null check (char_length(btrim(motif)) between 5 and 500),
  bulletin_observe jsonb not null,
  auteur_id uuid not null,
  cree_le timestamptz not null default clock_timestamp()
);
alter table public.encheck_paie_conflits_decisions enable row level security;
revoke all on public.encheck_paie_conflits_decisions from public, anon, authenticated;
create trigger encheck_paie_conflits_decisions_immuables
before update or delete on public.encheck_paie_conflits_decisions
for each row execute function public.encheck_paie_evenement_immuable();

-- Le brouillon est un document de travail distinct des bulletins remis :
-- aucune place du registre employee_payslips n'est consommée ou libérée.
create table public.encheck_paie_rectifications_demandes (
  request_id uuid primary key,
  enterprise_id uuid not null,
  employee_id uuid not null,
  period_start date not null,
  period_end date not null,
  original_id uuid not null references public.employee_payslips(id),
  protection_id bigint not null,
  bulletin_observe jsonb not null,
  photographie jsonb not null,
  motif text not null,
  rectification_id uuid not null unique default gen_random_uuid(),
  auteur_id uuid not null,
  cree_le timestamptz not null default clock_timestamp(),
  constraint encheck_rectification_draft_periode check (isfinite(period_start) and isfinite(period_end) and period_start<=period_end),
  constraint encheck_rectification_draft_original unique (original_id)
);
alter table public.encheck_paie_rectifications_demandes enable row level security;
revoke all on public.encheck_paie_rectifications_demandes from public,anon,authenticated;
create trigger encheck_paie_rectifications_demandes_immuables before update or delete
on public.encheck_paie_rectifications_demandes for each row execute function public.encheck_paie_evenement_immuable();

-- Finalisation et brouillon sont deux événements immuables distincts.
create table public.encheck_paie_rectifications_finalisees (
 id uuid primary key default gen_random_uuid(),
 rectification_id uuid not null unique references public.encheck_paie_rectifications_demandes(rectification_id),
 payslip_id uuid not null unique references public.employee_payslips(id),
 bulletin_revision text not null,
 finalise_par uuid not null,
 finalise_le timestamptz not null default clock_timestamp()
);
alter table public.encheck_paie_rectifications_finalisees enable row level security;
revoke all on public.encheck_paie_rectifications_finalisees from public,anon,authenticated;
create trigger encheck_paie_rectifications_finalisees_immuables before update or delete
on public.encheck_paie_rectifications_finalisees for each row execute function public.encheck_paie_evenement_immuable();

create table public.encheck_paie_rectifications_remises (
 rectification_id uuid primary key references public.encheck_paie_rectifications_finalisees(rectification_id),
 payslip_id uuid not null unique references public.employee_payslips(id),
 remis_par uuid not null,
 remis_le timestamptz not null default clock_timestamp()
);
alter table public.encheck_paie_rectifications_remises enable row level security;
revoke all on public.encheck_paie_rectifications_remises from public,anon,authenticated;
create trigger encheck_paie_rectifications_remises_immuables before update or delete
on public.encheck_paie_rectifications_remises for each row execute function public.encheck_paie_evenement_immuable();

-- Le périmètre est contrôlé côté serveur : les administrateurs et
-- super-administrateurs ne voient que leurs entreprises et avec MFA valide.
create function public.encheck_paie_conflit_autorise(p_entreprise uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select public.current_admin_id() is not null
    and public.encheck_admin_channel_allowed() is true
    and public.encheck_mfa_access_allowed() is true
    and public.encheck_custom_role_id() is null
    and public.admin_has_access_to_enterprise(p_entreprise) is true
    and exists(select 1 from public.admins a where a.id=public.current_admin_id()
      and a.is_active is true and a.role in ('admin','super_admin'));
$$;
revoke all on function public.encheck_paie_conflit_autorise(uuid) from public,anon,authenticated;

create function public.encheck_paie_conflits_lire_v1(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_lignes jsonb; v_decisions jsonb; v_rectifications jsonb;
begin
  if public.encheck_paie_conflit_autorise(p_enterprise) is not true then
    raise exception 'Accès refusé' using errcode='42501';
  end if;
  if p_employee is null or p_debut is null or p_fin is null or not isfinite(p_debut) or not isfinite(p_fin)
    or p_debut>p_fin or p_fin-p_debut>366
    or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise) then
    raise exception 'Périmètre invalide' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select coalesce(jsonb_agg(jsonb_build_object(
    'protection_id',r.id,'source_type',r.source_type,'source_id',r.source_id,
    'period_start',r.period_start,'period_end',r.period_end,
    'bulletin',case when b.id is null then null else jsonb_build_object(
      'id',b.id,'revision',b.xmin::text,'slip_number',b.slip_number,'period_start',b.period_start,'period_end',b.period_end,
      'status',b.status,'sent_at',b.sent_at,'gross_salary',b.gross_salary,'net_salary',b.net_salary,
      'employee_contributions',b.employee_contributions,'worked_hours',b.worked_hours,
      'prise_en_charge_employeur',b.prise_en_charge_employeur,
      'currency',b.currency,'is_rectification',b.is_rectification,'original_payslip_id',b.original_payslip_id,
      'version',b.version,'is_deleted',b.is_deleted,'est_vivant',b.est_vivant) end,
    'archive',case when a.id is null then null else jsonb_build_object(
      'id',a.id,'payslip_id',a.payslip_id,'motif',a.motif,'archivee_le',a.archivee_le,
      'revision',a.xmin::text,'slip_number',a.ligne->>'slip_number',
      'status',a.ligne->>'status','sent_at',a.ligne->>'sent_at',
      'gross_salary',a.ligne->'gross_salary','net_salary',a.ligne->'net_salary',
      'currency',a.ligne->>'currency','is_deleted',a.ligne->'is_deleted',
      'est_vivant',a.ligne->'est_vivant') end
  ) order by r.period_start,r.id),'[]'::jsonb) into v_lignes
  from public.encheck_planning_bulletin_periodes r
  left join public.employee_payslips b on r.source_type='bulletin' and b.id::text=r.source_id
    and b.enterprise_id=p_enterprise and b.employee_id=p_employee
  left join public.employee_payslips_archive a on r.source_type='archive' and a.id::text=r.source_id
    and a.ligne->>'enterprise_id'=p_enterprise::text and a.ligne->>'employee_id'=p_employee::text
    and a.ligne->>'period_start'=r.period_start::text and a.ligne->>'period_end'=r.period_end::text
  where r.enterprise_id=p_enterprise and r.employee_id=p_employee
    and r.period_start<=p_fin and r.period_end>=p_debut;
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'source_id',d.source_id,'decision',d.decision,
    'motif',d.motif,'auteur_id',d.auteur_id,'cree_le',d.cree_le,
    'protection_id',d.protection_id,'request_id',d.request_id) order by d.cree_le,d.id),'[]'::jsonb) into v_decisions
  from public.encheck_paie_conflits_decisions d where d.enterprise_id=p_enterprise and d.employee_id=p_employee
    and d.period_start=p_debut and d.period_end=p_fin;
  select coalesce(jsonb_agg(jsonb_build_object('id',d.rectification_id,'original_id',d.original_id,
    'protection_id',d.protection_id,'period_start',d.period_start,'period_end',d.period_end,
    'motif',d.motif,'auteur_id',d.auteur_id,'cree_le',d.cree_le,
    'statut',case when r.rectification_id is not null then 'remis' when f.id is null then 'brouillon' else 'etabli' end,
    'remis_le',r.remis_le,
    'payslip_id',f.payslip_id,'finalise_par',f.finalise_par,'finalise_le',f.finalise_le,
    'gross_salary',d.photographie->'gross_salary','net_salary',d.photographie->'net_salary',
    'employee_contributions',d.photographie->'employee_contributions','worked_hours',d.photographie->'worked_hours',
    'currency',d.photographie->>'currency') order by d.cree_le,d.rectification_id),'[]'::jsonb) into v_rectifications
  from public.encheck_paie_rectifications_demandes d
  left join public.encheck_paie_rectifications_finalisees f on f.rectification_id=d.rectification_id
  left join public.encheck_paie_rectifications_remises r on r.rectification_id=d.rectification_id
  where d.enterprise_id=p_enterprise and d.employee_id=p_employee
    and d.period_start<=p_fin and d.period_end>=p_debut;
  return jsonb_build_object('enterprise_id',p_enterprise,'employee_id',p_employee,'debut',p_debut,'fin',p_fin,
    'protections',v_lignes,'decisions',v_decisions,'rectifications',v_rectifications);
end $$;
revoke all on function public.encheck_paie_conflits_lire_v1(uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.encheck_paie_conflits_lire_v1(uuid,uuid,date,date) to authenticated;

create function public.encheck_paie_conflit_conserver_v1(
 p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,p_protection_id bigint,
 p_bulletin_observe jsonb,p_motif text,p_request_id uuid,p_confirme boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_lu jsonb; v_ligne jsonb; v_id uuid; v_existant public.encheck_paie_conflits_decisions%rowtype;
begin
  if public.encheck_paie_conflit_autorise(p_enterprise) is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
  if p_confirme is not true or p_request_id is null or p_motif is null or char_length(btrim(p_motif)) not between 5 and 500 then
    raise exception 'Confirmation et motif requis' using errcode='22023';
  end if;
  -- Deux utilisations simultanées du même identifiant, même sur des salariés
  -- différents, doivent être sérialisées avant la recherche de rejeu.
  perform pg_advisory_xact_lock(hashtextextended('paie-conflit-demande:'||p_request_id::text,0));
  -- La relecture prend le même verrou salarié que les écritures de paie.
  v_lu:=public.encheck_paie_conflits_lire_v1(p_enterprise,p_employee,p_debut,p_fin);
  select * into v_existant from public.encheck_paie_conflits_decisions where request_id=p_request_id;
  if found then
    if v_existant.enterprise_id is distinct from p_enterprise or v_existant.employee_id is distinct from p_employee
       or v_existant.period_start is distinct from p_debut or v_existant.period_end is distinct from p_fin
       or v_existant.auteur_id is distinct from public.current_admin_id()
       or v_existant.decision is distinct from 'conserver'
       or v_existant.protection_id is distinct from p_protection_id
       or v_existant.source_id is distinct from (p_bulletin_observe->>'id')
       or v_existant.bulletin_observe is distinct from p_bulletin_observe or v_existant.motif is distinct from btrim(p_motif) then
      raise exception 'Identifiant de demande déjà utilisé' using errcode='23505';
    end if;
    return jsonb_build_object('id',v_existant.id,'enregistre',true,'decision','conserver');
  end if;
  select value into v_ligne from jsonb_array_elements(v_lu->'protections')
    where (value->>'protection_id')::bigint=p_protection_id;
  if v_ligne is null or v_ligne->>'source_type'<>'bulletin' or v_ligne->'bulletin' is distinct from p_bulletin_observe
    or v_ligne->>'period_start' is distinct from p_debut::text
    or v_ligne->>'period_end' is distinct from p_fin::text
    or p_bulletin_observe->>'est_vivant' is distinct from 'true'
    or p_bulletin_observe->>'period_start' is distinct from p_debut::text
    or p_bulletin_observe->>'period_end' is distinct from p_fin::text
    or p_bulletin_observe->>'status' is distinct from 'sent'
    or p_bulletin_observe->>'sent_at' is null
    or p_bulletin_observe->>'is_deleted' is distinct from 'false' then
    raise exception 'Bulletin modifié, non remis ou non correspondant : relisez le conflit' using errcode='55000';
  end if;
  insert into public.encheck_paie_conflits_decisions(request_id,enterprise_id,employee_id,period_start,period_end,protection_id,source_id,decision,motif,bulletin_observe,auteur_id)
    values(p_request_id,p_enterprise,p_employee,p_debut,p_fin,p_protection_id,p_bulletin_observe->>'id','conserver',btrim(p_motif),p_bulletin_observe,public.current_admin_id()) returning id into v_id;
  return jsonb_build_object('id',v_id,'enregistre',true,'decision','conserver');
end $$;
revoke all on function public.encheck_paie_conflit_conserver_v1(uuid,uuid,date,date,bigint,jsonb,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.encheck_paie_conflit_conserver_v1(uuid,uuid,date,date,bigint,jsonb,text,uuid,boolean) to authenticated;
-- Une décision d'écartement qualifie une entrée identifiable du rapprochement.
-- Elle ne supprime ni l'archive ni le registre, et ne donne aucun droit d'établir.
create function public.encheck_paie_conflit_ecarter_v1(
 p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,p_protection_observee jsonb,
 p_motif text,p_request_id uuid,p_confirme boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_lu jsonb; v_ligne jsonb; v_existant public.encheck_paie_conflits_decisions%rowtype; v_id uuid; v_protection_id bigint;
begin
  if public.encheck_paie_conflit_autorise(p_enterprise) is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
  if p_confirme is not true or p_request_id is null or p_motif is null
    or char_length(btrim(p_motif)) not between 5 and 500 or jsonb_typeof(p_protection_observee) is distinct from 'object' then
    raise exception 'Confirmation et motif requis' using errcode='22023';
  end if;
  begin v_protection_id:=(p_protection_observee->>'protection_id')::bigint;
  exception when others then raise exception 'Protection invalide' using errcode='22023'; end;
  if v_protection_id is null then raise exception 'Protection invalide' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('paie-conflit-demande:'||p_request_id::text,0));
  v_lu:=public.encheck_paie_conflits_lire_v1(p_enterprise,p_employee,p_debut,p_fin);
  select * into v_existant from public.encheck_paie_conflits_decisions where request_id=p_request_id;
  if found then
    if v_existant.enterprise_id is distinct from p_enterprise or v_existant.employee_id is distinct from p_employee
      or v_existant.period_start is distinct from p_debut or v_existant.period_end is distinct from p_fin
      or v_existant.auteur_id is distinct from public.current_admin_id() or v_existant.decision is distinct from 'ecarter'
      or v_existant.protection_id is distinct from v_protection_id
      or v_existant.source_id is distinct from p_protection_observee->>'source_id'
      or v_existant.bulletin_observe is distinct from p_protection_observee or v_existant.motif is distinct from btrim(p_motif) then
      raise exception 'Identifiant de demande déjà utilisé' using errcode='23505';
    end if;
    return jsonb_build_object('id',v_existant.id,'enregistre',true,'decision','ecarter');
  end if;
  select value into v_ligne from jsonb_array_elements(v_lu->'protections') where (value->>'protection_id')::bigint=v_protection_id;
  -- Une archive doit être retrouvée et identifiée ; un bulletin encore vivant,
  -- un établissement durable ou un détail manquant ne peuvent être écartés.
  if v_ligne is distinct from p_protection_observee or (
    (v_ligne->>'source_type'='archive' and jsonb_typeof(v_ligne->'archive')='object') or
    (v_ligne->>'source_type'='bulletin' and jsonb_typeof(v_ligne->'bulletin')='object'
      and v_ligne->'bulletin'->>'est_vivant'='false' and v_ligne->'bulletin'->>'is_rectification'='false')
  ) is not true then raise exception 'Élément modifié ou non éligible : relisez le conflit' using errcode='55000'; end if;
  insert into public.encheck_paie_conflits_decisions(request_id,enterprise_id,employee_id,period_start,period_end,protection_id,source_id,decision,motif,bulletin_observe,auteur_id)
    values(p_request_id,p_enterprise,p_employee,p_debut,p_fin,v_protection_id,v_ligne->>'source_id','ecarter',btrim(p_motif),p_protection_observee,public.current_admin_id()) returning id into v_id;
  return jsonb_build_object('id',v_id,'enregistre',true,'decision','ecarter');
end $$;
revoke all on function public.encheck_paie_conflit_ecarter_v1(uuid,uuid,date,date,jsonb,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.encheck_paie_conflit_ecarter_v1(uuid,uuid,date,date,jsonb,text,uuid,boolean) to authenticated;
commit;
