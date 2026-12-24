-- Périmètre indicatif calculé côté serveur dans l'instantané de la requête.
-- SECURITY INVOKER : les lignes masquées par RLS ne sont PAS attestées absentes.
create function public.encheck_cnss_verifier_perimetre(
  p_entreprise uuid, p_debut date, p_fin date, p_selection uuid[] default null
) returns jsonb language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  v_lecture jsonb;
  v_salaries jsonb;
  v_bulletins jsonb;
  v_exclus jsonb;
  v_sans_bulletin jsonb;
  v_sans_fiche jsonb;
  v_inconnus jsonb;
begin
  if p_selection is not null and (array_position(p_selection, null) is not null or cardinality(p_selection) <> (select count(distinct x) from unnest(p_selection) x)) then
    raise exception 'Sélection invalide';
  end if;
  v_lecture := public.encheck_cnss_lire_periode(p_entreprise, p_debut, p_fin);
  v_salaries := v_lecture->'salaries';
  v_bulletins := v_lecture->'bulletins';
  with candidats as (
    select s, (s->>'id')::uuid as id,
      exists (select 1 from jsonb_array_elements(v_bulletins) b where b->>'employee_id' = s->>'id' and b->>'is_deleted' is distinct from 'true') as bulletin_visible
    from jsonb_array_elements(v_salaries) s
  ), concernes as (
    select * from candidats where bulletin_visible or not (
      coalesce((s->>'hire_date')::date > p_fin, false) or coalesce((s->>'date_depart_effectif')::date < p_debut, false))
  )
  select coalesce(jsonb_agg(id order by id) filter (where p_selection is not null and not (id = any(p_selection))), '[]'::jsonb),
    coalesce(jsonb_agg(id order by id) filter (where not bulletin_visible), '[]'::jsonb)
  into v_exclus, v_sans_bulletin from concernes;
  select coalesce(jsonb_agg(b->>'id' order by b->>'id'), '[]'::jsonb) into v_sans_fiche
    from jsonb_array_elements(v_bulletins) b
    where b->>'is_deleted' is distinct from 'true'
      and not exists (select 1 from jsonb_array_elements(v_salaries) s where s->>'id' = b->>'employee_id');
  select coalesce(jsonb_agg(id order by id), '[]'::jsonb) into v_inconnus
    from unnest(coalesce(p_selection, '{}'::uuid[])) id
    where not exists (select 1 from jsonb_array_elements(v_salaries) s where s->>'id' = id::text);
  return jsonb_build_object('lecture', v_lecture, 'salaries_non_selectionnes', v_exclus,
    'salaries_sans_bulletin_visible', v_sans_bulletin, 'bulletins_sans_fiche_visible', v_sans_fiche,
    'selection_inaccessible', v_inconnus, 'exhaustivite_etablie', false);
end;
$$;
revoke all on function public.encheck_cnss_verifier_perimetre(uuid,date,date,uuid[]) from public, anon, authenticated;
grant execute on function public.encheck_cnss_verifier_perimetre(uuid,date,date,uuid[]) to authenticated;
