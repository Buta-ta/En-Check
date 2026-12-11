-- Consultation des informations actuelles de sa propre fiche salarié.
-- Aucun identifiant de fiche n'est accepté depuis le client.
begin;

create or replace function public.encheck_employee_own_profile()
returns table (
  employee_id uuid,
  matricule text,
  first_name text,
  last_name text,
  email text,
  phone text,
  department text,
  "position" text,
  date_of_birth date,
  place_of_birth text,
  nationality text,
  gender text,
  marital_status text,
  dependents_count integer,
  national_id_number text,
  hire_date date,
  contract_type text,
  contract_end_date date,
  professional_category text,
  echelon text,
  classification text,
  cnps_number text,
  tax_id_number text,
  manager_name text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_employee_id uuid := public.encheck_employe_courant();
begin
  if v_employee_id is null then
    raise exception 'Aucune fiche employé n’est rattachée à cette session.' using errcode = '42501';
  end if;

  return query
    select e.id,
           e.matricule::text,
           e.first_name::text,
           e.last_name::text,
           e.email::text,
           e.phone::text,
           e.department::text,
           e.position::text,
           e.date_of_birth,
           e.place_of_birth::text,
           e.nationality::text,
           e.gender::text,
           e.marital_status::text,
           e.dependents_count,
           e.national_id_number::text,
           e.hire_date,
           e.contract_type::text,
           e.contract_end_date,
           e.professional_category::text,
           e.echelon::text,
           e.classification::text,
           e.cnps_number::text,
           e.tax_id_number::text,
           nullif(trim(concat_ws(' ', manager.first_name, manager.last_name)), '')::text
      from public.employees e
      left join public.employees manager
        on manager.id = e.manager_employee_id
       and manager.enterprise_id = e.enterprise_id
     where e.id = v_employee_id
       and e.is_active is true
       and coalesce(e.employee_portal_enabled, false) is true;

  if not found then
    raise exception 'L’accès à l’espace employé est désactivé.' using errcode = '42501';
  end if;
end;
$$;

comment on function public.encheck_employee_own_profile() is
  'Retourne une liste blanche des informations de la fiche du salarié connecté. Aucun identifiant n''est fourni par le client; secrets de connexion, PIN, jeton QR et données internes sont exclus.';
revoke all on function public.encheck_employee_own_profile() from public, anon;
grant execute on function public.encheck_employee_own_profile() to authenticated, service_role;

commit;
