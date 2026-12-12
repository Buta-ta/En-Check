-- Self-service requests to correct a limited set of employee profile fields.
-- Employees submit proposals only; an authorized admin explicitly applies or rejects them.
begin;

create table if not exists public.employee_profile_correction_requests (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  requested_by uuid not null,
  requested_changes jsonb not null,
  original_values jsonb not null,
  employee_note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  check (jsonb_typeof(requested_changes) = 'object' and requested_changes <> '{}'::jsonb),
  check (jsonb_typeof(original_values) = 'object')
);

create index if not exists employee_profile_correction_requests_employee_idx
  on public.employee_profile_correction_requests (enterprise_id, employee_id, created_at desc);
create unique index if not exists employee_profile_correction_requests_one_pending_idx
  on public.employee_profile_correction_requests (employee_id)
  where status = 'pending';

alter table public.employee_profile_correction_requests enable row level security;
revoke all on public.employee_profile_correction_requests from public, anon, authenticated;

create or replace function public.encheck_employee_submit_profile_correction(
  p_changes jsonb,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_employee_id uuid := public.encheck_employe_courant();
  v_enterprise_id uuid;
  v_changes jsonb := '{}'::jsonb;
  v_original jsonb := '{}'::jsonb;
  v_key text;
  v_value text;
  v_old jsonb;
  v_request_id uuid;
begin
  if v_employee_id is null then
    raise exception 'Aucune fiche employé n’est rattachée à ce compte.' using errcode = '42501';
  end if;

  select e.enterprise_id into v_enterprise_id
    from public.employees e
   where e.id = v_employee_id
     and e.is_active is true
     and coalesce(e.employee_portal_enabled, false) is true;
  if v_enterprise_id is null then
    raise exception 'L’accès à l’espace employé est désactivé.' using errcode = '42501';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object'
     or p_changes = '{}'::jsonb or (select count(*) from jsonb_object_keys(p_changes)) > 13 then
    raise exception 'Choisissez au moins une information à corriger.' using errcode = '22023';
  end if;
  if length(coalesce(p_note, '')) > 1000 then
    raise exception 'Le commentaire ne peut pas dépasser 1 000 caractères.' using errcode = '22023';
  end if;

  for v_key, v_value in select entry.key, entry.value from jsonb_each_text(p_changes) as entry(key, value)
  loop
    if v_key <> all(array[
      'first_name', 'last_name', 'email', 'phone',
      'date_of_birth', 'place_of_birth', 'nationality', 'gender', 'marital_status',
      'dependents_count', 'national_id_number', 'cnps_number', 'tax_id_number'
    ]::text[]) then
      raise exception 'Un champ demandé n’est pas modifiable par ce parcours.' using errcode = '22023';
    end if;
    if jsonb_typeof(p_changes -> v_key) not in ('string', 'number', 'null')
       or (v_key <> 'dependents_count' and jsonb_typeof(p_changes -> v_key) not in ('string', 'null')) then
      raise exception 'Le format d’une valeur demandée est invalide.' using errcode = '22023';
    end if;
    if v_value is not null then v_value := nullif(btrim(v_value), ''); end if;
    if v_key in ('first_name', 'last_name') and v_value is null then
      raise exception 'Le prénom et le nom ne peuvent pas être vides.' using errcode = '22023';
    end if;
    if v_key = 'email' and v_value is not null and v_value !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'L’adresse e-mail semble invalide.' using errcode = '22023';
    end if;
    if v_key = 'date_of_birth' and v_value is not null then
      begin
        if v_value::date > current_date then
          raise exception 'La date de naissance ne peut pas être dans le futur.' using errcode = '22023';
        end if;
      exception when sqlstate '22023' then raise;
      when others then raise exception 'La date de naissance est invalide.' using errcode = '22023';
      end;
    end if;
    if v_key = 'dependents_count' and v_value is not null then
      if v_value !~ '^[0-9]{1,3}$' or v_value::integer > 100 then
        raise exception 'Le nombre de personnes à charge doit être compris entre 0 et 100.' using errcode = '22023';
      end if;
    end if;
    if v_key = 'gender' and v_value is not null and v_value not in ('M', 'F') then
      raise exception 'La valeur du genre est invalide.' using errcode = '22023';
    end if;
    if v_key = 'marital_status' and v_value is not null
       and v_value not in ('celibataire', 'marie', 'divorce', 'veuf') then
      raise exception 'La situation familiale est invalide.' using errcode = '22023';
    end if;

    select to_jsonb(e) -> v_key into v_old
      from public.employees e where e.id = v_employee_id;
    if v_old is null then
      raise exception 'Fiche employé introuvable.' using errcode = '42501';
    end if;
    v_original := v_original || jsonb_build_object(v_key, v_old);
    v_changes := v_changes || jsonb_build_object(v_key, case
      when v_value is null then 'null'::jsonb
      when v_key = 'dependents_count' then to_jsonb(v_value::integer)
      else to_jsonb(v_value)
    end);
  end loop;

  if v_changes = v_original then
    raise exception 'Les valeurs proposées sont identiques aux valeurs actuelles.' using errcode = '22023';
  end if;

  insert into public.employee_profile_correction_requests (
    enterprise_id, employee_id, requested_by, requested_changes, original_values, employee_note
  ) values (
    v_enterprise_id, v_employee_id, auth.uid(), v_changes, v_original, nullif(btrim(p_note), '')
  ) returning id into v_request_id;
  return v_request_id;
exception when unique_violation then
  raise exception 'Une demande de correction est déjà en attente pour votre dossier.' using errcode = '23505';
end;
$$;

create or replace function public.encheck_employee_own_profile_correction_requests()
returns table (
  request_id uuid,
  requested_changes jsonb,
  employee_note text,
  status text,
  created_at timestamptz,
  review_note text,
  reviewed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_employee_id uuid := public.encheck_employe_courant();
begin
  if v_employee_id is null or not exists (
    select 1 from public.employees e where e.id = v_employee_id
      and e.is_active is true and coalesce(e.employee_portal_enabled, false) is true
  ) then
    raise exception 'L’accès à l’espace employé est désactivé.' using errcode = '42501';
  end if;
  return query
    select r.id, r.requested_changes, r.employee_note, r.status, r.created_at,
           r.review_note, r.reviewed_at
      from public.employee_profile_correction_requests r
     where r.employee_id = v_employee_id
     order by r.created_at desc, r.id desc
     limit 50;
end;
$$;

create or replace function public.encheck_admin_employee_profile_correction_requests(p_employee_id uuid)
returns table (
  request_id uuid,
  employee_id uuid,
  employee_name text,
  requested_changes jsonb,
  original_values jsonb,
  employee_note text,
  status text,
  created_at timestamptz,
  review_note text,
  reviewed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_enterprise_id uuid;
begin
  if public.current_admin_id() is null then
    raise exception 'Accès réservé à l’administration.' using errcode = '42501';
  end if;
  select e.enterprise_id into v_enterprise_id from public.employees e where e.id = p_employee_id;
  if v_enterprise_id is null or not public.admin_has_access_to_enterprise(v_enterprise_id) then
    raise exception 'Accès refusé à cette fiche employé.' using errcode = '42501';
  end if;
  if public.encheck_custom_role_id() is not null
     and not public.encheck_custom_has_permission('employees', 'read', v_enterprise_id) then
    raise exception 'Votre rôle ne permet pas de consulter les fiches employé.' using errcode = '42501';
  end if;
  return query
    select r.id, r.employee_id,
           nullif(trim(concat_ws(' ', e.first_name, e.last_name)), ''),
           r.requested_changes, r.original_values, r.employee_note, r.status,
           r.created_at, r.review_note, r.reviewed_at
      from public.employee_profile_correction_requests r
      join public.employees e on e.id = r.employee_id and e.enterprise_id = r.enterprise_id
     where r.employee_id = p_employee_id and r.enterprise_id = v_enterprise_id
     order by (r.status = 'pending') desc, r.created_at desc, r.id desc
     limit 50;
end;
$$;

create or replace function public.encheck_admin_review_employee_profile_correction(
  p_request_id uuid,
  p_decision text,
  p_review_note text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin_id uuid := public.current_admin_id();
  v_request public.employee_profile_correction_requests%rowtype;
  v_employee public.employees%rowtype;
  v_key text;
  v_current jsonb;
begin
  if v_admin_id is null then
    raise exception 'Accès réservé à l’administration.' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'Décision invalide.' using errcode = '22023';
  end if;
  if length(coalesce(p_review_note, '')) > 1000 then
    raise exception 'Le commentaire ne peut pas dépasser 1 000 caractères.' using errcode = '22023';
  end if;

  select * into v_request from public.employee_profile_correction_requests
   where id = p_request_id for update;
  if not found then raise exception 'Demande introuvable.' using errcode = '22023'; end if;
  if v_request.status <> 'pending' then
    raise exception 'Cette demande a déjà été traitée.' using errcode = '22023';
  end if;
  if not public.admin_has_access_to_enterprise(v_request.enterprise_id)
     or (public.encheck_custom_role_id() is not null
         and not public.encheck_custom_has_permission('employees', 'update', v_request.enterprise_id)) then
    raise exception 'Votre rôle ne permet pas de traiter cette demande.' using errcode = '42501';
  end if;
  select * into v_employee from public.employees e
   where e.id = v_request.employee_id and e.enterprise_id = v_request.enterprise_id for update;
  if not found then raise exception 'Fiche employé introuvable.' using errcode = '22023'; end if;

  if p_decision = 'approved' then
    for v_key in select keys.key from jsonb_object_keys(v_request.requested_changes) as keys(key) loop
      v_current := to_jsonb(v_employee) -> v_key;
      if v_current is distinct from (v_request.original_values -> v_key) then
        raise exception 'Le dossier a changé depuis la demande. Actualisez la fiche avant de décider.' using errcode = '40001';
      end if;
    end loop;

    update public.employees e set
      first_name = case when v_request.requested_changes ? 'first_name' then v_request.requested_changes->>'first_name' else e.first_name end,
      last_name = case when v_request.requested_changes ? 'last_name' then v_request.requested_changes->>'last_name' else e.last_name end,
      email = case when v_request.requested_changes ? 'email' then v_request.requested_changes->>'email' else e.email end,
      phone = case when v_request.requested_changes ? 'phone' then v_request.requested_changes->>'phone' else e.phone end,
      date_of_birth = case when v_request.requested_changes ? 'date_of_birth' then nullif(v_request.requested_changes->>'date_of_birth','')::date else e.date_of_birth end,
      place_of_birth = case when v_request.requested_changes ? 'place_of_birth' then v_request.requested_changes->>'place_of_birth' else e.place_of_birth end,
      nationality = case when v_request.requested_changes ? 'nationality' then v_request.requested_changes->>'nationality' else e.nationality end,
      gender = case when v_request.requested_changes ? 'gender' then v_request.requested_changes->>'gender' else e.gender end,
      marital_status = case when v_request.requested_changes ? 'marital_status' then v_request.requested_changes->>'marital_status' else e.marital_status end,
      dependents_count = case when v_request.requested_changes ? 'dependents_count' then nullif(v_request.requested_changes->>'dependents_count','')::integer else e.dependents_count end,
      national_id_number = case when v_request.requested_changes ? 'national_id_number' then v_request.requested_changes->>'national_id_number' else e.national_id_number end,
      cnps_number = case when v_request.requested_changes ? 'cnps_number' then v_request.requested_changes->>'cnps_number' else e.cnps_number end,
      tax_id_number = case when v_request.requested_changes ? 'tax_id_number' then v_request.requested_changes->>'tax_id_number' else e.tax_id_number end
     where e.id = v_request.employee_id;
  end if;

  update public.employee_profile_correction_requests
     set status = p_decision,
         reviewed_by = v_admin_id,
         reviewed_at = now(),
         review_note = nullif(btrim(p_review_note), '')
   where id = p_request_id;
end;
$$;

comment on table public.employee_profile_correction_requests is
  'Demandes de correction de dossier proposées par le salarié et traitées explicitement par une administration autorisée.';
revoke all on function public.encheck_employee_submit_profile_correction(jsonb, text) from public, anon;
revoke all on function public.encheck_employee_own_profile_correction_requests() from public, anon;
revoke all on function public.encheck_admin_employee_profile_correction_requests(uuid) from public, anon;
revoke all on function public.encheck_admin_review_employee_profile_correction(uuid, text, text) from public, anon;
grant execute on function public.encheck_employee_submit_profile_correction(jsonb, text) to authenticated, service_role;
grant execute on function public.encheck_employee_own_profile_correction_requests() to authenticated, service_role;
grant execute on function public.encheck_admin_employee_profile_correction_requests(uuid) to authenticated, service_role;
grant execute on function public.encheck_admin_review_employee_profile_correction(uuid, text, text) to authenticated, service_role;

commit;
