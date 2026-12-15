-- Lecture bornée, jour par jour, sans repli vers l'état actuel. Cette RPC est
-- préparatoire : aucun ancien lecteur ne la consomme et elle n'active aucune
-- écriture. La RPC unitaire applique les contrôles de session et de périmètre.
begin;
create function public.encheck_horaire_versions_lire_periode(p_enterprise uuid, p_employee uuid, p_debut date, p_fin date)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_jour date;
  v_resultat jsonb := '[]'::jsonb;
  v_plan jsonb;
begin
  if p_debut is null or p_fin is null or p_fin < p_debut or p_fin - p_debut > 365 then
    raise exception 'Période de planning indisponible.' using errcode = '22023';
  end if;
  -- Vérifier les droits avant toute réponse, y compris si le module est inactif.
  v_plan := public.encheck_horaire_version_lire(p_enterprise, p_employee, p_debut);
  if v_plan->>'etat' = 'desactive' then return jsonb_build_object('etat','desactive'); end if;
  for v_jour in select p_debut + i from generate_series(0, p_fin - p_debut) as i loop
    if v_jour <> p_debut then
      v_plan := public.encheck_horaire_version_resoudre(p_enterprise, p_employee, v_jour);
    end if;
    v_resultat := v_resultat || jsonb_build_array(jsonb_build_object('jour',v_jour,'horaire',v_plan));
  end loop;
  return jsonb_build_object('etat','disponible','jours',v_resultat);
end $$;
revoke all on function public.encheck_horaire_versions_lire_periode(uuid,uuid,date,date) from public, anon;
grant execute on function public.encheck_horaire_versions_lire_periode(uuid,uuid,date,date) to authenticated;
do $$ begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name, fingerprint)
    select p.proname, md5(pg_get_functiondef(p.oid)) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'encheck_horaire_versions_lire_periode'
    on conflict (name) do update set fingerprint = excluded.fingerprint;
  end if;
end $$;
commit;
