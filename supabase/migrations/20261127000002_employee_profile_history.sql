-- Historique append-only des changements de la fiche salarié.
-- Les événements sont capturés en base afin que les écritures venant de
-- l'annuaire, de la fiche 360, du portail ou d'un futur workflow soient couvertes.

begin;

do $$
begin
  if to_regclass('public.employees') is null then
    raise exception 'La table public.employees est absente.';
  end if;
  if to_regprocedure('public.current_admin_id()') is null
     or to_regprocedure('public.admin_has_access_to_enterprise(uuid)') is null
     or to_regprocedure('public.encheck_custom_role_id()') is null
     or to_regprocedure('public.encheck_custom_has_permission(text,text,uuid)') is null
     or to_regprocedure('public.encheck_employe_courant()') is null then
    raise exception 'Les fonctions de contrôle d’accès administrateur sont requises.';
  end if;
end $$;

create table if not exists public.encheck_employee_change_events (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null,
  employee_id uuid not null,
  action text not null check (action in ('created', 'updated', 'deactivated', 'reactivated', 'deleted')),
  actor_user_id uuid,
  actor_type text not null check (actor_type in ('admin', 'employee', 'system')),
  changed_fields jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create index if not exists encheck_employee_change_events_employee_idx
  on public.encheck_employee_change_events (enterprise_id, employee_id, occurred_at desc, id desc);

alter table public.encheck_employee_change_events enable row level security;
revoke all on public.encheck_employee_change_events from public, anon, authenticated;

create or replace function public.encheck_employee_change_events_immutable()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'Le journal des modifications est immuable.' using errcode = '42501';
end;
$$;

revoke all on function public.encheck_employee_change_events_immutable() from public, anon, authenticated;
drop trigger if exists encheck_employee_change_events_immutable on public.encheck_employee_change_events;
create trigger encheck_employee_change_events_immutable
  before update or delete on public.encheck_employee_change_events
  for each row execute function public.encheck_employee_change_events_immutable();

create or replace function public.encheck_employee_audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_before jsonb := '{}'::jsonb;
  v_after jsonb := '{}'::jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_key text;
  v_old_value jsonb;
  v_new_value jsonb;
  v_sensitive boolean;
  v_employee_id uuid;
  v_enterprise_id uuid;
  v_actor uuid := auth.uid();
  v_actor_type text := 'system';
  v_action text;
begin
  if tg_op <> 'INSERT' then v_before := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_after := to_jsonb(new); end if;

  v_employee_id := coalesce(nullif(v_after->>'id', '')::uuid, nullif(v_before->>'id', '')::uuid);
  v_enterprise_id := coalesce(nullif(v_after->>'enterprise_id', '')::uuid, nullif(v_before->>'enterprise_id', '')::uuid);

  if v_employee_id is null or v_enterprise_id is null then
    raise exception 'Impossible de tracer une fiche employé sans identifiant et entreprise.';
  end if;

  if public.current_admin_id() is not null then
    v_actor_type := 'admin';
  elsif public.encheck_employe_courant() is not null then
    v_actor_type := 'employee';
  end if;

  if tg_op = 'INSERT' then
    v_action := 'created';
  elsif tg_op = 'DELETE' then
    v_action := 'deleted';
  elsif v_before->>'is_active' = 'true' and v_after->>'is_active' = 'false' then
    v_action := 'deactivated';
  elsif v_before->>'is_active' = 'false' and v_after->>'is_active' = 'true' then
    v_action := 'reactivated';
  else
    v_action := 'updated';
  end if;

  for v_key in
    select keys.key
      from (
        select jsonb_object_keys(v_before) as key
        union
        select jsonb_object_keys(v_after) as key
      ) keys
     where keys.key not in ('created_at', 'updated_at')
     order by keys.key
  loop
    v_old_value := v_before->v_key;
    v_new_value := v_after->v_key;
    if v_old_value is distinct from v_new_value then
      v_sensitive := v_key = any(array[
        'pin', 'pin_hash', 'password', 'password_hash', 'machine_pin',
        'qr_token', 'user_id', 'national_id_number', 'cnps_number',
        'tax_id_number', 'date_of_birth', 'place_of_birth',
        'marital_status', 'dependents_count'
      ]::text[])
      or lower(v_key) ~ '(pin|password|token|secret|hash|biometric|face|national_id|cnps|tax_id|birth|marital|dependents|iban|bank|salary|social_security|health)';

      v_changes := v_changes || jsonb_build_object(
        v_key,
        jsonb_build_object(
          'before', case when v_sensitive and v_old_value is not null then to_jsonb('[masqué]'::text) else v_old_value end,
          'after', case when v_sensitive and v_new_value is not null then to_jsonb('[masqué]'::text) else v_new_value end,
          'sensitive', v_sensitive
        )
      );
    end if;
  end loop;

  -- Ignore les PATCH qui ne changent que updated_at, sans fabriquer de faux événement.
  if v_changes = '{}'::jsonb then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  insert into public.encheck_employee_change_events (
    enterprise_id, employee_id, action, actor_user_id, actor_type, changed_fields
  ) values (
    v_enterprise_id, v_employee_id, v_action, v_actor, v_actor_type, v_changes
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.encheck_employee_audit_trigger() from public, anon, authenticated;
drop trigger if exists encheck_employee_profile_audit on public.employees;
create trigger encheck_employee_profile_audit
  after insert or update or delete on public.employees
  for each row execute function public.encheck_employee_audit_trigger();

create or replace function public.encheck_employee_change_history(
  p_employee_id uuid,
  p_limit integer default 50
)
returns table (
  id bigint,
  action text,
  actor_type text,
  actor_label text,
  changed_fields jsonb,
  occurred_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin_id uuid := public.current_admin_id();
  v_enterprise_id uuid;
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
begin
  if v_admin_id is null then
    raise exception 'Accès réservé aux administrateurs.' using errcode = '42501';
  end if;

  select e.enterprise_id into v_enterprise_id
    from public.employees e
   where e.id = p_employee_id;

  if v_enterprise_id is null then
    raise exception 'Fiche employé introuvable.' using errcode = '22023';
  end if;
  if not public.admin_has_access_to_enterprise(v_enterprise_id) then
    raise exception 'Accès refusé à cette entreprise.' using errcode = '42501';
  end if;
  if public.encheck_custom_role_id() is not null
     and not public.encheck_custom_has_permission('employees', 'read', v_enterprise_id) then
    raise exception 'Votre rôle ne permet pas de consulter les fiches employé.' using errcode = '42501';
  end if;

  return query
    select ev.id,
           ev.action,
           ev.actor_type,
           case ev.actor_type
             when 'admin' then coalesce(
               nullif(trim(concat_ws(' ', admin.first_name, admin.last_name)), ''),
               'Administrateur'
             )
             when 'employee' then coalesce(
               nullif(trim(concat_ws(' ', actor_employee.first_name, actor_employee.last_name)), ''),
               'Employé'
             )
             else 'Système'
           end as actor_label,
           ev.changed_fields,
           ev.occurred_at
      from public.encheck_employee_change_events ev
      left join public.admins admin on admin.user_id = ev.actor_user_id
      left join public.employees actor_employee on actor_employee.user_id = ev.actor_user_id
     where ev.enterprise_id = v_enterprise_id
       and ev.employee_id = p_employee_id
     order by ev.occurred_at desc, ev.id desc
     limit v_limit;
end;
$$;

comment on table public.encheck_employee_change_events is
  'Journal append-only des changements des fiches employés. Les champs sensibles sont masqués avant stockage.';
comment on function public.encheck_employee_change_history(uuid, integer) is
  'Historique RH d’une fiche, accessible aux administrateurs autorisés de son entreprise et soumis aux rôles personnalisés.';

revoke all on function public.encheck_employee_change_history(uuid, integer) from public, anon;
grant execute on function public.encheck_employee_change_history(uuid, integer) to authenticated, service_role;

-- Les appels de rôles personnalisés ne sont activés qu'après revue explicite.
-- Cette fonction limite sa lecture au module employees/read et s'enregistre
-- dans la liste de revue si celle-ci est installée.
do $$
begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name, fingerprint)
    select p.proname, md5(pg_get_functiondef(p.oid))
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'encheck_employee_change_history'
    on conflict (name) do nothing;
  end if;
end $$;

commit;
