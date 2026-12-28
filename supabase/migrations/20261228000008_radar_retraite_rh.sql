-- Persiste les rappels préparatoires RH retraite déjà calculés côté client.
begin;
alter table public.radar_notification_preferences
  drop constraint if exists radar_notification_preferences_signal_code_check;
alter table public.radar_notification_preferences
  add constraint radar_notification_preferences_signal_code_check check (signal_code in (
    'absence_non_declaree','repos_insuffisant','repos_quotidien','plafond_hebdomadaire','alerte_hebdo_niveau2',
    'borne_muette','salarie_silencieux','double_badge','echeance_paie','echeance_retraite',
    'pointage_manque','demande_heures_supplementaires','anomalie_pointage','echeance_contrat','all'
  ));

create or replace function public.radar_retraite_rappel_enregistrer(
  p_entreprise uuid,p_employe uuid,p_type text,p_milestone date,p_delais integer[],p_message text,p_verified boolean
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_id uuid; v_dedupe text; v_state text;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'worker Radar requis' using errcode='42501'; end if;
  if p_type is null or p_type not in ('confirmed','verify','year_only','missing') or p_message is null or length(p_message)>500
     or p_delais is null or cardinality(p_delais)<1 or cardinality(p_delais)>6 or not (p_delais <@ ARRAY[1,2,3,6,9,12,18,24])
     or exists(select 1 from unnest(p_delais) m where m<1 or m>24) or p_verified is null
     or coalesce(p_verified,false) and p_type<>'confirmed'
     or p_type='confirmed' and (p_milestone is null or p_verified is not true) then
    raise exception 'rappel RH retraite invalide' using errcode='22023';
  end if;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id
    where e.id=p_employe and e.enterprise_id=p_entreprise and e.is_active is true and ent.country_code='BJ') then
    raise exception 'salarié actif BJ requis' using errcode='42501';
  end if;
  v_dedupe := p_employe::text || ':' || p_type || ':' || coalesce(p_milestone::text,'no-date');
  v_state := case when p_verified then 'complete' else 'partial' end;
  update public.radar_signals set status='resolved',resolved_at=now()
   where enterprise_id=p_entreprise and signal_code='echeance_retraite' and target_id=p_employe
     and status='open' and dedupe_key<>v_dedupe;
  update public.radar_notification_deliveries set status='cancelled',updated_at=now()
   where status='pending' and signal_id in (select id from public.radar_signals where enterprise_id=p_entreprise
     and signal_code='echeance_retraite' and target_id=p_employe and status='resolved');
  insert into public.radar_signals(
    enterprise_id,signal_code,family,horizon,severity,target_type,target_id,title,detail,recommended_action,
    detected_at,valid_until,dedupe_key,data,source_status,source_code,jurisdiction_code,source_observed_at
  ) values (
    p_entreprise,'echeance_retraite','rh','month','info','employee',p_employe,
    case p_type when 'confirmed' then 'Préparer le dossier retraite' else 'Vérification RH retraite à prévoir' end,
    p_message,jsonb_build_object('label','Vérifier le dossier RH','kind','route','payload',jsonb_build_object('path','/retraite-cnss','employee_id',p_employe)),
    now(),coalesce(p_milestone::timestamptz,now())+interval '90 days',v_dedupe,
    jsonb_build_object('type',p_type,'milestone_date',p_milestone,'lead_months',p_delais,'birth_date_verified',p_verified,
      'jurisdiction_code','BJ','interpretation','Rappel RH préparatoire, ni décision d’admissibilité ni calcul de pension.'),
    v_state,'employee_retirement_tracking','BJ',now()
  ) on conflict (enterprise_id,signal_code,dedupe_key) where status='open'
  do update set detail=excluded.detail,detected_at=excluded.detected_at,valid_until=excluded.valid_until,data=excluded.data,
    source_status=excluded.source_status,source_observed_at=excluded.source_observed_at
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.radar_retraite_rappel_enregistrer(uuid,uuid,text,date,integer[],text,boolean) from public,anon,authenticated;
grant execute on function public.radar_retraite_rappel_enregistrer(uuid,uuid,text,date,integer[],text,boolean) to service_role;

create or replace function public.radar_retraite_rappels_resoudre(p_entreprise uuid,p_employe uuid)
returns integer language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'worker Radar requis' using errcode='42501'; end if;
  update public.radar_signals set status='resolved',resolved_at=now()
   where enterprise_id=p_entreprise and signal_code='echeance_retraite' and target_id=p_employe and status='open';
  get diagnostics v_count=row_count;
  update public.radar_notification_deliveries set status='cancelled',updated_at=now()
   where status='pending' and signal_id in (select id from public.radar_signals where enterprise_id=p_entreprise
     and signal_code='echeance_retraite' and target_id=p_employe and status='resolved');
  return v_count;
end $$;
revoke all on function public.radar_retraite_rappels_resoudre(uuid,uuid) from public,anon,authenticated;
grant execute on function public.radar_retraite_rappels_resoudre(uuid,uuid) to service_role;
commit;
