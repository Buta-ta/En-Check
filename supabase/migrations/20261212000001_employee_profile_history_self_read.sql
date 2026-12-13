-- Lecture par un salarié de son propre historique, sans exposer les champs
-- sensibles stockés dans le journal administrateur.
begin;

create or replace function public.encheck_employee_own_change_history(p_limit integer default 50)
returns table (
  action text,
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
  v_employee_id uuid := public.encheck_employe_courant();
  v_enterprise_id uuid;
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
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

  return query
    select ev.action,
           case ev.actor_type
             when 'admin' then coalesce(
               nullif(trim(concat_ws(' ', admin.first_name, admin.last_name)), ''),
               'Administration'
             )
             when 'employee' then 'Salarié'
             else 'Système'
           end as actor_label,
           coalesce((
             select jsonb_object_agg(entry.key, entry.value)
               from jsonb_each(ev.changed_fields) entry
              where entry.key = any(array[
                'first_name', 'last_name', 'email', 'phone', 'address', 'city',
                'department', 'position', 'employment_type', 'hire_date',
                'contract_start_date', 'contract_end_date', 'matricule'
              ]::text[])
           ), '{}'::jsonb) as changed_fields,
           ev.occurred_at
      from public.encheck_employee_change_events ev
      left join public.admins admin on admin.user_id = ev.actor_user_id
     where ev.enterprise_id = v_enterprise_id
       and ev.employee_id = v_employee_id
     order by ev.occurred_at desc, ev.id desc
     limit v_limit;
end;
$$;

comment on function public.encheck_employee_own_change_history(integer) is
  'Historique de son propre dossier salarié. Déduit le salarié de la session et ne renvoie que les champs explicitement autorisés.';
revoke all on function public.encheck_employee_own_change_history(integer) from public, anon;
grant execute on function public.encheck_employee_own_change_history(integer) to authenticated, service_role;

commit;
