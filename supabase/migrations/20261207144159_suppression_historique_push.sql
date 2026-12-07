-- Le rôle authentifié n'a que SELECT sur push_logs : la politique de
-- suppression existante ne peut donc jamais être atteinte. Rétablir ce droit
-- seul, sous RLS, sans accorder INSERT, UPDATE ou TRUNCATE.
begin;

do $$ begin
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'push_logs' and c.relrowsecurity
  ) then raise exception 'push_logs doit être protégée par RLS'; end if;
end $$;

-- Même si une autre politique permissive est ajoutée plus tard, seuls les
-- super-administrateurs actifs et dotés d'une session valide peuvent supprimer.
-- Les politiques restrictives de session, MFA et droits personnalisés restent.
drop policy if exists push_logs_supprimer_super_admin_restrictif on public.push_logs;
create policy push_logs_supprimer_super_admin_restrictif on public.push_logs
  as restrictive for delete to authenticated
  using ((select public.is_super_admin()) and (select public.encheck_mfa_access_allowed()));

-- La politique permissive est documentée ici afin que la migration soit
-- reproductible sur une base reconstruite, et non uniquement en production.
drop policy if exists push_logs_suppression_super_admin on public.push_logs;
create policy push_logs_suppression_super_admin on public.push_logs
  for delete to authenticated using ((select public.is_super_admin()));

grant delete on public.push_logs to authenticated;

-- Les 500 UUID passent dans le corps POST, pas dans une URL trop longue.
-- SECURITY INVOKER maintient les privilèges et toutes les politiques RLS.
create or replace function public.encheck_supprimer_push_logs(p_ids uuid[])
returns integer language plpgsql security invoker set search_path = pg_catalog, public as $$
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
revoke all on function public.encheck_supprimer_push_logs(uuid[]) from public, anon;
grant execute on function public.encheck_supprimer_push_logs(uuid[]) to authenticated;
commit;
