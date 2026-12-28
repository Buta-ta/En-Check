-- États personnels et préférences Radar. Le signal métier reste partagé;
-- sa lecture/report est par administrateur, sa résolution est une décision
-- métier visible des autres membres autorisés.
begin;

create table if not exists public.radar_signal_user_state (
  signal_id uuid not null references public.radar_signals(id) on delete cascade,
  admin_id uuid not null references public.admins(id) on delete cascade,
  read_at timestamptz,
  snoozed_until timestamptz,
  primary key (signal_id, admin_id),
  constraint radar_signal_snooze_finite check (snoozed_until is null or isfinite(snoozed_until))
);

create index if not exists radar_signal_user_state_admin
  on public.radar_signal_user_state (admin_id, snoozed_until);

create table if not exists public.radar_notification_preferences (
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  admin_id uuid not null references public.admins(id) on delete cascade,
  signal_code text not null check (signal_code in (
    'absence_non_declaree', 'repos_insuffisant', 'plafond_hebdomadaire',
    'borne_muette', 'salarie_silencieux', 'double_badge', 'echeance_paie',
    'pointage_manque', 'demande_heures_supplementaires', 'anomalie_pointage',
    'echeance_contrat', 'all'
  )),
  email_enabled boolean not null default false,
  push_enabled boolean not null default true,
  sound_enabled boolean not null default false,
  daily_digest_enabled boolean not null default false,
  digest_hour smallint not null default 8 check (digest_hour between 0 and 23),
  updated_at timestamptz not null default now(),
  primary key (enterprise_id, admin_id, signal_code)
);

alter table public.radar_signal_user_state enable row level security;
alter table public.radar_notification_preferences enable row level security;

-- Accès direct fermé : les RPC ci-dessous dérivent l'identité de la session,
-- vérifient MFA/canal/entreprise et ne font jamais confiance à un admin_id client.
revoke all on public.radar_signal_user_state, public.radar_notification_preferences from public, anon, authenticated;
grant all on public.radar_signal_user_state, public.radar_notification_preferences to service_role;

create policy encheck_custom_read on public.radar_signal_user_state as restrictive for select to authenticated using (false);
create policy encheck_custom_create on public.radar_signal_user_state as restrictive for insert to authenticated with check (false);
create policy encheck_custom_update on public.radar_signal_user_state as restrictive for update to authenticated using (false) with check (false);
create policy encheck_custom_delete on public.radar_signal_user_state as restrictive for delete to authenticated using (false);

create policy encheck_custom_read on public.radar_notification_preferences as restrictive for select to authenticated using (false);
create policy encheck_custom_create on public.radar_notification_preferences as restrictive for insert to authenticated with check (false);
create policy encheck_custom_update on public.radar_notification_preferences as restrictive for update to authenticated using (false) with check (false);
create policy encheck_custom_delete on public.radar_notification_preferences as restrictive for delete to authenticated using (false);

create or replace function public.radar_signal_set_personal_state(
  p_signal uuid,
  p_action text,
  p_snoozed_until timestamptz default null
)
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
    raise exception 'accès aux états Radar refusé' using errcode = '42501';
  end if;
  select s.enterprise_id into v_enterprise
    from public.radar_signals s where s.id = p_signal;
  if not found or public.admin_has_access_to_enterprise(v_enterprise) is not true then
    raise exception 'signal Radar indisponible dans ce périmètre' using errcode = '42501';
  end if;
  select a.role into v_role from public.admins a where a.id = v_admin and a.is_active is true;
  if coalesce(v_role, '') not in ('admin', 'manager', 'super_admin') then
    raise exception 'rôle non autorisé pour les états Radar' using errcode = '42501';
  end if;

  if p_action = 'read' then
    insert into public.radar_signal_user_state(signal_id, admin_id, read_at)
      values (p_signal, v_admin, now())
      on conflict (signal_id, admin_id) do update set read_at = excluded.read_at;
  elsif p_action = 'snooze' then
    if p_snoozed_until is null or p_snoozed_until <= now()
       or p_snoozed_until > now() + interval '30 days' then
      raise exception 'report requis entre maintenant et 30 jours' using errcode = '22023';
    end if;
    insert into public.radar_signal_user_state(signal_id, admin_id, snoozed_until)
      values (p_signal, v_admin, p_snoozed_until)
      on conflict (signal_id, admin_id) do update set snoozed_until = excluded.snoozed_until;
  elsif p_action = 'unsnooze' then
    insert into public.radar_signal_user_state(signal_id, admin_id, snoozed_until)
      values (p_signal, v_admin, null)
      on conflict (signal_id, admin_id) do update set snoozed_until = null;
  else
    raise exception 'action Radar inconnue' using errcode = '22023';
  end if;
