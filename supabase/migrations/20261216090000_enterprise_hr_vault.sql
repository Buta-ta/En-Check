-- Lecture globale du coffre : même périmètre que les fiches individuelles.
begin;

alter table public.employee_hr_documents
  add column if not exists folder_name text
  check (folder_name is null or length(trim(folder_name)) between 1 and 80);

create or replace function public.encheck_admin_enterprise_profile_corrections(p_enterprise_id uuid)
returns table (
  request_id uuid, employee_id uuid, employee_name text,
  requested_changes jsonb, original_values jsonb, employee_note text,
  status text, created_at timestamptz, review_note text, reviewed_at timestamptz
)
language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
begin
  if public.current_admin_id() is null
     or p_enterprise_id is null
     or not public.admin_has_access_to_enterprise(p_enterprise_id) then
    raise exception 'Accès refusé à cette entreprise.' using errcode = '42501';
  end if;
  if public.encheck_custom_role_id() is not null
     and not public.encheck_custom_has_permission('employees', 'read', p_enterprise_id) then
    raise exception 'Votre rôle ne permet pas de consulter les fiches employé.' using errcode = '42501';
  end if;
  -- Pas de limite sur les demandes en attente : le compteur doit être exact.
  -- Les 100 dernières décisions restent consultables sans choisir de salarié.
  return query
    select r.id, r.employee_id,
      nullif(trim(concat_ws(' ', e.first_name, e.last_name)), ''),
      r.requested_changes, r.original_values, r.employee_note,
      r.status, r.created_at, r.review_note, r.reviewed_at
    from public.employee_profile_correction_requests r
    join public.employees e on e.id = r.employee_id and e.enterprise_id = r.enterprise_id
    where r.enterprise_id = p_enterprise_id
      and (r.status = 'pending' or r.id in (
        select h.id from public.employee_profile_correction_requests h
        where h.enterprise_id = p_enterprise_id and h.status <> 'pending'
        order by h.created_at desc, h.id desc limit 100
      ))
    order by (r.status = 'pending') desc, r.created_at desc, r.id desc;
end;
$$;
revoke all on function public.encheck_admin_enterprise_profile_corrections(uuid) from public, anon;
grant execute on function public.encheck_admin_enterprise_profile_corrections(uuid) to authenticated, service_role;
commit;
