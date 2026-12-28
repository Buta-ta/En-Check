-- Candidat privé non déployable : raccordement à vérifier avec les verrous Planning et RLS réels.
begin;
create function public.encheck_paie_bulletin_etablir_pret_candidat_v1(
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
revoke all on function public.encheck_paie_bulletin_etablir_pret_candidat_v1(uuid,uuid,date,date,jsonb) from public,anon,authenticated;
commit;
