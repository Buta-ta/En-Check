-- Rappels de clôture uniquement quand une échéance documentée du pays
-- s'applique et que la fréquence de paie des salariés est connue.
begin;
create table if not exists public.radar_payroll_deadline_policies (
  country_code text primary key check (country_code ~ '^[A-Z]{2}$'),
  payment_frequency text not null check (payment_frequency in ('monthly')),
  deadline_days_after_period_end integer not null check (deadline_days_after_period_end between 0 and 31),
  rule_key text not null,
  rule_version text not null,
  effective_date date not null,
  source_reference text not null,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.radar_payroll_deadline_policies enable row level security;
revoke all on public.radar_payroll_deadline_policies from public,anon,authenticated;
grant all on public.radar_payroll_deadline_policies to service_role;

insert into public.radar_payroll_deadline_policies(
  country_code,payment_frequency,deadline_days_after_period_end,rule_key,rule_version,
  effective_date,source_reference,enabled
) values (
  'BJ','monthly',8,'paiement_salaire_delai_mensuel','loi-98-004-art-222',date '1998-01-27',
  'Code du travail du Bénin, loi n° 98-004 du 27 janvier 1998, art. 222; Ministère du Travail et de la Fonction Publique / Direction Générale du Travail, Code social et jurisprudence, PDF officiel: https://preprodmtfp.gouv.bj/pprod-sitewebapi/storage/docs/2411050055-881pdf.pdf',true
) on conflict(country_code) do update set
  payment_frequency=excluded.payment_frequency,
  deadline_days_after_period_end=excluded.deadline_days_after_period_end,
  rule_key=excluded.rule_key,rule_version=excluded.rule_version,
  effective_date=excluded.effective_date,source_reference=excluded.source_reference,
  enabled=excluded.enabled,updated_at=now();

create or replace function public.radar_detect_echeance_paie(
  p_enterprise uuid,
  p_now timestamptz default now()
)
returns setof public.radar_signals
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_enabled boolean:=true;
  v_tz text:='UTC';
  v_country text;
  v_frequency text;
  v_rule_key text;
  v_rule_version text;
  v_rule_source text;
  v_rule_effective date;
  v_deadline_days integer;
  v_today date;
  v_start date;
  v_end date;
  v_deadline date;
  v_budget jsonb:=public.radar_budget_attention();
  v_active integer:=0;
  v_frequency_matches integer:=0;
begin
  select coalesce(nullif(btrim(e.timezone),''),'UTC'),e.country_code
    into v_tz,v_country from public.enterprises e where e.id=p_enterprise;
  if not found then return; end if;

  select p.payment_frequency,p.deadline_days_after_period_end,p.rule_key,p.rule_version,p.source_reference,p.effective_date
    into v_frequency,v_deadline_days,v_rule_key,v_rule_version,v_rule_source,v_rule_effective
    from public.radar_payroll_deadline_policies p
   where p.country_code=v_country and p.enabled is true;
  if not found then return; end if;

  select c.enabled into v_enabled from public.radar_signal_config c
   where c.enterprise_id=p_enterprise and c.signal_code='echeance_paie';
  if v_enabled is false then return; end if;

  -- Sans fréquence connue pour chaque salarié actif, ne pas projeter une règle
  -- mensuelle sur une paie hebdomadaire/bimensuelle ou sur une donnée absente.
  select count(*)::integer,
         count(*) filter(where e.payment_frequency=v_frequency)::integer
    into v_active,v_frequency_matches
    from public.employees e where e.enterprise_id=p_enterprise and e.is_active is true;
  if v_active=0 or v_frequency_matches<>v_active then return; end if;

  v_today:=(p_now at time zone v_tz)::date;
  v_start:=(date_trunc('month',v_today)-interval '1 month')::date;
  v_end:=(date_trunc('month',v_today)-interval '1 day')::date;
  v_deadline:=v_end+v_deadline_days;

  return query
  insert into public.radar_signals(
    enterprise_id,signal_code,family,horizon,severity,target_type,target_id,
    title,detail,recommended_action,detected_at,valid_until,dedupe_key,data,
    source_status,source_code,jurisdiction_code,legal_rule_key,legal_rule_version,
    legal_effective_date,legal_reference,source_observed_at
  )
  select p_enterprise,'echeance_paie','cout','soon',
    case when v_deadline-v_today<=1 then 'critical' else 'warning' end,
    'enterprise',p_enterprise,
    format('Préparer la paie mensuelle de %s : échéance dans %s jour(s)',to_char(v_start,'MM/YYYY'),v_deadline-v_today),
    format('%s salarié(s) actif(s), %s bulletin(s) préparé(s) pour la période du %s au %s. Vérifiez les bulletins manquants avant l’échéance.',
      m.active_count,to_char(v_start,'MM/YYYY'),to_char(v_start,'DD/MM/YYYY'),to_char(v_end,'DD/MM/YYYY')),
    jsonb_build_object('label','Ouvrir les fiches de paie','kind','navigate','payload',jsonb_build_object('route','/fiches-paie')),
    p_now,(v_deadline+1)::timestamp at time zone v_tz,
    format('echeance_paie:%s',to_char(v_start,'YYYY-MM')),
    jsonb_build_object(
      'periode_debut',to_char(v_start,'YYYY-MM-DD'),'periode_fin',to_char(v_end,'YYYY-MM-DD'),
      'echeance',to_char(v_deadline,'YYYY-MM-DD'),'jours_restants',v_deadline-v_today,
      'salaries_actifs',m.active_count,'bulletins_prepares',m.payslips,
      'salaries_sans_bulletin',m.active_count-m.payslips,'timezone',v_tz,
      'payment_frequency',v_frequency,'jurisdiction_code',v_country,
      'legal_rule_key',v_rule_key,'legal_rule_version',v_rule_version,
      'legal_effective_date',v_rule_effective,'legal_reference',v_rule_source,
      'interpretation','Rappel de préparation fondé sur une fiche pays et une fréquence mensuelle vérifiée; les bulletins manquants ne prouvent pas un retard de paiement.',
      'budget',v_budget
    ),'complete','monthly_payslip_readiness',v_country,v_rule_key,v_rule_version,
    v_rule_effective,v_rule_source,p_now
  from (
    select v_active as active_count,
      (select count(distinct p.employee_id)::integer from public.employee_payslips p
       where p.enterprise_id=p_enterprise and p.period_start=v_start and coalesce(p.is_deleted,false)=false) as payslips
  ) m
  where v_deadline-v_today between 0 and 3 and m.active_count>m.payslips
  on conflict(enterprise_id,signal_code,dedupe_key) where status='open' do nothing
  returning *;
end;
$$;
revoke all on function public.radar_detect_echeance_paie(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.radar_detect_echeance_paie(uuid,timestamptz) to service_role;
commit;
