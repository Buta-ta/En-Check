-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Convertit une plage ancienne unique en
-- semaine détaillée. Cette fonction ne lit ni n'écrit les tables métier et ne
-- prouve rien sur le passé : elle sert seulement à préparer une photographie
-- future, après une lecture atomique et un contrôle explicite des ambiguïtés.
begin;
create function public.encheck_semaine_convertir_ancien(
  p_debut time, p_fin time, p_jours integer[], p_pause boolean,
  p_pause_debut time, p_pause_fin time
) returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_compte integer; v_distinct integer; v_resultat jsonb;
begin
  if p_jours is null or coalesce(array_ndims(p_jours),1)>1 then return null; end if;
  select count(*),count(distinct j) into v_compte,v_distinct from unnest(p_jours) j;
  if v_compte<>v_distinct or exists(select 1 from unnest(p_jours) j where j is null or j<1 or j>7) then return null; end if;
  if v_compte>0 then
    if p_debut is null or p_fin is null or p_pause is null or extract(second from p_debut)<>0 or extract(second from p_fin)<>0 then return null; end if;
    if p_pause and (p_pause_debut is null or p_pause_fin is null or extract(second from p_pause_debut)<>0 or extract(second from p_pause_fin)<>0) then return null; end if;
  end if;
  select jsonb_agg(jsonb_build_object(
    'jour',d, 'actif',d=any(p_jours),
    'debut',case when d=any(p_jours) then left(p_debut::text,5) else null end,
    'fin',case when d=any(p_jours) then left(p_fin::text,5) else null end,
    'pause',case when d=any(p_jours) then p_pause else false end,
    'pauseDebut',case when d=any(p_jours) and p_pause then left(p_pause_debut::text,5) else null end,
    'pauseFin',case when d=any(p_jours) and p_pause then left(p_pause_fin::text,5) else null end
  ) order by d) into v_resultat from generate_series(1,7) d;
  if public.encheck_semaine_valide(v_resultat) is not true then return null; end if;
  return v_resultat;
end $$;
revoke all on function public.encheck_semaine_convertir_ancien(time,time,integer[],boolean,time,time) from public, anon, authenticated;
commit;
