-- Un rôle non connectable porte uniquement le droit DELETE. Il hérite des
-- politiques authenticated, mais authenticated ne peut pas emprunter son rôle.
-- La fonction SECURITY DEFINER appartient à ce rôle et reste soumise à la RLS.
begin;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'encheck_push_delete_executor') then
    create role encheck_push_delete_executor nologin noinherit nobypassrls;
  end if;
end $$;
-- INHERIT est nécessaire pour que les droits et politiques authenticated
-- soient effectivement applicables à l'exécuteur.
alter role encheck_push_delete_executor inherit nologin nobypassrls;
grant authenticated to encheck_push_delete_executor;
grant usage, create on schema public to encheck_push_delete_executor;
grant select, delete on public.push_logs to encheck_push_delete_executor;
revoke delete on public.push_logs from authenticated;
create or replace function public.encheck_supprimer_push_logs(p_ids uuid[])
returns integer language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_nombre integer;
begin
  if not coalesce(public.is_super_admin(), false) or not coalesce(public.encheck_mfa_access_allowed(), false) then
    raise exception 'Suppression réservée au super-administrateur vérifié' using errcode = '42501';
  end if;
  if p_ids is null or cardinality(p_ids) < 1 or cardinality(p_ids) > 500 or array_position(p_ids, null) is not null then
    raise exception 'Choisissez entre 1 et 500 entrées valides' using errcode = '22023';
  end if;
  delete from public.push_logs where id = any(p_ids);
  get diagnostics v_nombre = row_count;
  return v_nombre;
end $$;
do $$ begin execute format('grant encheck_push_delete_executor to %I', current_user); end $$;
alter function public.encheck_supprimer_push_logs(uuid[]) owner to encheck_push_delete_executor;
do $$ begin execute format('revoke encheck_push_delete_executor from %I', current_user); end $$;
revoke create on schema public from encheck_push_delete_executor;
revoke all on function public.encheck_supprimer_push_logs(uuid[]) from public, anon;
grant execute on function public.encheck_supprimer_push_logs(uuid[]) to authenticated;
commit;
