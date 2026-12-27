-- Un accident contient des données RH sensibles. Les anciennes politiques
-- permissives utilisaient un prédicat qui renvoie true hors rôle personnalisé.
-- Restreindre aux administrateurs connectés, à leur entreprise et à leur MFA.
begin;
revoke all on public.work_accidents from public, anon;
revoke delete, truncate, references, trigger on public.work_accidents from authenticated;

drop policy if exists work_accidents_read on public.work_accidents;
drop policy if exists work_accidents_create on public.work_accidents;
drop policy if exists work_accidents_update on public.work_accidents;

create policy work_accidents_read on public.work_accidents as restrictive for select to authenticated using (
  public.current_admin_id() is not null
  and public.admin_has_access_to_enterprise(enterprise_id)
  and public.encheck_admin_channel_allowed()
  and public.encheck_mfa_access_allowed()
  and public.encheck_custom_row_allowed('work_accidents', 'read', to_jsonb(work_accidents.*))
);
create policy work_accidents_create on public.work_accidents as restrictive for insert to authenticated with check (
  public.current_admin_id() is not null
  and public.admin_has_access_to_enterprise(enterprise_id)
  and public.encheck_admin_channel_allowed()
  and public.encheck_mfa_access_allowed()
  and public.encheck_custom_row_allowed('work_accidents', 'create', to_jsonb(work_accidents.*))
  and exists (select 1 from public.employees e where e.id = work_accidents.employee_id and e.enterprise_id = work_accidents.enterprise_id)
);
create policy work_accidents_update on public.work_accidents as restrictive for update to authenticated using (
  public.current_admin_id() is not null
  and public.admin_has_access_to_enterprise(enterprise_id)
  and public.encheck_admin_channel_allowed()
  and public.encheck_mfa_access_allowed()
  and public.encheck_custom_row_allowed('work_accidents', 'update', to_jsonb(work_accidents.*))
) with check (
  public.current_admin_id() is not null
  and public.admin_has_access_to_enterprise(enterprise_id)
  and public.encheck_admin_channel_allowed()
  and public.encheck_mfa_access_allowed()
  and public.encheck_custom_row_allowed('work_accidents', 'update', to_jsonb(work_accidents.*))
  and exists (select 1 from public.employees e where e.id = work_accidents.employee_id and e.enterprise_id = work_accidents.enterprise_id)
);
-- Les garde-fous restrictifs restent applicables même si une autre politique
-- permissive est ajoutée plus tard ; ces trois politiques ouvrent les opérations
-- uniquement en combinaison avec les contrôles ci-dessus.
create policy work_accidents_read_eligible on public.work_accidents for select to authenticated using (true);
create policy work_accidents_create_eligible on public.work_accidents for insert to authenticated with check (true);
create policy work_accidents_update_eligible on public.work_accidents for update to authenticated using (true) with check (true);
notify pgrst, 'reload schema';
commit;
