-- Correctif de droits : utilise le helper SECURITY DEFINER prévu pour les rôles
-- personnalisés et distingue les actions read/create/update/delete.
begin;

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
  end loop;
end $$;

-- Les permissions personnalisées sont vérifiées par le helper SECURITY DEFINER
-- déjà autorisé aux administrateurs. Ne jamais appeler directement
-- encheck_custom_has_permission depuis une politique RLS : son EXECUTE est
-- volontairement révoqué pour éviter de l’exposer comme RPC.
create or replace function public.encheck_custom_row_allowed(
  p_table text,
  p_action text,
  p_row jsonb
)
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

  module_name := case p_table
    when 'employees' then 'employees'
    when 'employee_reporting_lines' then 'employees'
    when 'enterprise_org_levels' then 'employees'
    when 'enterprise_org_units' then 'employees'
    when 'employee_org_unit_assignments' then 'employees'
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
  if p_row->>'manager_employee_id' is not null then
    select e.enterprise_id into linked_enterprise
      from public.employees e where e.id = (p_row->>'manager_employee_id')::uuid;
    if linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if p_row->>'unit_id' is not null then
    select u.enterprise_id into linked_enterprise
      from public.enterprise_org_units u where u.id = (p_row->>'unit_id')::uuid;
    if linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if p_row->>'level_id' is not null then
    select l.enterprise_id into linked_enterprise
      from public.enterprise_org_levels l where l.id = (p_row->>'level_id')::uuid;
    if linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if p_row->>'parent_unit_id' is not null then
    select u.enterprise_id into linked_enterprise
      from public.enterprise_org_units u where u.id = (p_row->>'parent_unit_id')::uuid;
    if linked_enterprise is distinct from enterprise then return false; end if;
  end if;
  if enterprise is null then return false; end if;
  return public.encheck_custom_has_permission(module_name, p_action, enterprise);
end;
$$;

revoke all on function public.encheck_custom_row_allowed(text, text, jsonb) from public, anon;
grant execute on function public.encheck_custom_row_allowed(text, text, jsonb) to authenticated;

-- Chaque action est contrôlée séparément : les rôles personnalisés connaissent
-- read/create/update/delete, et non un droit générique « write ».
alter table public.employee_reporting_lines enable row level security;
alter table public.enterprise_org_levels enable row level security;
alter table public.enterprise_org_units enable row level security;
alter table public.employee_org_unit_assignments enable row level security;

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
    execute format(
      'create policy %I on public.%I for select to authenticated using (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_custom_row_allowed(%L, ''read'', to_jsonb(%I))
       )',
      v_table || '_read', v_table, v_table, v_table
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_custom_row_allowed(%L, ''create'', to_jsonb(%I))
       )',
      v_table || '_create', v_table, v_table, v_table
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_custom_row_allowed(%L, ''read'', to_jsonb(%I))
       ) with check (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_custom_row_allowed(%L, ''update'', to_jsonb(%I))
       )',
      v_table || '_update', v_table, v_table, v_table, v_table, v_table
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and public.encheck_custom_row_allowed(%L, ''delete'', to_jsonb(%I))
       )',
      v_table || '_delete', v_table, v_table, v_table
    );
  end loop;
end $$;

commit;
