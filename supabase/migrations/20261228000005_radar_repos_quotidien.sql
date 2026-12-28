-- Persistance serveur des contrôles de repos quotidien mesurés.
-- Une valeur de réglage produit un constat de configuration, jamais un verdict légal.
begin;

alter table public.radar_notification_preferences
  drop constraint if exists radar_notification_preferences_signal_code_check;
alter table public.radar_notification_preferences
  add constraint radar_notification_preferences_signal_code_check check (signal_code in (
    'absence_non_declaree', 'repos_insuffisant', 'repos_quotidien', 'plafond_hebdomadaire',
    'borne_muette', 'salarie_silencieux', 'double_badge', 'echeance_paie',
    'pointage_manque', 'demande_heures_supplementaires', 'anomalie_pointage',
    'echeance_contrat', 'all'
  ));

create or replace function public.radar_repos_quotidien_enregistrer(
  p_entreprise uuid,
  p_employe uuid,
  p_date_locale date,
  p_sortie timestamptz,
  p_reprise timestamptz,
  p_heures numeric,
  p_minimum numeric,
  p_origine text,
  p_regle_id uuid,
  p_date_effet date,
  p_pays text,
  p_fuseau text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_id uuid;
  v_data jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'worker Radar requis' using errcode = '42501';
  end if;
  if p_entreprise is null or p_employe is null or p_date_locale is null
     or p_sortie is null or p_reprise is null or p_reprise <= p_sortie
     or p_heures is null or p_minimum is null or p_minimum <= 0 or p_minimum > 24
     or p_heures < 0 or p_heures >= p_minimum or p_origine is null or p_origine not in ('entreprise','employe','contrat','reglage_pointage')
     or (p_pays is not null and p_pays !~ '^[A-Z]{2}$') then
    raise exception 'preuve de repos quotidien invalide' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employees e
    where e.id=p_employe and e.enterprise_id=p_entreprise and e.is_active is true) then
    raise exception 'employé actif de cette entreprise requis' using errcode = '42501';
  end if;

  v_data := jsonb_build_object(
    'source_status','complete', 'source_code','attendances_real_badges',
    'window_start',p_sortie, 'window_end',p_reprise,
    'observed_rest_hours',p_heures, 'configured_minimum_hours',p_minimum,
    'threshold_origin',p_origine, 'threshold_rule_id',p_regle_id,
    'threshold_effective_date',p_date_effet, 'jurisdiction_code',p_pays,
    'timezone',coalesce(nullif(p_fuseau,''),'UTC'),
    'interpretation','Écart observé inférieur au réglage configuré. Ce signal ne constitue pas une conclusion juridique.'
  );

  insert into public.radar_signals (
    enterprise_id,signal_code,family,horizon,severity,target_type,target_id,
    title,detail,recommended_action,detected_at,valid_until,dedupe_key,data,
    source_status,source_code,jurisdiction_code,legal_rule_key,legal_rule_version,
    legal_effective_date,legal_reference,source_observed_at
  ) values (
    p_entreprise,'repos_quotidien','presence','now','warning','employee',p_employe,
    'Repos quotidien inférieur au réglage',
    format('Écart observé : %s h; réglage configuré : %s h. Vérifiez les pointages et le contexte applicable.',p_heures,p_minimum),
    jsonb_build_object('label','Vérifier les pointages','kind','route','payload',jsonb_build_object('path','/pointages','employee_id',p_employe)),
    now(),now()+interval '24 hours',
    p_employe::text || ':' || p_date_locale::text,
    v_data,'complete','attendances_real_badges',p_pays,null,null,null,null,now()
  )
  on conflict (enterprise_id,signal_code,dedupe_key) where status='open'
  do update set detected_at=excluded.detected_at,valid_until=excluded.valid_until,
    title=excluded.title,detail=excluded.detail,data=excluded.data,
    source_status=excluded.source_status,source_code=excluded.source_code,
    jurisdiction_code=excluded.jurisdiction_code,source_observed_at=excluded.source_observed_at
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.radar_repos_quotidien_enregistrer(uuid,uuid,date,timestamptz,timestamptz,numeric,numeric,text,uuid,date,text,text) from public, anon, authenticated;
grant execute on function public.radar_repos_quotidien_enregistrer(uuid,uuid,date,timestamptz,timestamptz,numeric,numeric,text,uuid,date,text,text) to service_role;

create or replace function public.radar_repos_quotidien_resoudre(p_entreprise uuid,p_employe uuid)
returns integer language plpgsql security definer
set search_path=pg_catalog,public,auth as $$
declare v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'worker Radar requis' using errcode='42501';
  end if;
  if not exists(select 1 from public.employees e where e.id=p_employe and e.enterprise_id=p_entreprise and e.is_active is true) then
    raise exception 'employé actif de cette entreprise requis' using errcode='42501';
  end if;
  update public.radar_signals set status='resolved',resolved_at=now()
   where enterprise_id=p_entreprise and signal_code='repos_quotidien'
     and target_type='employee' and target_id=p_employe and status='open';
  get diagnostics v_count=row_count;
  update public.radar_notification_deliveries set status='cancelled',updated_at=now()
   where signal_id in (select id from public.radar_signals where enterprise_id=p_entreprise
     and signal_code='repos_quotidien' and target_type='employee' and target_id=p_employe and status='resolved')
     and status='pending';
  return v_count;
end;
$$;
revoke all on function public.radar_repos_quotidien_resoudre(uuid,uuid) from public,anon,authenticated;
grant execute on function public.radar_repos_quotidien_resoudre(uuid,uuid) to service_role;
commit;
