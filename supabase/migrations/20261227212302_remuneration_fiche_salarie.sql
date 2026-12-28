-- Ne pas exposer de nouvelles rémunérations sur une table lisible sans filtre
-- d'entreprise. Cette garde bloque la migration tant que ces politiques et
-- les autorisations de colonnes n'ont pas été sécurisées et vérifiées.
do $$
begin
  if (has_table_privilege('authenticated', 'public.employees', 'SELECT')
      and exists (select 1 from pg_catalog.pg_policies
       where schemaname = 'public' and tablename = 'employees'
         and (policyname in ('Allow public read access to employees', 'Allow read access to active employees'))))
     or exists (select 1 from (values ('encheck_custom_read','SELECT'), ('encheck_custom_create','INSERT'), ('encheck_custom_update','UPDATE'), ('encheck_custom_delete','DELETE')) expected(name, command)
       where not exists (select 1 from pg_catalog.pg_policies p where p.schemaname='public' and p.tablename='employees'
         and p.policyname=expected.name and p.cmd=expected.command and p.permissive='RESTRICTIVE'
         and coalesce(p.qual, p.with_check, '') ilike '%encheck_custom_row_allowed%'))
     or not exists (select 1 from pg_catalog.pg_trigger
       where tgrelid = 'public.employees'::regclass
         and tgname = 'encheck_employees_remuneration_guard' and not tgisinternal and tgenabled <> 'D') then
    raise exception 'Migration bloquée : accès aux rémunérations employees à sécuriser avant déploiement.';
  end if;
end $$;

-- La fiche salarié porte le mode et les taux, sans modifier les bulletins.
-- Un profil unique existant permet de reprendre ses taux tels quels ; aucune
-- conversion ni copie du salaire mensuel du profil vers la fiche n'est faite.
alter table public.employees
  add column if not exists salary_type text,
  add column if not exists hourly_rate numeric,
  add column if not exists daily_rate numeric;

alter table public.employees
  add constraint employees_salary_type_check
    check (salary_type is null or salary_type in ('monthly', 'hourly', 'daily')),
  add constraint employees_hourly_rate_check check (hourly_rate is null or hourly_rate >= 0),
  add constraint employees_daily_rate_check check (daily_rate is null or daily_rate >= 0);

with profils_uniques as (
  select enterprise_id, employee_id,
         min(salary_type) as salary_type,
         max(hourly_rate) as hourly_rate,
         max(daily_rate) as daily_rate
    from public.employee_payroll_profiles
   where is_active = true
   group by enterprise_id, employee_id
  having count(*) = 1
)
update public.employees e
   set salary_type = case when p.salary_type in ('monthly', 'hourly', 'daily') then p.salary_type else null end,
       hourly_rate = case when p.hourly_rate > 0 then p.hourly_rate else null end,
       daily_rate = case when p.daily_rate > 0 then p.daily_rate else null end
  from profils_uniques p
 where p.employee_id = e.id and p.enterprise_id = e.enterprise_id
   and e.salary_type is null and e.hourly_rate is null and e.daily_rate is null;

-- Sans profil actif, une base mensuelle déjà présente indique le mode mensuel.
-- En cas de profils multiples ou incohérents, aucune décision n'est inventée.
update public.employees e
   set salary_type = 'monthly'
 where e.salary_type is null and e.salaire_base > 0
   and not exists (
     select 1 from public.employee_payroll_profiles p
      where p.employee_id = e.id and p.enterprise_id = e.enterprise_id and p.is_active = true
   );

comment on column public.employees.salary_type is 'Mode de rémunération de la fiche salarié : monthly, hourly ou daily.';
comment on column public.employees.hourly_rate is 'Taux horaire saisi ou repris sans conversion du profil de paie existant.';
comment on column public.employees.daily_rate is 'Taux journalier saisi ou repris sans conversion du profil de paie existant.';
