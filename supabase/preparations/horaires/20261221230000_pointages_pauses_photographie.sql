-- PROTOTYPE PRIVÉ : pas une migration de déploiement ni une autorisation client.
-- Une seule invocation STABLE lit badges et pauses dans le snapshot PostgreSQL
-- de la requête appelante. Aucune pagination entre snapshots. Les horaires,
-- fériés et seuils ne sont PAS inclus ; ce n'est donc pas un calcul de paie.
-- Le périmètre, les droits réels, les volumes et la concurrence doivent encore
-- être validés avant toute enveloppe publique et tout raccordement client.
begin;

create function public.encheck_pointages_pauses_photographie_privee(
  p_enterprise uuid, p_employees uuid[], p_debut timestamptz, p_fin timestamptz
) returns jsonb language plpgsql stable security invoker
set search_path = pg_catalog, public as $$
declare v_badges jsonb; v_pauses jsonb;
begin
  if p_enterprise is null or p_employees is null or cardinality(p_employees) < 1
     or cardinality(p_employees) > 100 or array_position(p_employees, null) is not null
     or (select count(distinct x) from unnest(p_employees) x) <> cardinality(p_employees)
     or p_debut is null or p_fin is null or not isfinite(p_debut) or not isfinite(p_fin)
     or p_fin <= p_debut or p_fin - p_debut > interval '50 days' then
    raise exception 'Photographie indisponible' using errcode = '22023';
  end if;
  if (select count(*) from public.employees e where e.id = any(p_employees) and e.enterprise_id = p_enterprise) <> cardinality(p_employees) then
    raise exception 'Photographie indisponible' using errcode = '42501';
  end if;
  -- Ne pas masquer une incohérence inter-entreprises en ne lisant que la bonne.
  if exists (select 1 from public.attendances a where a.employee_id = any(p_employees)
      and a.check_time >= p_debut and a.check_time < p_fin and a.enterprise_id is distinct from p_enterprise)
     or exists (select 1 from public.encheck_pauses p where p.employee_id = any(p_employees)
      and p.debut < p_fin and (p.fin is null or p.fin >= p_debut) and p.enterprise_id is distinct from p_enterprise) then
    raise exception 'Photographie indisponible' using errcode = '22000';
  end if;
  -- Lecture par intervalle, non par le jour civil enregistré. Les pauses
  -- ouvertes antérieures à la fenêtre sont aussi incluses pour signaler le doute.
  select coalesce(jsonb_agg(x.obj order by x.temps, x.id), '[]'::jsonb) into v_badges from (
    select a.check_time temps, a.id, jsonb_build_object(
      'id',a.id, 'employee_id',a.employee_id, 'enterprise_id',a.enterprise_id,
      'check_time',a.check_time, 'check_type',a.check_type,
      'anomalie',to_jsonb(a)->'anomalie', 'is_auto_closed',to_jsonb(a)->'is_auto_closed',
      'estimation_source_id',to_jsonb(a)->'estimation_source_id',
      'estimation_validee_le',to_jsonb(a)->'estimation_validee_le',
      'estimation_remplacee_le',to_jsonb(a)->'estimation_remplacee_le') obj
    from public.attendances a where a.enterprise_id = p_enterprise and a.employee_id = any(p_employees)
      and a.check_time >= p_debut and a.check_time < p_fin
    order by a.check_time, a.id limit 10001
  ) x;
  select coalesce(jsonb_agg(x.obj order by x.temps, x.id), '[]'::jsonb) into v_pauses from (
    select p.debut temps, p.id, jsonb_build_object(
      'id',p.id, 'employee_id',p.employee_id, 'enterprise_id',p.enterprise_id,
      'jour',p.jour, 'debut',p.debut, 'fin',p.fin, 'duree_minutes',p.duree_minutes,
      'statut',p.statut, 'source',p.source, 'motif',p.motif, 'anomalie',p.anomalie,
      'motif_fermeture',to_jsonb(p)->'motif_fermeture') obj
    from public.encheck_pauses p where p.enterprise_id = p_enterprise and p.employee_id = any(p_employees)
      and p.debut < p_fin and (p.fin is null or p.fin >= p_debut)
    order by p.debut, p.id limit 10001
  ) x;
  if jsonb_array_length(v_badges) > 10000 or jsonb_array_length(v_pauses) > 10000 then
    raise exception 'Photographie indisponible' using errcode = '54000';
  end if;
  return jsonb_build_object('ok',true,'enterprise_id',p_enterprise,'debut',p_debut,'fin_exclusive',p_fin,
    'badges',v_badges,'pauses',v_pauses);
end $$;
revoke all on function public.encheck_pointages_pauses_photographie_privee(uuid,uuid[],timestamptz,timestamptz)
  from public, anon, authenticated;
commit;
