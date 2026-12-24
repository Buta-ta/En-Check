-- Autorisation étroite pour l'historique : chaque entrée doit avoir une
-- décision d'écartement actuelle. Le registre Planning reste intact.
begin;
create function public.encheck_paie_historique_ecarte_prive(
 p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,p_etablissement uuid
) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_lu jsonb; v_item jsonb; v_decision public.encheck_paie_conflits_decisions%rowtype;
begin
 -- L'appelant prend le verrou salarié ; la lecture le reprend dans la transaction.
 v_lu:=public.encheck_paie_conflits_lire_v1(p_enterprise,p_employee,p_debut,p_fin);
 -- Un brouillon non finalisé est un conflit distinct, même si l'original
 -- a depuis été modifié ou rendu non vivant.
 if exists(select 1 from public.encheck_paie_rectifications_demandes d
   where d.enterprise_id=p_enterprise and d.employee_id=p_employee
     and d.period_start<=p_fin and d.period_end>=p_debut) then return false; end if;
 -- Un bulletin vivant interdit toujours un nouvel établissement ou une remise.
 if exists(select 1 from public.employee_payslips b where b.enterprise_id=p_enterprise and b.employee_id=p_employee
   and b.period_start<=p_fin and b.period_end>=p_debut
   and b.is_deleted is distinct from true and b.est_vivant is distinct from false) then return false; end if;
 for v_item in select value from jsonb_array_elements(v_lu->'protections') loop
   if v_item->>'source_type'='etablissement' and p_etablissement is not null
     and v_item->>'source_id'=p_etablissement::text then continue; end if;
   select * into v_decision from public.encheck_paie_conflits_decisions d
     where d.enterprise_id=p_enterprise and d.employee_id=p_employee and d.period_start=p_debut and d.period_end=p_fin
       and d.protection_id=(v_item->>'protection_id')::bigint
     order by d.cree_le desc,d.id desc limit 1;
   if not found or v_decision.decision is distinct from 'ecarter'
     or v_decision.bulletin_observe is distinct from v_item then return false; end if;
 end loop;
 return true;
end $$;
revoke all on function public.encheck_paie_historique_ecarte_prive(uuid,uuid,date,date,uuid) from public,anon,authenticated;