end;
$$;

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
     set status = 'resolved', resolved_at = now(), resolved_by = v_admin
   where id = p_signal and status in ('open', 'acknowledged');
  if not found then
    raise exception 'signal déjà résolu ou non modifiable' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.radar_notification_preference_set(
  p_enterprise uuid,
  p_signal_code text,
  p_email_enabled boolean default false,
  p_push_enabled boolean default true,
  p_sound_enabled boolean default false,
  p_daily_digest_enabled boolean default false,
  p_digest_hour smallint default 8
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin uuid := public.current_admin_id();
  v_role text;
begin
  if v_admin is null or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.encheck_custom_role_id() is not null
     or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'accès aux préférences Radar refusé' using errcode = '42501';
  end if;
  select a.role into v_role from public.admins a where a.id = v_admin and a.is_active is true;
  if coalesce(v_role, '') not in ('admin', 'manager', 'super_admin') then
    raise exception 'rôle non autorisé pour les préférences Radar' using errcode = '42501';
  end if;
  if p_signal_code is null or p_signal_code not in (
    'absence_non_declaree', 'repos_insuffisant', 'plafond_hebdomadaire',
    'borne_muette', 'salarie_silencieux', 'double_badge', 'echeance_paie',
    'pointage_manque', 'demande_heures_supplementaires', 'anomalie_pointage',
    'echeance_contrat', 'all'
  ) or p_digest_hour is null or p_digest_hour not between 0 and 23 then
    raise exception 'préférence Radar invalide' using errcode = '22023';
  end if;

  insert into public.radar_notification_preferences (
    enterprise_id, admin_id, signal_code, email_enabled, push_enabled,
    sound_enabled, daily_digest_enabled, digest_hour, updated_at
  ) values (
    p_enterprise, v_admin, p_signal_code, coalesce(p_email_enabled, false),
    coalesce(p_push_enabled, true), coalesce(p_sound_enabled, false),
    coalesce(p_daily_digest_enabled, false), p_digest_hour, now()
  ) on conflict (enterprise_id, admin_id, signal_code) do update set
    email_enabled = excluded.email_enabled,
    push_enabled = excluded.push_enabled,
    sound_enabled = excluded.sound_enabled,
    daily_digest_enabled = excluded.daily_digest_enabled,
    digest_hour = excluded.digest_hour,
    updated_at = now();
end;
$$;

create or replace function public.radar_notification_preferences_lire(p_enterprise uuid)
returns table (
  signal_code text, email_enabled boolean, push_enabled boolean,
  sound_enabled boolean, daily_digest_enabled boolean, digest_hour smallint,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin uuid := public.current_admin_id();
begin
  if v_admin is null or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.encheck_custom_role_id() is not null
     or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'accès aux préférences Radar refusé' using errcode = '42501';
  end if;
  return query select p.signal_code, p.email_enabled, p.push_enabled,
      p.sound_enabled, p.daily_digest_enabled, p.digest_hour, p.updated_at
    from public.radar_notification_preferences p
   where p.enterprise_id = p_enterprise and p.admin_id = v_admin
   order by p.signal_code;
end;
$$;

revoke all on function public.radar_signal_set_personal_state(uuid,text,timestamptz) from public, anon;
revoke all on function public.radar_signal_resolve(uuid) from public, anon;
revoke all on function public.radar_notification_preference_set(uuid,text,boolean,boolean,boolean,boolean,smallint) from public, anon;
revoke all on function public.radar_notification_preferences_lire(uuid) from public, anon;
grant execute on function public.radar_signal_set_personal_state(uuid,text,timestamptz) to authenticated;
grant execute on function public.radar_signal_resolve(uuid) to authenticated;
grant execute on function public.radar_notification_preference_set(uuid,text,boolean,boolean,boolean,boolean,smallint) to authenticated;
grant execute on function public.radar_notification_preferences_lire(uuid) to authenticated;

commit;
