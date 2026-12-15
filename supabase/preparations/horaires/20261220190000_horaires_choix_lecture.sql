-- Lecture préparatoire des révisions d'affectation et des modèles à une date.
-- Ne permet aucune écriture et ne fait pas de modèle général par défaut.
begin;
create function public.encheck_horaire_choix_lire(p_enterprise uuid, p_employee uuid, p_jour date)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_statut jsonb; v_habituel public.encheck_horaire_affectation_version%rowtype;
  v_jour public.encheck_horaire_affectation_version%rowtype; v_modeles jsonb;
begin
  -- La RPC unitaire contrôle la session, le MFA, les droits, l'entreprise et le salarié.
  v_statut := public.encheck_horaire_version_lire(p_enterprise, p_employee, p_jour);
  if v_statut->>'etat' = 'desactive' then return jsonb_build_object('etat','desactive'); end if;
  select * into v_habituel from public.encheck_horaire_affectation_version
  where enterprise_id = p_enterprise and employee_id = p_employee and portee = 'habituel'
  order by effet_le desc limit 1;
  select * into v_jour from public.encheck_horaire_affectation_version
  where enterprise_id = p_enterprise and employee_id = p_employee and portee = 'jour' and effet_le = p_jour
  limit 1;
  -- Seuls les modèles actifs du catalogue de CETTE entreprise ayant une
  -- version connue à cette date peuvent être choisis ; pas de nom déduit.
  select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'enterprise_id',w.enterprise_id,
    'name',v.nom,'is_active',true) order by v.nom,w.id), '[]'::jsonb) into v_modeles
  from public.work_schedules w
  cross join lateral (
    select m.nom,m.etat from public.encheck_horaire_modele_version m
    where m.enterprise_id = p_enterprise and m.modele_id = w.id and m.effet_le <= p_jour
    order by m.effet_le desc limit 1
  ) v
  where w.enterprise_id = p_enterprise and w.is_active is true and v.etat = 'horaire';
  return jsonb_build_object('etat','disponible','horaire',v_statut,
    'revision_habituelle',v_habituel.id::text,'dernier_effet_habituel',v_habituel.effet_le,
    'revision_jour',v_jour.id::text,'modeles',v_modeles);
end $$;
revoke all on function public.encheck_horaire_choix_lire(uuid,uuid,date) from public, anon;
grant execute on function public.encheck_horaire_choix_lire(uuid,uuid,date) to authenticated;
do $$ begin
  if to_regclass('public.admin_permission_rpc_reviews') is not null then
    insert into public.admin_permission_rpc_reviews(name, fingerprint)
    select p.proname, md5(pg_get_functiondef(p.oid)) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'encheck_horaire_choix_lire'
    on conflict (name) do update set fingerprint = excluded.fingerprint;
  end if;
end $$;
commit;
