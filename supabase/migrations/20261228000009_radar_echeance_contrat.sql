-- Raccorde l'échéance de contrat RH connue (employees.contract_end_date).
begin;
create or replace function public.radar_contrat_echeance_enregistrer(p_entreprise uuid,p_employe uuid,p_date_locale date,p_jours integer)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_due date; v_id uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'worker Radar requis' using errcode='42501'; end if;
  if p_date_locale is null or p_jours is null or p_jours<0 or p_jours>30 then
    raise exception 'fenêtre d’échéance contrat invalide' using errcode='22023'; end if;
  select e.contract_end_date into v_due from public.employees e
   where e.id=p_employe and e.enterprise_id=p_entreprise and e.is_active is true;
  if not found or v_due is null or v_due<p_date_locale or v_due>p_date_locale+30 then
    raise exception 'échéance contractuelle absente ou hors fenêtre' using errcode='22023'; end if;
  insert into public.radar_signals(
    enterprise_id,signal_code,family,horizon,severity,target_type,target_id,title,detail,recommended_action,
    detected_at,valid_until,dedupe_key,data,source_status,source_code,jurisdiction_code,source_observed_at
  ) select p_entreprise,'echeance_contrat','rh',case when p_jours<=7 then 'soon' else 'month' end,
    'info','employee',p_employe,'Date de fin de contrat à vérifier',
    format('La fiche RH indique le %s (%s jour(s)). Vérifiez la date et les démarches prévues avec le responsable RH.',to_char(v_due,'DD/MM/YYYY'),p_jours),
    jsonb_build_object('label','Vérifier le dossier salarié','kind','route','payload',jsonb_build_object('path','/employees','employee_id',p_employe)),
    now(),(v_due+1)::timestamp at time zone coalesce(nullif(e.timezone,''),'UTC'),
    p_employe::text || ':' || v_due::text,
    jsonb_build_object('contract_end_date',v_due,'days_remaining',p_jours,'source','employees.contract_end_date',
      'country_code',e.country_code,'interpretation','Rappel de vérification du dossier, pas une conclusion sur le renouvellement ou la fin juridique du contrat.'),
    'complete','employee_contract_end_date',e.country_code,now()
    from public.enterprises e where e.id=p_entreprise
  on conflict (enterprise_id,signal_code,dedupe_key) where status='open'
  do update set detail=excluded.detail,horizon=excluded.horizon,detected_at=excluded.detected_at,
    valid_until=excluded.valid_until,data=excluded.data,source_observed_at=excluded.source_observed_at
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.radar_contrat_echeance_enregistrer(uuid,uuid,date,integer) from public,anon,authenticated;
grant execute on function public.radar_contrat_echeance_enregistrer(uuid,uuid,date,integer) to service_role;

create or replace function public.radar_contrat_echeance_resoudre(p_entreprise uuid,p_employe uuid)
returns integer language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'worker Radar requis' using errcode='42501'; end if;
  update public.radar_signals set status='resolved',resolved_at=now()
   where enterprise_id=p_entreprise and signal_code='echeance_contrat' and target_id=p_employe and status='open';
  get diagnostics v_count=row_count;
  update public.radar_notification_deliveries set status='cancelled',updated_at=now()
   where status='pending' and signal_id in (select id from public.radar_signals where enterprise_id=p_entreprise
     and signal_code='echeance_contrat' and target_id=p_employe and status='resolved');
  return v_count;
end $$;
revoke all on function public.radar_contrat_echeance_resoudre(uuid,uuid) from public,anon,authenticated;
grant execute on function public.radar_contrat_echeance_resoudre(uuid,uuid) to service_role;
commit;
