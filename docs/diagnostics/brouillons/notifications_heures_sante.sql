-- BROUILLON NON DÉPLOYABLE. À installer après socle et file, mais jamais
-- activer avant la couverture complète des sources et l'ordonnanceur réel.
-- Une liste vide n'est valable que si la dernière relève est fraîche ET si
-- aucune révision de cette entreprise n'attend son traitement.
begin;

create function public.encheck_heures_file_saine(p_enterprise uuid)
returns boolean language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_timezone text;
  v_periode date;
begin
  select e.timezone into v_timezone from public.enterprises e where e.id = p_enterprise;
  if v_timezone is null or btrim(v_timezone) = '' then return false; end if;
  -- La planification doit avoir réellement obtenu une réponse récente du
  -- worker. Une file jadis saine ne prouve pas qu'il fonctionne encore.
  if to_regprocedure('public.encheck_heures_execution_saine()') is null then return false; end if;
  if not coalesce(public.encheck_heures_execution_saine(), false) then return false; end if;
  begin
    v_periode := date_trunc('month', clock_timestamp() at time zone v_timezone)::date;
  exception when invalid_parameter_value then
    return false;
  end;
  return exists (
    select 1 from public.encheck_notifications_heures_file f
    where f.enterprise_id = p_enterprise and f.periode = v_periode and f.statut = 'termine'
      and f.dernier_succes is not null and f.dernier_succes >= clock_timestamp() - interval '15 minutes'
      and f.dernier_succes <= clock_timestamp()
  ) and not exists (
    select 1 from public.encheck_notifications_heures_file f
    where f.enterprise_id = p_enterprise and f.statut <> 'termine'
  );
end;
$$;
revoke all on function public.encheck_heures_file_saine(uuid) from public, anon, authenticated;

-- La même API et les mêmes contrôles d'accès que le socle : l'échec de santé
-- se traduit par une erreur pour que le cadre reste neutre, pas par [].
create or replace function public.encheck_notifications_non_lues(p_enterprise uuid)
returns table (id uuid, type text, titre text, corps text, gravite text, acte_id uuid, creee_le timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if public.current_admin_id() is null or p_enterprise is null
     or not coalesce(public.encheck_admin_channel_allowed(), false)
     or not coalesce(public.encheck_mfa_access_allowed(), false)
     or public.encheck_custom_role_id() is not null
     or not coalesce(public.admin_has_access_to_enterprise(p_enterprise), false) then
    raise exception 'Accès aux notifications refusé' using errcode = '42501';
  end if;
  if not exists (select 1 from public.encheck_notifications_configuration c where c.unique_ligne and c.circuit_valide)
     or not public.encheck_heures_file_saine(p_enterprise) then
    raise exception 'Circuit de notifications indisponible' using errcode = '55000';
  end if;
  return query
    select n.id, n.type, n.titre, n.corps, n.gravite, n.acte_id, n.creee_le
    from public.encheck_notifications_entreprise n
    where n.enterprise_id = p_enterprise
      and not exists (select 1 from public.encheck_notifications_lues l
                      where l.notification_id = n.id and l.admin_id = public.current_admin_id())
    order by n.creee_le desc, n.id desc limit 50;
end;
$$;
revoke all on function public.encheck_notifications_non_lues(uuid) from public, anon;
grant execute on function public.encheck_notifications_non_lues(uuid) to authenticated;
commit;
