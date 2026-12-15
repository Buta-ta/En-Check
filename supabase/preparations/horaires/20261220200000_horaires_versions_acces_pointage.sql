-- Accès préparatoire aux horaires versionnés pour les parcours de pointage.
-- Les jetons sont validés par les gardes existantes et NE SONT PAS journalisés.
-- Les anciennes fonctions non protégées ne sont pas révoquées ici : au moins
-- un ancien client appelle encore la pause par son ancienne signature.
-- Aucun client n'est automatiquement redirigé et cette migration ne fait
-- aucune hypothèse sur l'historique précédant les premiers événements.
begin;

-- Usage interne uniquement. L'appelant doit avoir vérifié la personne et son
-- entreprise avant d'arriver ici. Pas de repli vers les tables actuelles.
create function public.encheck_horaires_versions_periode_interne(
  p_enterprise uuid, p_employee uuid, p_debut date, p_fin date
) returns jsonb language plpgsql stable set search_path = pg_catalog, public as $$
declare v_jour date; v_liste jsonb := '[]'::jsonb;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null
     or p_fin < p_debut or p_fin - p_debut > 365 then
    return jsonb_build_object('ok',false,'raison','periode_invalide');
  end if;
  if not exists (select 1 from public.enterprises e where e.id=p_enterprise and e.module_planning is true) then
    return jsonb_build_object('ok',true,'etat','desactive');
  end if;
  for v_jour in select p_debut + i from generate_series(0, p_fin - p_debut) as i loop
    v_liste := v_liste || jsonb_build_array(jsonb_build_object('jour',v_jour,
      'horaire',public.encheck_horaire_version_resoudre(p_enterprise,p_employee,v_jour)));
  end loop;
  return jsonb_build_object('ok',true,'etat','disponible','jours',v_liste);
end $$;
revoke all on function public.encheck_horaires_versions_periode_interne(uuid,uuid,date,date) from public, anon, authenticated;

-- Le salarié ne fournit pas son identifiant : on le tire uniquement du jeton.
create function public.encheck_horaires_versions_ma_session(p_jeton text, p_debut date, p_fin date)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_scope jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope := public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false,'raison','session_invalide'); end if;
  v_employee := nullif(v_scope#>>'{employee,id}','')::uuid;
  v_enterprise := nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  if v_employee is null or v_enterprise is null or not exists (
    select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id
    where e.id=v_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true
  ) then return jsonb_build_object('ok',false,'raison','session_invalide'); end if;
  return public.encheck_horaires_versions_periode_interne(v_enterprise,v_employee,p_debut,p_fin);
end $$;

-- Une borne peut lire seulement un salarié actif de sa propre entreprise.
create function public.encheck_horaires_versions_ma_borne(p_jeton_borne text, p_employee uuid, p_debut date, p_fin date)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_scope jsonb; v_enterprise uuid;
begin
  v_scope := public.encheck_borne_scope(p_jeton_borne);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false,'raison','session_invalide'); end if;
  v_enterprise := nullif(v_scope->>'enterprise_id','')::uuid;
  if v_enterprise is null or p_employee is null or not exists (
    select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id
    where e.id=p_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true
  ) then return jsonb_build_object('ok',false,'raison','indisponible'); end if;
  return public.encheck_horaires_versions_periode_interne(v_enterprise,p_employee,p_debut,p_fin);
end $$;
revoke all on function public.encheck_horaires_versions_ma_session(text,date,date), public.encheck_horaires_versions_ma_borne(text,uuid,date,date) from public, anon, authenticated;
grant execute on function public.encheck_horaires_versions_ma_session(text,date,date), public.encheck_horaires_versions_ma_borne(text,uuid,date,date) to anon, authenticated, service_role;
-- Ces deux RPC anonymes exigent leurs propres jetons, validés à chaque appel.
-- Le registre est maintenu à partir des définitions exactes installées pour que
-- la garde des rôles personnalisés détecte toute modification ultérieure.
do $$ begin
  if to_regclass('public.admin_permission_public_rpc_reviews') is not null then
    insert into public.admin_permission_public_rpc_reviews(signature, fingerprint, review_note)
    select p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)),
      'Lecture des versions : jeton salarié ou borne vérifié et périmètre contrôlé.'
    from pg_proc p where p.pronamespace='public'::regnamespace
      and p.proname in ('encheck_horaires_versions_ma_session','encheck_horaires_versions_ma_borne')
    on conflict (signature) do update set fingerprint=excluded.fingerprint, review_note=excluded.review_note;
  end if;
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name, fingerprint)
    select p.proname, md5(pg_get_functiondef(p.oid)) from pg_proc p
    where p.pronamespace='public'::regnamespace
      and p.proname in ('encheck_horaires_versions_ma_session','encheck_horaires_versions_ma_borne')
    on conflict (name) do update set fingerprint=excluded.fingerprint;
  end if;
end $$;
notify pgrst,'reload schema';
commit;