-- Indication UX seulement : l'écriture revérifie tout sous verrou.
create function public.encheck_paie_conflit_etablissement_possible_v1(
 p_enterprise uuid,p_employee uuid,p_debut date,p_fin date
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if public.encheck_paie_conflit_autorise(p_enterprise) is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
 if not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
   raise exception 'Salarié indisponible' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
 return jsonb_build_object('enterprise_id',p_enterprise,'employee_id',p_employee,'debut',p_debut,'fin',p_fin,
   'possible',public.encheck_paie_historique_ecarte_prive(p_enterprise,p_employee,p_debut,p_fin,null)
   and not exists(select 1 from public.encheck_planning_case_verrous v where v.enterprise_id=p_enterprise and v.employee_id=p_employee and v.jour between p_debut and p_fin)
   and not exists(select 1 from public.encheck_planning_paie_periode_verrous l where l.enterprise_id=p_enterprise and l.employee_id=p_employee
     and l.period_start<=p_fin and l.period_end>=p_debut and (l.period_start<>p_debut or l.period_end<>p_fin)));
end $$;
revoke all on function public.encheck_paie_conflit_etablissement_possible_v1(uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.encheck_paie_conflit_etablissement_possible_v1(uuid,uuid,date,date) to authenticated;

-- Reprend les contrôles existants ; seule la vérification historique change.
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
  perform public.encheck_planning_periode_bulletin_proteger(
    p_enterprise,p_employee,p_debut,p_fin,'etablissement',v_id::text);
  return jsonb_build_object('id',v_id,'employee_id',p_employee,
    'period_start',p_debut,'period_end',p_fin,'etabli',true,'etabli_le',v_etabli_le);
end $$;

create or replace function public.encheck_paie_etablissement_remettre_v1(
  p_enterprise uuid,p_etablissement uuid
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_etabli public.encheck_paie_bulletins_etablis%rowtype;
  v_remise public.encheck_paie_bulletins_remis%rowtype;
  v_snapshot jsonb;
  v_payslip uuid;
  v_remis_le timestamptz;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or p_enterprise is null or p_etablissement is null or v_role is null
    or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'Remise du bulletin établi indisponible.' using errcode='42501';
  end if;
  select * into v_etabli from public.encheck_paie_bulletins_etablis e
    where e.id=p_etablissement and e.enterprise_id=p_enterprise;
  if not found then raise exception 'Bulletin établi introuvable.' using errcode='42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended(
    'horaire-exception:'||v_etabli.enterprise_id::text||':'||v_etabli.employee_id::text,0));
  select * into v_remise from public.encheck_paie_bulletins_remis r
    where r.etablissement_id=p_etablissement;
  if found then
    return jsonb_build_object('remis',true,'deja_remis',true,
      'etablissement_id',p_etablissement,'employee_id',v_etabli.employee_id,
      'payslip_id',v_remise.payslip_id,'remis_le',v_remise.remis_le);
  end if;

  v_snapshot:=v_etabli.photographie;
  if jsonb_typeof(v_snapshot) is distinct from 'object'
    or v_snapshot->>'enterprise_id' is distinct from v_etabli.enterprise_id::text
    or v_snapshot->>'employee_id' is distinct from v_etabli.employee_id::text
    or v_snapshot->>'period_start' is distinct from v_etabli.period_start::text
    or v_snapshot->>'period_end' is distinct from v_etabli.period_end::text
    or nullif(btrim(v_snapshot->>'currency'),'') is null
    or jsonb_typeof(v_snapshot->'details') is distinct from 'object'
    or nullif(v_snapshot->>'gross_salary','') is null
    or nullif(v_snapshot->>'net_salary','') is null then
    raise exception 'Photographie du bulletin établi illisible.' using errcode='55000';
  end if;
  if public.encheck_paie_historique_ecarte_prive(v_etabli.enterprise_id,v_etabli.employee_id,
    v_etabli.period_start,v_etabli.period_end,p_etablissement) is not true then
    raise exception 'Période couverte par un autre bulletin; remise bloquée.' using errcode='23505';
  end if;

  v_remis_le:=clock_timestamp();
  insert into public.employee_payslips (
    enterprise_id,employee_id,period_start,period_end,currency,gross_salary,net_salary,
    total_earnings,total_deductions,worked_days,worked_hours,overtime_hours,overtime_amount,
    absence_days,taxable_income,income_tax,employee_contributions,employer_contributions,
    bonuses_total,deductions_total,details,is_deleted,deleted_at,deleted_by,sent_by,status,sent_at
  ) values (
    v_etabli.enterprise_id,v_etabli.employee_id,v_etabli.period_start,v_etabli.period_end,
    v_snapshot->>'currency',(v_snapshot->>'gross_salary')::numeric,(v_snapshot->>'net_salary')::numeric,
    nullif(v_snapshot->>'total_earnings','')::numeric,nullif(v_snapshot->>'total_deductions','')::numeric,
    nullif(v_snapshot->>'worked_days','')::numeric,nullif(v_snapshot->>'worked_hours','')::numeric,
    nullif(v_snapshot->>'overtime_hours','')::numeric,nullif(v_snapshot->>'overtime_amount','')::numeric,
    nullif(v_snapshot->>'absence_days','')::numeric,nullif(v_snapshot->>'taxable_income','')::numeric,
    nullif(v_snapshot->>'income_tax','')::numeric,nullif(v_snapshot->>'employee_contributions','')::numeric,
    nullif(v_snapshot->>'employer_contributions','')::numeric,nullif(v_snapshot->>'bonuses_total','')::numeric,
    nullif(v_snapshot->>'deductions_total','')::numeric,v_snapshot->'details',false,null,null,
    v_admin,'sent',v_remis_le
  ) returning id into v_payslip;
  insert into public.encheck_paie_bulletins_remis(etablissement_id,payslip_id,remis_par,remis_le)
  values(p_etablissement,v_payslip,v_admin,v_remis_le);
  return jsonb_build_object('remis',true,'deja_remis',false,
    'etablissement_id',p_etablissement,'employee_id',v_etabli.employee_id,
    'payslip_id',v_payslip,'remis_le',v_remis_le);
end $$;
revoke all on function public.encheck_paie_bulletin_etablir_v1(uuid,uuid,date,date,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
