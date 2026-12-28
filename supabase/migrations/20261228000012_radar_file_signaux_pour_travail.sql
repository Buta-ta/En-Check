-- File de travail Radar : preuve + état personnel + état de livraison par admin.
begin;

create or replace function public.radar_signal_worklist_for_admin(
  p_enterprise uuid,
  p_family text default null,
  p_severity text default null,
  p_limit integer default 100
)
returns table (
  id uuid,signal_code text,family text,horizon text,severity text,
  target_type text,target_id uuid,title text,detail text,recommended_action jsonb,
  detected_at timestamptz,valid_until timestamptz,data jsonb,
  source_status text,source_code text,jurisdiction_code text,
  legal_rule_key text,legal_rule_version text,legal_effective_date date,
  legal_reference text,source_observed_at timestamptz,
  read_at timestamptz,snoozed_until timestamptz,delivery_status jsonb
)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_admin uuid:=public.current_admin_id();
begin
  if v_admin is null or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.encheck_custom_role_id() is not null
     or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'accès à la file Radar refusé' using errcode='42501';
  end if;
  if p_limit is null or p_limit<1 or p_limit>200 then raise exception 'limite de 1 à 200 requise' using errcode='22023'; end if;
  if p_family is not null and p_family not in ('presence','charge','rh','cout') then raise exception 'famille invalide' using errcode='22023'; end if;
  if p_severity is not null and p_severity not in ('critical','warning','info') then raise exception 'gravité invalide' using errcode='22023'; end if;
  return query
    select s.id,s.signal_code,s.family,s.horizon,s.severity,s.target_type,s.target_id,
      s.title,s.detail,s.recommended_action,s.detected_at,s.valid_until,s.data,
      s.source_status,s.source_code,s.jurisdiction_code,s.legal_rule_key,
      s.legal_rule_version,s.legal_effective_date,s.legal_reference,s.source_observed_at,
      u.read_at,u.snoozed_until,
      coalesce((select jsonb_agg(jsonb_build_object('channel',d.channel,'status',d.status,'attempt_count',d.attempt_count,'updated_at',d.updated_at) order by d.channel)
        from public.radar_notification_deliveries d where d.signal_id=s.id and d.admin_id=v_admin),'[]'::jsonb)
    from public.radar_signals s
    left join public.radar_signal_user_state u on u.signal_id=s.id and u.admin_id=v_admin
   where s.enterprise_id=p_enterprise and s.status='open' and s.valid_until>now()
     and (p_family is null or s.family=p_family)
     and (p_severity is null or s.severity=p_severity)
   order by case s.severity when 'critical' then 0 when 'warning' then 1 else 2 end,s.detected_at desc
   limit p_limit;
end;
$$;
revoke all on function public.radar_signal_worklist_for_admin(uuid,text,text,integer) from public,anon;
grant execute on function public.radar_signal_worklist_for_admin(uuid,text,text,integer) to authenticated;
commit;
