-- Ne rétablit que les droits Paie déjà attribués, avec les mêmes contrôles
-- de session et de cohérence entreprise/salarié que les autres tables.
begin;
do $guard$
declare actuel text;
begin
  select p.prosrc into strict actuel from pg_catalog.pg_proc p
   where p.oid = 'public.encheck_custom_row_allowed(text,text,jsonb)'::regprocedure;
  if btrim(actuel) <> btrim($original$
declare
  module_name text;
  enterprise uuid;
  linked_enterprise uuid;
  actor uuid;
begin
  if public.encheck_custom_role_id() is null then return true; end if;
  if not public.encheck_admin_channel_allowed() then return false; end if;
  select id into strict actor from public.admins where user_id = auth.uid() and is_active is true;

  if p_action = 'read' then
    if p_table = 'admins' then return p_row->>'id' = actor::text; end if;
    if p_table = 'admin_account_events' then return p_row->>'target_id' = actor::text; end if;
    if p_table = 'admin_entreprises' then return p_row->>'admin_id' = actor::text; end if;
    if p_table = 'enterprises' then
      return exists (
        select 1 from public.admin_permission_roles r, jsonb_array_elements(r.grants) g
         where r.id = public.encheck_custom_role_id()
           and g->>'enterprise_id' = p_row->>'id'
      );
    end if;
  end if;

  module_name := case p_table
    when 'employees' then 'employees'
    when 'attendances' then 'attendance'
    when 'work_schedules' then 'planning'
    when 'employee_payslips' then 'payroll'
    when 'cnss_declarations' then 'payroll'
    when 'work_accidents' then 'payroll'
    when 'payroll_bonuses' then 'payroll'
    when 'payroll_deductions' then 'payroll'
    when 'tasks' then 'tasks'
    when 'teams' then 'tasks'
    else null
  end;
  if module_name is null then return false; end if;

  enterprise := nullif(p_row->>'enterprise_id', '')::uuid;
  if p_row->>'employee_id' is not null then
    select e.enterprise_id into linked_enterprise
      from public.employees e where e.id = (p_row->>'employee_id')::uuid;
    if linked_enterprise is null or (enterprise is not null and linked_enterprise <> enterprise) then return false; end if;
    enterprise := coalesce(enterprise, linked_enterprise);
  end if;
  if p_row->>'assigned_employee_id' is not null then
    select e.enterprise_id into linked_enterprise
      from public.employees e where e.id = (p_row->>'assigned_employee_id')::uuid;
    if linked_enterprise is null or linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if p_row->>'team_id' is not null then
    select t.enterprise_id into linked_enterprise
      from public.teams t where t.id = (p_row->>'team_id')::uuid;
    if linked_enterprise is null or linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if enterprise is null then return false; end if;
  return public.encheck_custom_has_permission(module_name, p_action, enterprise);
end;
$original$) then
    raise exception 'La garde des rôles personnalisés a changé : audit requis avant migration.';
  end if;
end $guard$;

create or replace function public.encheck_custom_row_allowed(p_table text, p_action text, p_row jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  module_name text;
  enterprise uuid;
  linked_enterprise uuid;
  actor uuid;
begin
  if public.encheck_custom_role_id() is null then return true; end if;
  if not public.encheck_admin_channel_allowed() then return false; end if;
  select id into strict actor from public.admins where user_id = auth.uid() and is_active is true;

  if p_action = 'read' then
    if p_table = 'admins' then return p_row->>'id' = actor::text; end if;
    if p_table = 'admin_account_events' then return p_row->>'target_id' = actor::text; end if;
    if p_table = 'admin_entreprises' then return p_row->>'admin_id' = actor::text; end if;
    if p_table = 'enterprises' then
      return exists (
        select 1 from public.admin_permission_roles r, jsonb_array_elements(r.grants) g
         where r.id = public.encheck_custom_role_id()
           and g->>'enterprise_id' = p_row->>'id'
      );
    end if;
  end if;

  module_name := case p_table
    when 'employees' then 'employees'
    when 'attendances' then 'attendance'
    when 'work_schedules' then 'planning'
    when 'employee_payslips' then 'payroll'
    when 'cnss_declarations' then 'payroll'
    when 'work_accidents' then 'payroll'
    when 'employee_allowances' then 'payroll'
    when 'employee_deductions' then 'payroll'
    when 'payroll_bonuses' then 'payroll'
    when 'payroll_deductions' then 'payroll'
    when 'tasks' then 'tasks'
    when 'teams' then 'tasks'
    else null
  end;
  if module_name is null then return false; end if;

  enterprise := nullif(p_row->>'enterprise_id', '')::uuid;
  if p_row->>'employee_id' is not null then
    select e.enterprise_id into linked_enterprise
      from public.employees e where e.id = (p_row->>'employee_id')::uuid;
    if linked_enterprise is null or (enterprise is not null and linked_enterprise <> enterprise) then return false; end if;
    enterprise := coalesce(enterprise, linked_enterprise);
  end if;
  if p_row->>'assigned_employee_id' is not null then
    select e.enterprise_id into linked_enterprise
      from public.employees e where e.id = (p_row->>'assigned_employee_id')::uuid;
    if linked_enterprise is null or linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if p_row->>'team_id' is not null then
    select t.enterprise_id into linked_enterprise
      from public.teams t where t.id = (p_row->>'team_id')::uuid;
    if linked_enterprise is null or linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if enterprise is null then return false; end if;
  return public.encheck_custom_has_permission(module_name, p_action, enterprise);
end;
$$;
commit;
