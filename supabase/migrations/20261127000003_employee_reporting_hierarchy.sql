-- Organisation matricielle et unités configurables.
-- `employees.manager_employee_id` reste la ligne hiérarchique principale,
-- compatible avec les fiches existantes. Les autres responsabilités sont
-- conservées séparément ; les unités n'impliquent pas automatiquement un lien.
begin;

alter table public.employees
  add column if not exists manager_employee_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.employees'::regclass
       and conname = 'employees_manager_employee_id_fkey'
  ) then
    alter table public.employees
      add constraint employees_manager_employee_id_fkey
      foreign key (manager_employee_id)
      references public.employees(id)
      on delete set null;
  end if;
end $$;

create index if not exists employees_enterprise_manager_idx
  on public.employees (enterprise_id, manager_employee_id, last_name, first_name);

-- Lignes secondaires : le responsable principal reste dans employees pour
-- compatibilité. Le type explicite évite de confondre management, projet et appui.
create table if not exists public.employee_reporting_lines (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  manager_employee_id uuid not null references public.employees(id) on delete cascade,
  relationship_type text not null default 'functional'
    check (relationship_type in ('functional', 'project', 'temporary', 'other')),
  label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_reporting_lines_not_self check (employee_id <> manager_employee_id),
  constraint employee_reporting_lines_unique unique (employee_id, manager_employee_id, relationship_type)
);
create index if not exists employee_reporting_lines_employee_idx
  on public.employee_reporting_lines (enterprise_id, employee_id);
create index if not exists employee_reporting_lines_manager_idx
  on public.employee_reporting_lines (enterprise_id, manager_employee_id);

-- Niveaux et unités propres à chaque entreprise (ex. site > secteur > service).
create table if not exists public.enterprise_org_levels (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enterprise_org_levels_name_not_empty check (length(trim(name)) > 0),
  constraint enterprise_org_levels_unique_name unique (enterprise_id, name)
);

create table if not exists public.enterprise_org_units (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  level_id uuid not null references public.enterprise_org_levels(id) on delete restrict,
  parent_unit_id uuid references public.enterprise_org_units(id) on delete restrict,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enterprise_org_units_name_not_empty check (length(trim(name)) > 0),
  constraint enterprise_org_units_not_self_parent check (id <> parent_unit_id),
  constraint enterprise_org_units_unique_name unique (enterprise_id, parent_unit_id, name)
);
create index if not exists enterprise_org_units_parent_idx
  on public.enterprise_org_units (enterprise_id, parent_unit_id, sort_order, name);

-- Un salarié peut être membre de plusieurs unités ; une seule affectation
-- principale. Un responsable d'unité est un rôle d'affectation, pas un lien
-- de reporting implicite.
create table if not exists public.employee_org_unit_assignments (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  unit_id uuid not null references public.enterprise_org_units(id) on delete restrict,
  assignment_role text not null default 'member'
    check (assignment_role in ('member', 'lead')),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_org_unit_assignments_unique unique (employee_id, unit_id)
);
create unique index if not exists employee_org_unit_one_primary_idx
  on public.employee_org_unit_assignments (employee_id) where is_primary;
create index if not exists employee_org_unit_assignments_unit_idx
  on public.employee_org_unit_assignments (enterprise_id, unit_id, assignment_role);

-- Toutes les relations manager/responsable restent dans la même entreprise,
-- et aucune combinaison de lignes principales + secondaires ne peut boucler.
create or replace function public.encheck_employee_reporting_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_employee_id uuid;
  v_manager_id uuid;
  v_enterprise_id uuid;
  v_employee_enterprise uuid;
  v_manager_enterprise uuid;
  v_cursor uuid;
