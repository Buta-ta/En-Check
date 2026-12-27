-- Lien explicite uniquement : aucune absence n'est créée ni modifiée ici.
-- Une absence peut être liée à un accident ; plusieurs absences peuvent
-- représenter un arrêt et ses prolongations. Les deux lignes doivent concerner
-- exactement le même salarié et la même entreprise.
create unique index if not exists work_accidents_identite_lien_idx
  on public.work_accidents (id, employee_id, enterprise_id);
create unique index if not exists absences_identite_lien_idx
  on public.absences (id, employee_id, enterprise_id);

create table public.accident_absence_liens (
  absence_id uuid primary key,
  accident_id uuid not null,
  employee_id uuid not null,
  enterprise_id uuid not null,
  created_at timestamptz not null default now(),
  constraint accident_absence_absence_fk
    foreign key (absence_id, employee_id, enterprise_id)
    references public.absences (id, employee_id, enterprise_id) on delete cascade,
  constraint accident_absence_accident_fk
    foreign key (accident_id, employee_id, enterprise_id)
    references public.work_accidents (id, employee_id, enterprise_id) on delete restrict
);
create index accident_absence_liens_accident_idx on public.accident_absence_liens (accident_id);
comment on table public.accident_absence_liens is
  'Association volontaire entre un accident et une absence existante ; aucune création ni déclaration automatique.';

alter table public.accident_absence_liens enable row level security;
revoke all on public.accident_absence_liens from public, anon, authenticated;
grant select, insert, delete on public.accident_absence_liens to authenticated;

-- Les sous-requêtes restent soumises aux droits et RLS des deux tables.
-- Un accès à la seule page Absences ne doit pas révéler un accident.
create policy accident_absence_select on public.accident_absence_liens
  for select to authenticated using (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and exists (select 1 from public.work_accidents a where a.id = accident_absence_liens.accident_id and a.employee_id = accident_absence_liens.employee_id and a.enterprise_id = accident_absence_liens.enterprise_id)
    and exists (select 1 from public.absences b where b.id = accident_absence_liens.absence_id and b.employee_id = accident_absence_liens.employee_id and b.enterprise_id = accident_absence_liens.enterprise_id)
  );
create policy accident_absence_insert on public.accident_absence_liens
  for insert to authenticated with check (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and exists (select 1 from public.work_accidents a where a.id = accident_absence_liens.accident_id and a.employee_id = accident_absence_liens.employee_id and a.enterprise_id = accident_absence_liens.enterprise_id)
    and exists (select 1 from public.absences b where b.id = accident_absence_liens.absence_id and b.employee_id = accident_absence_liens.employee_id and b.enterprise_id = accident_absence_liens.enterprise_id)
    and public.encheck_custom_row_allowed('work_accidents', 'update', jsonb_build_object('id', accident_id, 'employee_id', employee_id, 'enterprise_id', enterprise_id))
    and public.encheck_custom_row_allowed('absences', 'update', jsonb_build_object('id', absence_id, 'employee_id', employee_id, 'enterprise_id', enterprise_id))
  );
create policy accident_absence_delete on public.accident_absence_liens
  for delete to authenticated using (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and exists (select 1 from public.work_accidents a where a.id = accident_absence_liens.accident_id and a.employee_id = accident_absence_liens.employee_id and a.enterprise_id = accident_absence_liens.enterprise_id)
    and exists (select 1 from public.absences b where b.id = accident_absence_liens.absence_id and b.employee_id = accident_absence_liens.employee_id and b.enterprise_id = accident_absence_liens.enterprise_id)
    and public.encheck_custom_row_allowed('work_accidents', 'update', jsonb_build_object('id', accident_id, 'employee_id', employee_id, 'enterprise_id', enterprise_id))
    and public.encheck_custom_row_allowed('absences', 'update', jsonb_build_object('id', absence_id, 'employee_id', employee_id, 'enterprise_id', enterprise_id))
  );
