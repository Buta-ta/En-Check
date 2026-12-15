-- BROUILLON NON DÉPLOYABLE : ce composant n'installe pas les déclencheurs de
-- sources, l'instantané cohérent, le worker, son ordonnanceur ou la santé lue
-- par l'application. Il ne valide donc PAS le circuit. Aucun historique n'est
-- reconstitué. À appliquer uniquement dans une transaction de test isolée.
begin;

do $$
begin
  if to_regclass('public.encheck_notifications_entreprise') is null then
    raise exception 'Socle des notifications absent';
  end if;
  if to_regclass('public.encheck_notifications_heures_file') is not null then
    raise exception 'File existante : audit nécessaire';
  end if;
end;
$$;

create table public.encheck_notifications_heures_file (
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  periode date not null check (extract(day from periode) = 1),
  revision bigint not null default 1 check (revision > 0),
  statut text not null default 'attente' check (statut in ('attente','en_cours','echec','termine')),
  jeton uuid,
  bail_jusqua timestamptz,
  prochaine_tentative timestamptz not null default clock_timestamp(),
  tentatives integer not null default 0 check (tentatives >= 0),
  dernier_succes timestamptz,
  dernier_motif text,
  dernier_total numeric(12,2),
  primary key (enterprise_id, periode),
  check ((statut = 'en_cours') = (jeton is not null and bail_jusqua is not null))
);
alter table public.encheck_notifications_heures_file enable row level security;
revoke all on public.encheck_notifications_heures_file from public, anon, authenticated;

-- À appeler depuis chaque mutation pertinente, dans sa transaction. Tant que
-- ces sources ne sont pas toutes couvertes, la révision n'est PAS une preuve.
create function public.encheck_heures_file_invalider(p_entreprise uuid, p_periode date)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if p_entreprise is null or p_periode is null or extract(day from p_periode) <> 1 then
    raise exception 'Périmètre invalide' using errcode = '22023';
  end if;
  insert into public.encheck_notifications_heures_file (enterprise_id, periode)
  values (p_entreprise, p_periode)
  on conflict (enterprise_id, periode) do update
    set revision = encheck_notifications_heures_file.revision + 1,
        statut = 'attente', jeton = null, bail_jusqua = null,
        prochaine_tentative = clock_timestamp(), tentatives = 0, dernier_motif = null;
end;
$$;

-- Baux limités et récupérables. SKIP LOCKED permet plusieurs ouvriers sans
-- traiter simultanément le même travail ; l'ancien jeton est remplacé.
create function public.encheck_heures_file_reclamer(p_limite integer default 20)
returns table(enterprise_id uuid, periode date, revision bigint, jeton uuid)
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if p_limite is null or p_limite < 1 or p_limite > 100 then
    raise exception 'Limite invalide' using errcode = '22023';
  end if;
  return query
    with candidats as (
      select f.enterprise_id, f.periode
      from public.encheck_notifications_heures_file f
      where (f.statut in ('attente', 'echec') and f.prochaine_tentative <= clock_timestamp())
         or (f.statut = 'en_cours' and f.bail_jusqua <= clock_timestamp())
      order by f.prochaine_tentative, f.enterprise_id, f.periode
      for update skip locked limit p_limite
    )
    update public.encheck_notifications_heures_file f
      set statut = 'en_cours', jeton = gen_random_uuid(), bail_jusqua = clock_timestamp() + interval '5 minutes',
          tentatives = f.tentatives + 1
      from candidats c where f.enterprise_id = c.enterprise_id and f.periode = c.periode
    returning f.enterprise_id, f.periode, f.revision, f.jeton;
end;
$$;

-- Refus atomique si la source a changé, le bail a expiré ou a été récupéré.
-- La notification et la réussite sont inscrites dans la même transaction. Un
-- total inchangé ne produit pas de doublon ; une attente résolue puis revenue
-- est une nouvelle transition. Pas de détail salarial dans la notification.
create function public.encheck_heures_file_confirmer(
  p_entreprise uuid, p_periode date, p_revision bigint, p_jeton uuid, p_heures numeric
) returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare f public.encheck_notifications_heures_file%rowtype; v_heures numeric(12,2);
begin
  if p_heures is null or p_heures = 'NaN'::numeric or p_heures < 0 or p_heures > 9999999999.99 then
    raise exception 'Total invalide' using errcode = '22023';
  end if;
  v_heures := round(p_heures, 2);
  select * into f from public.encheck_notifications_heures_file
    where enterprise_id = p_entreprise and periode = p_periode for update;
  if not found or f.statut <> 'en_cours' or f.jeton is distinct from p_jeton
     or f.revision is distinct from p_revision or f.bail_jusqua <= clock_timestamp() then
    return false;
  end if;
  if v_heures >= 4 and (f.dernier_total is null or f.dernier_total is distinct from v_heures) then
    insert into public.encheck_notifications_entreprise (enterprise_id, type, titre, corps, gravite)
    values (p_entreprise, 'heures_complementaires_en_attente',
      v_heures::text || ' h d’heures complémentaires sont à vérifier',
      'Des heures complémentaires nécessitent une vérification pour la période ' || to_char(p_periode, 'YYYY-MM') || '. Consultez le bulletin, le mode de paie et le fondement du taux applicable.',
      'attention');
  end if;
  update public.encheck_notifications_heures_file
    set statut = 'termine', jeton = null, bail_jusqua = null, dernier_total = v_heures,
        dernier_succes = clock_timestamp(), dernier_motif = null, tentatives = 0
    where enterprise_id = p_entreprise and periode = p_periode;
  return true;
end;
$$;

-- Aucun texte libre d'exception, qui pourrait contenir des données de paie.
create function public.encheck_heures_file_echouer(
  p_entreprise uuid, p_periode date, p_revision bigint, p_jeton uuid
) returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update public.encheck_notifications_heures_file f
    set statut = 'echec', jeton = null, bail_jusqua = null, dernier_motif = 'traitement_indisponible',
        prochaine_tentative = clock_timestamp() + make_interval(secs => least(3600, 30 * power(2, least(f.tentatives, 7)))::integer)
    where f.enterprise_id = p_entreprise and f.periode = p_periode
      and f.statut = 'en_cours' and f.revision = p_revision and f.jeton = p_jeton and f.bail_jusqua > clock_timestamp();
  return found;
end;
$$;

revoke all on function public.encheck_heures_file_invalider(uuid,date) from public, anon, authenticated;
revoke all on function public.encheck_heures_file_reclamer(integer) from public, anon, authenticated;
revoke all on function public.encheck_heures_file_confirmer(uuid,date,bigint,uuid,numeric) from public, anon, authenticated;
revoke all on function public.encheck_heures_file_echouer(uuid,date,bigint,uuid) from public, anon, authenticated;
grant execute on function public.encheck_heures_file_invalider(uuid,date) to service_role;
grant execute on function public.encheck_heures_file_reclamer(integer) to service_role;
grant execute on function public.encheck_heures_file_confirmer(uuid,date,bigint,uuid,numeric) to service_role;
grant execute on function public.encheck_heures_file_echouer(uuid,date,bigint,uuid) to service_role;
commit;