begin
  if tg_table_name = 'employees' then
    if tg_op = 'UPDATE'
       and new.manager_employee_id is not distinct from old.manager_employee_id
       and new.enterprise_id is not distinct from old.enterprise_id then
      return new;
    end if;
    v_employee_id := new.id;
    v_manager_id := new.manager_employee_id;
    v_enterprise_id := new.enterprise_id;
  else
    if tg_op = 'UPDATE'
       and new.employee_id is not distinct from old.employee_id
       and new.manager_employee_id is not distinct from old.manager_employee_id
       and new.enterprise_id is not distinct from old.enterprise_id then
      return new;
    end if;
    v_employee_id := new.employee_id;
    v_manager_id := new.manager_employee_id;
    v_enterprise_id := new.enterprise_id;
  end if;

  perform pg_advisory_xact_lock(hashtext('encheck-employee-org'), hashtext(coalesce(v_enterprise_id::text, '')));

  if tg_table_name = 'employees' then
    v_employee_enterprise := new.enterprise_id;
  else
    select e.enterprise_id into v_employee_enterprise
      from public.employees e where e.id = v_employee_id;
  end if;
  select e.enterprise_id into v_manager_enterprise
    from public.employees e where e.id = v_manager_id;

  if v_employee_enterprise is null then
    raise exception 'Le salarié rattaché est introuvable.' using errcode = '23503';
  end if;
  if v_manager_id is not null and v_manager_enterprise is null then
    raise exception 'Le responsable choisi est introuvable.' using errcode = '23503';
  end if;
  if tg_table_name = 'employees'
     and tg_op = 'UPDATE'
     and new.enterprise_id is distinct from old.enterprise_id
     and (
       exists (select 1 from public.employees e where e.manager_employee_id = new.id)
       or exists (select 1 from public.employee_reporting_lines r where r.employee_id = new.id or r.manager_employee_id = new.id)
       or exists (select 1 from public.employee_org_unit_assignments a where a.employee_id = new.id)
     ) then
    raise exception 'Réaffectez les responsables directs, rattachements matriciels et unités avant de déplacer cet employé.' using errcode = '23514';
  end if;

  if v_manager_id is null then return new; end if;
  if v_manager_id = v_employee_id then
    raise exception 'Un employé ne peut pas être son propre responsable.' using errcode = '23514';
  end if;
  if v_manager_enterprise is distinct from v_employee_enterprise
     or v_enterprise_id is distinct from v_employee_enterprise then
    raise exception 'Les salariés liés doivent appartenir à la même entreprise.' using errcode = '23514';
  end if;

  -- Marche depuis le responsable sélectionné vers ses propres responsables.
  -- UNION (et non UNION ALL) rend le parcours sûr même si des données anciennes
  -- contiennent déjà une boucle.
  with recursive chemin(id) as (
    select v_manager_id
    union
    select liens.manager_id
      from (
        select e.id as employee_id, e.manager_employee_id as manager_id
          from public.employees e
         where e.enterprise_id = v_enterprise_id
           and e.manager_employee_id is not null
           and e.id <> v_employee_id
        union
        select r.employee_id, r.manager_employee_id
          from public.employee_reporting_lines r
         where r.enterprise_id = v_enterprise_id
           and r.employee_id <> v_employee_id
      ) liens
      join chemin c on c.id = liens.employee_id
  )
  select c.id into v_cursor from chemin c where c.id = v_employee_id limit 1;
  if found then
    raise exception 'Cette relation créerait une boucle dans les responsabilités.' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.encheck_employee_reporting_guard() from public, anon, authenticated;
drop trigger if exists encheck_employee_manager_guard on public.employees;
create trigger encheck_employee_reporting_guard_employee
  before insert or update of manager_employee_id, enterprise_id on public.employees
  for each row execute function public.encheck_employee_reporting_guard();
create trigger encheck_employee_reporting_guard_line
  before insert or update of employee_id, manager_employee_id, enterprise_id on public.employee_reporting_lines
  for each row execute function public.encheck_employee_reporting_guard();

-- Vérifie entreprise, niveaux parent/enfant, et absence de boucle dans les unités.
create or replace function public.encheck_org_unit_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_unit_enterprise uuid;
  v_unit_order integer;
  v_parent_enterprise uuid;
  v_parent_order integer;
  v_cursor uuid;
begin
  if tg_table_name = 'employee_org_unit_assignments' then
    select u.enterprise_id into v_unit_enterprise from public.enterprise_org_units u where u.id = new.unit_id;
    select e.enterprise_id into v_parent_enterprise from public.employees e where e.id = new.employee_id;
    if v_unit_enterprise is null or v_parent_enterprise is distinct from v_unit_enterprise
       or new.enterprise_id is distinct from v_unit_enterprise then
      raise exception 'Le salarié et son unité doivent appartenir à la même entreprise.' using errcode = '23514';
    end if;
    return new;
  end if;

  select l.enterprise_id, l.sort_order into v_unit_enterprise, v_unit_order
    from public.enterprise_org_levels l where l.id = new.level_id;
  if v_unit_enterprise is null or new.enterprise_id is distinct from v_unit_enterprise then
    raise exception 'Le niveau doit appartenir à la même entreprise que l’unité.' using errcode = '23514';
  end if;
  if new.parent_unit_id is null then return new; end if;

  select u.enterprise_id, l.sort_order into v_parent_enterprise, v_parent_order
    from public.enterprise_org_units u
    join public.enterprise_org_levels l on l.id = u.level_id
   where u.id = new.parent_unit_id;
  if v_parent_enterprise is null or v_parent_enterprise is distinct from new.enterprise_id then
    raise exception 'L’unité parente doit appartenir à la même entreprise.' using errcode = '23514';
  end if;
  if v_parent_order >= v_unit_order then
    raise exception 'Le niveau de l’unité parente doit précéder celui de son enfant.' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and new.parent_unit_id is distinct from old.parent_unit_id then
    with recursive descendants(id) as (
      select new.id
      union
      select child.id from public.enterprise_org_units child join descendants d on child.parent_unit_id = d.id
    )
    select d.id into v_cursor from descendants d where d.id = new.parent_unit_id limit 1;
    if found then raise exception 'Cette relation créerait une boucle entre unités.' using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.encheck_org_unit_guard() from public, anon, authenticated;
create trigger encheck_org_unit_guard
  before insert or update of enterprise_id, level_id, parent_unit_id
  on public.enterprise_org_units
  for each row execute function public.encheck_org_unit_guard();
