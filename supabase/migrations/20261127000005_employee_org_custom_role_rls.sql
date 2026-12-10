-- Restaure la garde générale des rôles personnalisés sans retirer ses règles
-- existantes, puis applique une garde dédiée à l’organigramme.
begin;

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

-- Garde spécifique : conserve l’isolation entreprise entre les différents IDs liés.
create or replace function public.encheck_employee_org_row_allowed(p_table text, p_action text, p_row jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  enterprise uuid;
  linked_enterprise uuid;
  actor uuid;
begin
  if p_table not in (
    'employee_reporting_lines', 'enterprise_org_levels',
    'enterprise_org_units', 'employee_org_unit_assignments'
  ) then return false; end if;
  if public.encheck_custom_role_id() is null then return true; end if;
  if not public.encheck_admin_channel_allowed() then return false; end if;
  select id into strict actor from public.admins where user_id = auth.uid() and is_active is true;

  enterprise := nullif(p_row->>'enterprise_id', '')::uuid;
  if p_row->>'employee_id' is not null then
    select e.enterprise_id into linked_enterprise from public.employees e
     where e.id = (p_row->>'employee_id')::uuid;
    if linked_enterprise is null or linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if p_row->>'manager_employee_id' is not null then
    select e.enterprise_id into linked_enterprise from public.employees e
     where e.id = (p_row->>'manager_employee_id')::uuid;
    if linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if p_row->>'unit_id' is not null then
    select u.enterprise_id into linked_enterprise from public.enterprise_org_units u
     where u.id = (p_row->>'unit_id')::uuid;
    if linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if p_row->>'level_id' is not null then
    select l.enterprise_id into linked_enterprise from public.enterprise_org_levels l
     where l.id = (p_row->>'level_id')::uuid;
    if linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if p_row->>'parent_unit_id' is not null then
    select u.enterprise_id into linked_enterprise from public.enterprise_org_units u
     where u.id = (p_row->>'parent_unit_id')::uuid;
    if linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if enterprise is null then return false; end if;
  return public.encheck_custom_has_permission('employees', p_action, enterprise);
end;
$$;

revoke all on function public.encheck_employee_org_row_allowed(text, text, jsonb) from public, anon;
grant execute on function public.encheck_employee_org_row_allowed(text, text, jsonb) to authenticated;

-- Remplace les anciennes politiques par des contrôles d’accès spécifiques à chaque action.
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'employee_reporting_lines',
    'enterprise_org_levels',
    'enterprise_org_units',
    'employee_org_unit_assignments'
  ] loop
    execute format('drop policy if exists %I on public.%I', v_table || '_read', v_table);
    execute format('drop policy if exists %I on public.%I', v_table || '_write', v_table);
    execute format('drop policy if exists %I on public.%I', v_table || '_create', v_table);
    execute format('drop policy if exists %I on public.%I', v_table || '_update', v_table);
    execute format('drop policy if exists %I on public.%I', v_table || '_delete', v_table);

    execute format(
      'create policy %I on public.%I for select to authenticated using (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_employee_org_row_allowed(%L, ''read'', to_jsonb(%I))
       )',
      v_table || '_read', v_table, v_table, v_table
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_employee_org_row_allowed(%L, ''create'', to_jsonb(%I))
       )',
      v_table || '_create', v_table, v_table, v_table
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_employee_org_row_allowed(%L, ''read'', to_jsonb(%I))
       ) with check (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_employee_org_row_allowed(%L, ''update'', to_jsonb(%I))
       )',
      v_table || '_update', v_table, v_table, v_table, v_table, v_table
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_employee_org_row_allowed(%L, ''delete'', to_jsonb(%I))
       )',
      v_table || '_delete', v_table, v_table, v_table
    );
  end loop;
end $$;

commit;
