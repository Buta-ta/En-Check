-- Provenance des contrôles et file idempotente de livraison par destinataire.
-- Le signal reste dans radar_signals; l'e-mail/push n'est jamais la source
-- canonique de son existence ou de son état métier.
begin;

alter table public.radar_signals
  add column if not exists source_status text not null default 'complete'
    check (source_status in ('complete','partial','unavailable','stale')),
  add column if not exists source_code text,
  add column if not exists jurisdiction_code text
    check (jurisdiction_code is null or jurisdiction_code ~ '^[A-Z]{2}$'),
  add column if not exists legal_rule_key text,
  add column if not exists legal_rule_version text,
  add column if not exists legal_effective_date date,
  add column if not exists legal_reference text,
  add column if not exists source_observed_at timestamptz;

comment on column public.radar_signals.source_status is
  'État de la preuve/source du contrôle; unavailable ou stale ne signifie jamais absence de risque.';
comment on column public.radar_signals.jurisdiction_code is
  'Pays dont la fiche/règle a servi au signal. NULL si le signal n''a pas de fondement pays identifié.';
comment on column public.radar_signals.legal_rule_version is
  'Version de règle appliquée, quand un contrôle s''appuie sur une règle pays versionnée.';

create table if not exists public.radar_notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  signal_id uuid not null references public.radar_signals(id) on delete cascade,
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  admin_id uuid not null references public.admins(id) on delete cascade,
  channel text not null check (channel in ('email','push')),
  status text not null default 'pending' check (status in ('pending','sending','accepted','failed','uncertain','cancelled')),
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error_code text,
  provider_reference text,
  unique (signal_id, admin_id, channel)
);

create index if not exists radar_notification_deliveries_pending
  on public.radar_notification_deliveries (created_at, id)
  where status = 'pending';
create index if not exists radar_notification_deliveries_admin
  on public.radar_notification_deliveries (admin_id, created_at desc);

create table if not exists public.radar_notification_delivery_attempts (
  id bigint generated always as identity primary key,
  delivery_id uuid not null references public.radar_notification_deliveries(id) on delete cascade,
  attempt_number integer not null check (attempt_number > 0),
  outcome text not null check (outcome in ('accepted','failed','uncertain')),
  attempted_at timestamptz not null default now(),
  error_code text,
  provider_reference text,
  unique (delivery_id, attempt_number)
);

alter table public.radar_notification_deliveries enable row level security;
alter table public.radar_notification_delivery_attempts enable row level security;
revoke all on public.radar_notification_deliveries, public.radar_notification_delivery_attempts from public, anon, authenticated;
grant all on public.radar_notification_deliveries, public.radar_notification_delivery_attempts to service_role;
grant usage, select on sequence public.radar_notification_delivery_attempts_id_seq to service_role;

create policy encheck_custom_read on public.radar_notification_deliveries as restrictive for select to authenticated using (false);
create policy encheck_custom_create on public.radar_notification_deliveries as restrictive for insert to authenticated with check (false);
create policy encheck_custom_update on public.radar_notification_deliveries as restrictive for update to authenticated using (false) with check (false);
create policy encheck_custom_delete on public.radar_notification_deliveries as restrictive for delete to authenticated using (false);

create policy encheck_custom_read on public.radar_notification_delivery_attempts as restrictive for select to authenticated using (false);
create policy encheck_custom_create on public.radar_notification_delivery_attempts as restrictive for insert to authenticated with check (false);
create policy encheck_custom_update on public.radar_notification_delivery_attempts as restrictive for update to authenticated using (false) with check (false);
create policy encheck_custom_delete on public.radar_notification_delivery_attempts as restrictive for delete to authenticated using (false);

