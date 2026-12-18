-- PRÉPARATION UNIQUEMENT : ne pas exécuter en production sans accord séparé.
-- Les versions sont isolées : aucun écran ou calcul existant ne les lit.
-- Elles ne définissent ni périmètre d'application aux employés ni exceptions.
begin;

create table public.encheck_semaine_entreprise_version (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id),
  date_effet date not null,
  jours jsonb not null check (jsonb_typeof(jours) = 'array' and jsonb_array_length(jours) = 7),
  revision_brouillon integer not null check (revision_brouillon > 0),
  cree_par uuid not null references public.admins(id),
  cree_le timestamptz not null default clock_timestamp()
);
create index encheck_semaine_entreprise_version_date_idx
  on public.encheck_semaine_entreprise_version (enterprise_id, date_effet desc, id desc);
alter table public.encheck_semaine_entreprise_version enable row level security;
revoke all on public.encheck_semaine_entreprise_version from public, anon, authenticated;

-- Le résultat correspond à la date demandée et ne prouve rien sur les cases
-- individuelles historiques ni sur le contenu des navigateurs des utilisateurs.
create function public.encheck_semaine_entreprise_version_lire(p_enterprise uuid, p_jour date)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_revision bigint;
  v_version public.encheck_semaine_entreprise_version%rowtype;
begin
  if public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true then
    raise exception 'Historique indisponible.' using errcode = '42501';
  end if;
  if p_jour is null or not isfinite(p_jour) then raise exception 'Date valide requise.' using errcode = '22023'; end if;

  select coalesce(max(id), 0) into v_revision
    from public.encheck_semaine_entreprise_version where enterprise_id = p_enterprise;
  select * into v_version from public.encheck_semaine_entreprise_version
    where enterprise_id = p_enterprise and date_effet <= p_jour
    order by date_effet desc, id desc limit 1;
  if not found then
    return jsonb_build_object('revision_historique', v_revision::text, 'version', null);
  end if;
  return jsonb_build_object('revision_historique', v_revision::text, 'version', jsonb_build_object(
    'id', v_version.id::text, 'date_effet', v_version.date_effet,
    'jours', v_version.jours, 'revision_brouillon', v_version.revision_brouillon,
    'cree_par', v_version.cree_par, 'cree_le', v_version.cree_le
  ));
end $$;

-- Création explicite d'une version, sans appliquer ni modifier les cases.
-- La révision du brouillon ET celle de l'historique doivent être celles vues
-- par l'utilisateur. Une réponse perdue impose une nouvelle lecture.
create function public.encheck_semaine_entreprise_version_creer(
  p_enterprise uuid, p_date_effet date, p_revision_brouillon integer, p_revision_historique bigint
) returns text language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_admin uuid;
  v_fuseau text;
  v_brouillon public.encheck_semaine_entreprise_brouillon%rowtype;
  v_revision bigint;
  v_id bigint;
begin
  v_admin := public.current_admin_id();
  if v_admin is null or public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true then
    raise exception 'Historique indisponible.' using errcode = '42501';
  end if;
  if p_revision_brouillon is null or p_revision_brouillon < 1
    or p_revision_historique is null or p_revision_historique < 0
    or p_date_effet is null or not isfinite(p_date_effet) then
    raise exception 'Version invalide.' using errcode = '22023';
  end if;

  -- Même verrou que l'enregistrement du brouillon, y compris sa création.
  perform pg_advisory_xact_lock(hashtextextended('semaine-entreprise:' || p_enterprise::text, 0));
  select timezone into v_fuseau from public.enterprises
    where id = p_enterprise and module_planning is true for share;
  if v_fuseau is null or not exists (select 1 from pg_timezone_names where name = v_fuseau) then
    raise exception 'Fuseau de l’entreprise indisponible.' using errcode = '22023';
  end if;
  if p_date_effet <= (clock_timestamp() at time zone v_fuseau)::date then
    raise exception 'La date d’effet doit être future dans le fuseau de l’entreprise.' using errcode = '22023';
  end if;
  if public.encheck_fiche_planning_autorise(p_enterprise, 'create') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise, 'update') is not true then
    raise exception 'Modification non autorisée.' using errcode = '42501';
  end if;

  select * into v_brouillon from public.encheck_semaine_entreprise_brouillon
    where enterprise_id = p_enterprise for share;
  if not found or v_brouillon.revision <> p_revision_brouillon then
    raise exception 'Brouillon modifié ou indisponible. Actualisez avant de continuer.' using errcode = '40001';
  end if;
  select coalesce(max(id), 0) into v_revision
    from public.encheck_semaine_entreprise_version where enterprise_id = p_enterprise;
  if v_revision <> p_revision_historique then
    raise exception 'Historique modifié. Actualisez avant de continuer.' using errcode = '40001';
  end if;
  -- Une nouvelle version ne doit pas réécrire rétroactivement une période
  -- future déjà publiée, ni inverser l'ordre d'effet des validations.
  if exists (
    select 1 from public.encheck_semaine_entreprise_version
    where enterprise_id = p_enterprise and date_effet >= p_date_effet
  ) then
    raise exception 'La date d’effet doit suivre les versions déjà programmées.' using errcode = '22023';
  end if;

  insert into public.encheck_semaine_entreprise_version
    (enterprise_id, date_effet, jours, revision_brouillon, cree_par)
  values (p_enterprise, p_date_effet, v_brouillon.jours, v_brouillon.revision, v_admin)
  returning id into v_id;
  return v_id::text;
end $$;

revoke all on function public.encheck_semaine_entreprise_version_lire(uuid, date) from public, anon;
revoke all on function public.encheck_semaine_entreprise_version_creer(uuid, date, integer, bigint) from public, anon;
grant execute on function public.encheck_semaine_entreprise_version_lire(uuid, date) to authenticated;
grant execute on function public.encheck_semaine_entreprise_version_creer(uuid, date, integer, bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