create trigger encheck_employee_org_assignment_guard
  before insert or update of enterprise_id, employee_id, unit_id
  on public.employee_org_unit_assignments
  for each row execute function public.encheck_org_unit_guard();

create or replace function public.encheck_org_level_order_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1
      from public.enterprise_org_units child
      join public.enterprise_org_units parent on parent.id = child.parent_unit_id
      join public.enterprise_org_levels child_level on child_level.id = child.level_id
      join public.enterprise_org_levels parent_level on parent_level.id = parent.level_id
     where child.enterprise_id = new.enterprise_id
       and (case when child.level_id = new.id then new.sort_order else child_level.sort_order end)
           <= (case when parent.level_id = new.id then new.sort_order else parent_level.sort_order end)
  ) then
    raise exception 'Le nouvel ordre placerait un niveau parent après ou au même rang que son enfant.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.encheck_org_level_order_guard() from public, anon, authenticated;
create trigger encheck_org_level_order_guard
  before update of sort_order on public.enterprise_org_levels
  for each row execute function public.encheck_org_level_order_guard();

-- Toute écriture requiert un administrateur autorisé pour l’entreprise.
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
         and (public.encheck_custom_role_id() is null
              or public.encheck_custom_has_permission(''employees'', ''read'', enterprise_id))
       )',
      v_table || '_read', v_table
    );
    execute format(
      'create policy %I on public.%I for all to authenticated using (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and (public.encheck_custom_role_id() is null
              or public.encheck_custom_has_permission(''employees'', ''write'', enterprise_id))
       ) with check (
         public.current_admin_id() is not null
         and public.admin_has_access_to_enterprise(enterprise_id)
         and (public.encheck_custom_role_id() is null
              or public.encheck_custom_has_permission(''employees'', ''write'', enterprise_id))
       )',
      v_table || '_write', v_table
    );
  end loop;
end $$;

grant select, insert, update, delete on public.employee_reporting_lines to authenticated;
grant select, insert, update, delete on public.enterprise_org_levels to authenticated;
grant select, insert, update, delete on public.enterprise_org_units to authenticated;
grant select, insert, update, delete on public.employee_org_unit_assignments to authenticated;

-- Les changements de lignes secondaires sont également visibles dans le journal RH.
create or replace function public.encheck_employee_reporting_audit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_employee_id uuid;
  v_enterprise_id uuid;
  v_actor uuid := auth.uid();
  v_actor_type text := 'system';
  v_before jsonb := '{}'::jsonb;
  v_after jsonb := '{}'::jsonb;
  v_fields jsonb;
begin
  if tg_op = 'DELETE' then
    v_employee_id := old.employee_id;
    v_enterprise_id := old.enterprise_id;
  else
    v_employee_id := new.employee_id;
    v_enterprise_id := new.enterprise_id;
  end if;
  if tg_op <> 'INSERT' then
    v_before := jsonb_build_object(
      'manager_employee_id', old.manager_employee_id,
      'relationship_type', old.relationship_type,
      'label', old.label
    );
  end if;
  if tg_op <> 'DELETE' then
    v_after := jsonb_build_object(
      'manager_employee_id', new.manager_employee_id,
      'relationship_type', new.relationship_type,
      'label', new.label
    );
  end if;
  if public.current_admin_id() is not null then
    v_actor_type := 'admin';
  elsif public.encheck_employe_courant() is not null then
    v_actor_type := 'employee';
  end if;
  v_fields := jsonb_build_object(
    'responsabilites_secondaires', jsonb_build_object(
      'before', case when v_before = '{}'::jsonb then null else v_before end,
      'after', case when v_after = '{}'::jsonb then null else v_after end,
      'sensitive', false
    )
  );
  insert into public.encheck_employee_change_events (
    enterprise_id, employee_id, action, actor_user_id, actor_type, changed_fields
  ) values (
    v_enterprise_id, v_employee_id,
    case when tg_op = 'INSERT' then 'updated' when tg_op = 'DELETE' then 'updated' else 'updated' end,
    v_actor, v_actor_type, v_fields
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.encheck_employee_reporting_audit() from public, anon, authenticated;
drop trigger if exists encheck_employee_reporting_audit on public.employee_reporting_lines;
create trigger encheck_employee_reporting_audit
  after insert or update or delete on public.employee_reporting_lines
  for each row execute function public.encheck_employee_reporting_audit();

comment on column public.employees.manager_employee_id is
  'Ligne hiérarchique principale. Les rattachements fonctionnels, projets et autres sont dans employee_reporting_lines.';
comment on table public.employee_reporting_lines is
  'Rattachements secondaires typés ; indépendants de l’appartenance aux unités organisationnelles.';
comment on table public.enterprise_org_levels is
  'Niveaux d’organisation personnalisables par entreprise et ordonnés.';
comment on table public.enterprise_org_units is
  'Unités hiérarchiques personnalisables par entreprise ; leur responsable n’est pas automatiquement un manager des membres.';
comment on table public.employee_org_unit_assignments is
  'Affectations d’un salarié à une ou plusieurs unités, avec rôle de membre ou responsable et une unité principale.';

commit;