-- Prépare de façon idempotente les envois immédiats activés par le destinataire.
-- `sound_enabled` reste un réglage de présentation locale, pas un transport serveur.
create or replace function public.radar_notification_planifier(p_signal uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_signal public.radar_signals%rowtype;
  v_count integer;
begin
  select * into v_signal from public.radar_signals where id = p_signal;
  if not found or v_signal.status <> 'open' or v_signal.valid_until <= now() then
    return 0;
  end if;

  with options as (
    select distinct on (p.admin_id)
      p.admin_id,p.email_enabled as wants_email,p.push_enabled as wants_push
    from public.radar_notification_preferences p
    join public.admins a on a.id = p.admin_id and a.is_active is true
      and a.role in ('admin','manager','super_admin')
    join public.admin_entreprises ae on ae.admin_id = a.id
      and ae.enterprise_id = v_signal.enterprise_id and ae.is_active is true
    where p.enterprise_id = v_signal.enterprise_id
      and p.signal_code in (v_signal.signal_code, 'all')
    -- Une préférence explicite pour l'événement remplace le réglage général.
    order by p.admin_id,(p.signal_code = v_signal.signal_code) desc
  ), canaux as (
    select o.admin_id, c.channel
    from options o
    cross join lateral (values ('email',o.wants_email),('push',o.wants_push)) as c(channel, enabled)
    where c.enabled
  ), inserted as (
    insert into public.radar_notification_deliveries (
      signal_id, enterprise_id, admin_id, channel, idempotency_key
    )
    select p_signal, v_signal.enterprise_id, c.admin_id, c.channel,
      p_signal::text || ':' || c.admin_id::text || ':' || c.channel
    from canaux c
    on conflict (signal_id, admin_id, channel) do nothing
    returning id
  ) select count(*)::integer into v_count from inserted;

  return coalesce(v_count, 0);
end;
$$;

-- Tous les producteurs Radar (dont le cron actuel) alimentent la file à la
-- création, dès lors qu'un destinataire a activé un canal. Aucun e-mail/push
-- n'est émis par ce trigger : seul l'outbox est préparé.
create or replace function public.radar_notification_after_signal_insert()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.radar_notification_planifier(new.id);
  return new;
end;
$$;
revoke all on function public.radar_notification_after_signal_insert() from public, anon, authenticated;
drop trigger if exists radar_signal_enqueue_notifications on public.radar_signals;
create trigger radar_signal_enqueue_notifications
  after insert on public.radar_signals
  for each row execute function public.radar_notification_after_signal_insert();

-- File aussi les signaux encore ouverts au moment du déploiement. L'opération
-- est idempotente grâce aux contraintes uniques de la livraison.
select public.radar_notification_planifier(s.id)
  from public.radar_signals s
 where s.status='open' and s.valid_until > now();

-- Réclame une petite tranche atomiquement. Un job mort laisse les lignes
-- `sending` à diagnostiquer; on ne relance pas automatiquement les états incertains.
create or replace function public.radar_notification_reclamer(p_limite integer default 20)
returns setof public.radar_notification_deliveries
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_limite is null or p_limite < 1 or p_limite > 50 then
    raise exception 'limite de 1 à 50 requise' using errcode = '22023';
  end if;
  return query with selection as (
    select d.id from public.radar_notification_deliveries d
    where d.status = 'pending'
    order by d.created_at,d.id
    for update skip locked limit p_limite
  )
  update public.radar_notification_deliveries d
     set status='sending',updated_at=now()
    from selection s where d.id=s.id
  returning d.*;
end;
$$;

-- Un signal résolu ferme également ses envois encore en attente. Les tentatives
-- déjà parties restent traçables et ne sont pas réécrites rétroactivement.
create or replace function public.radar_signal_resolve(p_signal uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin uuid := public.current_admin_id();
  v_enterprise uuid;
  v_role text;
begin
  if v_admin is null or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.encheck_custom_role_id() is not null then
    raise exception 'accès à la résolution Radar refusé' using errcode = '42501';
  end if;
  select s.enterprise_id into v_enterprise from public.radar_signals s where s.id = p_signal;
  if not found or public.admin_has_access_to_enterprise(v_enterprise) is not true then
    raise exception 'signal Radar indisponible dans ce périmètre' using errcode = '42501';
  end if;
  select a.role into v_role from public.admins a where a.id = v_admin and a.is_active is true;
  if coalesce(v_role, '') not in ('admin', 'super_admin') then
    raise exception 'seul un administrateur peut résoudre un signal partagé' using errcode = '42501';
  end if;
  update public.radar_signals
     set status='resolved',resolved_at=now(),resolved_by=v_admin
   where id=p_signal and status in ('open','acknowledged');
  if not found then
    raise exception 'signal déjà résolu ou non modifiable' using errcode = '22023';
  end if;
  update public.radar_notification_deliveries
     set status='cancelled',updated_at=now()
   where signal_id=p_signal and status='pending';
end;
$$;

-- Flux authentifié : les signaux restent ouverts même s'ils ont été lus;
-- l'état personnel est joint sans exposer la table d'état.
create or replace function public.radar_signal_feed_for_admin(
  p_enterprise uuid,
  p_limit integer default 50
)
returns table (
  id uuid,signal_code text,family text,horizon text,severity text,
  target_type text,target_id uuid,title text,detail text,
  recommended_action jsonb,detected_at timestamptz,valid_until timestamptz,
  source_status text,source_code text,jurisdiction_code text,
  legal_rule_key text,legal_rule_version text,legal_effective_date date,
  legal_reference text,source_observed_at timestamptz,
  read_at timestamptz,snoozed_until timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare v_admin uuid := public.current_admin_id();
begin
  if v_admin is null or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.encheck_custom_role_id() is not null
     or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'accès au flux Radar refusé' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'limite de 1 à 200 requise' using errcode = '22023';
  end if;
  return query
    select s.id,s.signal_code,s.family,s.horizon,s.severity,s.target_type,s.target_id,
      s.title,s.detail,s.recommended_action,s.detected_at,s.valid_until,
      s.source_status,s.source_code,s.jurisdiction_code,s.legal_rule_key,
      s.legal_rule_version,s.legal_effective_date,s.legal_reference,s.source_observed_at,
      u.read_at,u.snoozed_until
    from public.radar_signals s
    left join public.radar_signal_user_state u on u.signal_id=s.id and u.admin_id=v_admin
   where s.enterprise_id=p_enterprise and s.status='open' and s.valid_until>now()
   order by case s.severity when 'critical' then 0 when 'warning' then 1 else 2 end,
      s.detected_at desc
   limit p_limit;
end;
$$;

-- Consigne le résultat de tentative de livraison sans transformer un timeout
-- incertain en échec relançable. Le worker doit explicitement décider du retry.
create or replace function public.radar_notification_tentative_enregistrer(
  p_delivery uuid,
  p_outcome text,
  p_error_code text default null,
  p_provider_reference text default null
)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_attempt integer;
  v_status text;
begin
  if p_outcome not in ('accepted','failed','uncertain') then
    raise exception 'résultat de livraison invalide' using errcode = '22023';
  end if;
  update public.radar_notification_deliveries
     set attempt_count = attempt_count + 1,
         status = p_outcome,
         updated_at = now(),
         last_error_code = case when p_outcome = 'accepted' then null else left(p_error_code,120) end,
         provider_reference = left(p_provider_reference,200)
   where id = p_delivery and status in ('pending','sending','failed')
   returning attempt_count,status into v_attempt,v_status;
  if not found then
    raise exception 'livraison absente ou dans un état non enregistrable' using errcode = '22023';
  end if;
  insert into public.radar_notification_delivery_attempts(
    delivery_id,attempt_number,outcome,error_code,provider_reference
  ) values (p_delivery,v_attempt,p_outcome,
    case when p_outcome='accepted' then null else left(p_error_code,120) end,
    left(p_provider_reference,200));
  return v_attempt;
end;
$$;

-- Retry explicite limité aux échecs certains; `uncertain` ne peut jamais être
-- réexpédié automatiquement, afin d'éviter un e-mail/push en double.
create or replace function public.radar_notification_replanifier(p_delivery uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_status text;
begin
  update public.radar_notification_deliveries
     set status='pending',updated_at=now()
   where id=p_delivery and status='failed' and attempt_count < 3
   returning status into v_status;
  return found;
end;
$$;

revoke all on function public.radar_signal_feed_for_admin(uuid,integer) from public, anon;
grant execute on function public.radar_signal_feed_for_admin(uuid,integer) to authenticated;
revoke all on function public.radar_notification_planifier(uuid) from public, anon, authenticated;
revoke all on function public.radar_notification_reclamer(integer) from public, anon, authenticated;
revoke all on function public.radar_notification_tentative_enregistrer(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.radar_notification_replanifier(uuid) from public, anon, authenticated;
revoke all on function public.radar_signal_resolve(uuid) from public, anon;
grant execute on function public.radar_notification_planifier(uuid) to service_role;
grant execute on function public.radar_notification_reclamer(integer) to service_role;
grant execute on function public.radar_notification_tentative_enregistrer(uuid,text,text,text) to service_role;
grant execute on function public.radar_notification_replanifier(uuid) to service_role;
grant execute on function public.radar_signal_resolve(uuid) to authenticated;

commit;
