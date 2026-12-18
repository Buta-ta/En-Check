-- Préparation manuelle uniquement : ne pas exécuter en production sans accord.
-- La configuration est isolée : aucun lecteur du planning actuel ne l'utilise.
begin;

create table public.encheck_semaine_entreprise_brouillon (
  enterprise_id uuid primary key references public.enterprises(id),
  jours jsonb not null,
  revision integer not null default 1 check (revision > 0),
  modifie_le timestamptz not null default now()
);
alter table public.encheck_semaine_entreprise_brouillon enable row level security;
revoke all on public.encheck_semaine_entreprise_brouillon from public, anon, authenticated;

create function public.encheck_semaine_entreprise_lire(p_enterprise uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_ligne public.encheck_semaine_entreprise_brouillon%rowtype;
begin
  if public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true then
    raise exception 'Semaine entreprise indisponible.' using errcode = '42501';
  end if;
  select * into v_ligne from public.encheck_semaine_entreprise_brouillon where enterprise_id = p_enterprise;
  if not found then return jsonb_build_object('jours', null, 'revision', 0); end if;
  return jsonb_build_object('jours', v_ligne.jours, 'revision', v_ligne.revision);
end $$;

create function public.encheck_semaine_entreprise_enregistrer(p_enterprise uuid, p_jours jsonb, p_revision integer)
returns integer language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_ligne public.encheck_semaine_entreprise_brouillon%rowtype;
  v_jour jsonb; v_i integer; v_debut time; v_fin time; v_pdebut time; v_pfin time;
  v_duree integer; v_avant_pause integer; v_pause integer; v_existe boolean;
begin
  if public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true then
    raise exception 'Semaine entreprise indisponible.' using errcode = '42501';
  end if;
  if p_revision is null or p_revision < 0 or jsonb_typeof(p_jours) is distinct from 'array' then
    raise exception 'Semaine invalide.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_jours) <> 7 then raise exception 'Sept jours sont nécessaires.' using errcode = '22023'; end if;
  for v_i in 0..6 loop
    v_jour := p_jours->v_i;
    if jsonb_typeof(v_jour) is distinct from 'object'
      or (v_jour->>'jour') is distinct from (v_i + 1)::text
      or (v_jour->>'etat') not in ('indefini', 'repos', 'travail')
      or v_jour->>'etat' is null then
      raise exception 'Jour invalide.' using errcode = '22023';
    end if;
    if v_jour->>'etat' = 'travail' then
      if coalesce(v_jour->>'debut', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(v_jour->>'fin', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or jsonb_typeof(v_jour->'pause') is distinct from 'boolean' then
        raise exception 'Horaire incomplet.' using errcode = '22023';
      end if;
      v_debut := (v_jour->>'debut')::time; v_fin := (v_jour->>'fin')::time;
      v_duree := mod((extract(epoch from v_fin - v_debut)::integer + 86400), 86400);
      if v_duree = 0 then raise exception 'Début et fin doivent être différents.' using errcode = '22023'; end if;
      if (v_jour->>'pause')::boolean then
        if coalesce(v_jour->>'pause_debut', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or coalesce(v_jour->>'pause_fin', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          raise exception 'Pause incomplète.' using errcode = '22023';
        end if;
        v_pdebut := (v_jour->>'pause_debut')::time; v_pfin := (v_jour->>'pause_fin')::time;
        v_avant_pause := mod((extract(epoch from v_pdebut - v_debut)::integer + 86400), 86400);
        v_pause := mod((extract(epoch from v_pfin - v_pdebut)::integer + 86400), 86400);
        if v_pause = 0 or v_avant_pause + v_pause > v_duree then
          raise exception 'La pause doit être comprise dans le service.' using errcode = '22023';
        end if;
      end if;
    end if;
  end loop;
  -- Sérialise aussi la première création, quand aucune ligne ne peut être verrouillée.
  perform pg_advisory_xact_lock(hashtextextended('semaine-entreprise:' || p_enterprise::text, 0));
  select * into v_ligne from public.encheck_semaine_entreprise_brouillon where enterprise_id = p_enterprise for update;
  v_existe := found;
  if public.encheck_fiche_planning_autorise(p_enterprise, case when v_existe then 'update' else 'create' end) is not true then
    raise exception 'Modification non autorisée.' using errcode = '42501';
  end if;
  if (case when v_existe then v_ligne.revision else 0 end) <> p_revision then
    raise exception 'Cette semaine a été modifiée ailleurs. Fermez puis rouvrez le formulaire.' using errcode = '40001';
  end if;
  insert into public.encheck_semaine_entreprise_brouillon(enterprise_id, jours, revision)
    values (p_enterprise, p_jours, 1)
    on conflict (enterprise_id) do update set jours = excluded.jours,
      revision = public.encheck_semaine_entreprise_brouillon.revision + 1, modifie_le = now()
    returning revision into v_i;
  return v_i;
end $$;

revoke all on function public.encheck_semaine_entreprise_lire(uuid) from public, anon;
revoke all on function public.encheck_semaine_entreprise_enregistrer(uuid,jsonb,integer) from public, anon;
grant execute on function public.encheck_semaine_entreprise_lire(uuid) to authenticated;
grant execute on function public.encheck_semaine_entreprise_enregistrer(uuid,jsonb,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
