-- BROUILLON NON DÉPLOYABLE : suivi de diffusion après audit des droits réels.
-- Seuls les administrateurs actifs, liés, avec identité non ambiguë et sans
-- rôle personnalisé (lesquels ne peuvent pas lire ce circuit) sont comptés.
begin;
create function public.encheck_notifications_pour_superadmin(p_enterprise uuid default null, p_limite integer default 100)
returns table(id uuid, entreprise_id uuid, entreprise_nom text, type text, titre text, gravite text,
  acte_id uuid, creee_le timestamptz, lue_par integer, administrateurs integer, lu_par_tous boolean)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if public.current_admin_id() is null or not coalesce(public.encheck_admin_channel_allowed(),false)
     or not coalesce(public.encheck_mfa_access_allowed(),false)
     or public.encheck_custom_role_id() is not null
     or not coalesce(public.encheck_est_super_admin(),false) then
    raise exception 'Trace réservée au superadministrateur' using errcode = '42501';
  end if;
  if p_limite is null or p_limite < 1 or p_limite > 100 then
    raise exception 'Limite invalide' using errcode = '22023';
  end if;
  return query
    select n.id, n.enterprise_id, e.name, n.type, n.titre, n.gravite, n.acte_id, n.creee_le,
      c.lues::integer, c.total::integer, (c.total > 0 and c.lues = c.total)
    from public.encheck_notifications_entreprise n
    join public.enterprises e on e.id = n.enterprise_id
    cross join lateral (
      select count(*) as total, count(l.admin_id) as lues
      from public.admin_entreprises ae
      join public.admins a on a.id = ae.admin_id and a.is_active is true and a.user_id is not null
      left join public.encheck_notifications_lues l on l.admin_id = a.id and l.notification_id = n.id
      where ae.enterprise_id = n.enterprise_id and ae.is_active is true
        and not exists (select 1 from public.admin_permission_bindings b where b.admin_id = a.id)
        and not exists (select 1 from public.admins other where other.user_id = a.user_id and other.id <> a.id)
    ) c
    where p_enterprise is null or n.enterprise_id = p_enterprise
    order by n.creee_le desc, n.id desc limit p_limite;
end;
$$;
revoke all on function public.encheck_notifications_pour_superadmin(uuid,integer) from public, anon;
grant execute on function public.encheck_notifications_pour_superadmin(uuid,integer) to authenticated;
commit;
