-- Multi-source rule provenance (local proposal; do not apply to production without approval).
-- Keeps legacy source_id intact for backward compatibility; new consumers use sources[].
create table if not exists public.encheck_socle_regle_sources (
  id uuid primary key default gen_random_uuid(),
  regle_id uuid not null references public.encheck_socle_regles(id) on delete restrict,
  source_id uuid not null references public.encheck_socle_sources(id) on delete restrict,
  role text not null,
  article_cite text,
  version_reference text,
  support_url text,
  portee text,
  applicabilite text not null default 'unknown',
  applicabilite_base text,
  support_type text not null default 'unknown',
  independence_status text not null default 'unknown',
  version_status text not null default 'unknown',
  effective_from date,
  effective_to date,
  amendment_status text not null default 'unknown',
  human_review_status text not null default 'not_reviewed',
  reviewed_by text,
  reviewed_at timestamptz,
  review_scope text,
  actif boolean not null default true,
  motif_maj text not null,
  maj_le timestamptz not null default now(),
  maj_par uuid null,
  cree_le timestamptz not null default now(),
  constraint encheck_socle_regle_sources_role check (role in ('fondement', 'corroboration', 'contexte')),
  constraint encheck_socle_regle_sources_app check (applicabilite in ('established', 'declared_unverified', 'unknown', 'not_applicable')),
  constraint encheck_socle_regle_sources_support check (support_type in ('unknown', 'official_copy', 'secondary_reproduction', 'transcription', 'bibliographic_notice', 'other')),
  constraint encheck_socle_regle_sources_independence check (independence_status in ('unknown', 'independent_confirmed', 'not_independent')),
  constraint encheck_socle_regle_sources_version check (version_status in ('unknown', 'in_force_confirmed', 'historical', 'repealed', 'amended')),
  constraint encheck_socle_regle_sources_dates check (effective_to is null or effective_from is null or effective_to >= effective_from),
  constraint encheck_socle_regle_sources_amendment check (amendment_status in ('unknown', 'none_confirmed', 'reviewed')),
  constraint encheck_socle_regle_sources_review check (human_review_status in ('not_reviewed', 'review_requested', 'approved_for_scope', 'rejected', 'expired')),
  constraint encheck_socle_regle_sources_review_fields check (human_review_status <> 'approved_for_scope' or (nullif(btrim(reviewed_by), '') is not null and reviewed_at is not null and nullif(btrim(review_scope), '') is not null)),
  constraint encheck_socle_regle_sources_unique unique nulls not distinct (regle_id, source_id, role, article_cite, version_reference)
);

create index if not exists encheck_socle_regle_sources_regle_idx
  on public.encheck_socle_regle_sources (regle_id, role, source_id);

comment on table public.encheck_socle_regle_sources is
  'Liens de provenance par règle. Un lien ne valide ni le texte ni son applicabilité; preuve/version doivent être examinées séparément.';

alter table public.encheck_socle_regle_sources enable row level security;
drop policy if exists encheck_socle_regle_sources_read on public.encheck_socle_regle_sources;
create policy encheck_socle_regle_sources_read on public.encheck_socle_regle_sources
  for select to authenticated using (
    public.encheck_lecteur_du_socle()
    and exists (
      select 1 from public.encheck_socle_regles r
      where r.id = regle_id and r.nature_regle = 'legale'
    )
  );
grant select on public.encheck_socle_regle_sources to authenticated;
revoke insert, update, delete on public.encheck_socle_regle_sources from anon, authenticated;

-- The source must be in the same country as the legal rule. Enforced at write time,
-- including privileged SQL paths; UUIDs remain real catalogue IDs, never local keys.
create or replace function public.encheck_socle_verifier_pays_lien_source()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_pays_regle text; v_pays_source text; v_nature_source text;
begin
  select r.pays_code into v_pays_regle from public.encheck_socle_regles r where r.id = new.regle_id;
  select s.pays_code, s.nature into v_pays_source, v_nature_source from public.encheck_socle_sources s where s.id = new.source_id;
  if v_pays_regle is null or not (upper(v_pays_regle) = upper(v_pays_source)
      or (v_pays_source is null and v_nature_source = 'SUPRANATIONAL')) then
    raise exception 'pays incoherent entre règle et source' using errcode = '23514';
  end if;
  return new;
end; $$;
drop trigger if exists encheck_socle_verifier_pays_lien_source on public.encheck_socle_regle_sources;
create trigger encheck_socle_verifier_pays_lien_source
  before insert or update of regle_id, source_id on public.encheck_socle_regle_sources
  for each row execute function public.encheck_socle_verifier_pays_lien_source();

-- New read contract; legacy RPC signature remains unchanged for existing callers.
create or replace function public.encheck_socle_lignes_multi(
  p_pays text,
  p_date date default current_date
)
returns table (
  regle_id uuid, domaine text, cle text, libelle text, valeur numeric, unite text,
  article_cite text, portee text, date_effet date,
  source_id uuid, source_reference text, source_preuve text, source_lu_le date,
  jours_depuis_lecture integer, versions integer, sources jsonb
)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if not public.encheck_lecteur_du_socle() then
    raise exception 'le socle juridique est reserve aux lecteurs authentifies' using errcode = '42501';
  end if;
  if p_pays is null or btrim(p_pays) = '' then
    raise exception 'pays obligatoire pour lire les liens multi-sources' using errcode = '22023';
  end if;
  return query
  with applicables as (
    select r.*, row_number() over (partition by r.domaine, r.cle order by r.date_effet desc, r.maj_le desc, r.id desc) rang,
      count(*) over (partition by r.domaine, r.cle) nb_versions
    from public.encheck_socle_regles r
    where upper(r.pays_code) = upper(p_pays) and r.nature_regle = 'legale' and r.date_effet <= p_date
  )
  select a.id, a.domaine, a.cle, a.libelle, a.valeur, a.unite, a.article_cite, a.portee, a.date_effet,
    a.source_id, legacy.reference, legacy.preuve, legacy.lu_le,
    case when legacy.lu_le is null then null else (p_date - legacy.lu_le)::integer end,
    a.nb_versions::integer,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', rs.id, 'sourceId', s.id, 'sourceKey', s.cle, 'countryCode', a.pays_code, 'sourceCountryCode', s.pays_code,
        'role', rs.role, 'article', rs.article_cite, 'sourceVersion', rs.version_reference,
        'supportUrl', coalesce(rs.support_url, s.url), 'scopeNote', coalesce(rs.portee, a.portee),
        'proofStatus', case s.preuve when 'LU' then 'text_read' when 'LU_PARTIELLEMENT' then 'partial_read'
          when 'RESUME_SEULEMENT' then 'summary_only' else 'not_read' end,
        'readAt', s.lu_le, 'applicability', rs.applicabilite, 'applicabilityBasis', rs.applicabilite_base,
        'supportType', rs.support_type, 'independenceStatus', rs.independence_status,
        'versionStatus', rs.version_status, 'effectiveFrom', rs.effective_from, 'effectiveTo', rs.effective_to,
        'amendmentStatus', rs.amendment_status, 'humanReviewStatus', rs.human_review_status,
        'reviewedBy', rs.reviewed_by, 'reviewedAt', rs.reviewed_at, 'reviewScope', rs.review_scope
      ) order by rs.role, s.cle, rs.article_cite)
      from public.encheck_socle_regle_sources rs
      join public.encheck_socle_sources s on s.id = rs.source_id
      where rs.regle_id = a.id and rs.actif is true
    ), '[]'::jsonb)
  from applicables a
  left join public.encheck_socle_sources legacy on legacy.id = a.source_id
  where a.rang = 1
  order by a.domaine, a.cle;
end; $$;

grant execute on function public.encheck_socle_lignes_multi(text, date) to authenticated;
revoke all on function public.encheck_socle_lignes_multi(text, date) from anon;

-- Append-only audit around insert/upsert: metadata changes keep who/why.
create table if not exists public.encheck_socle_regle_sources_audit (
  id uuid primary key default gen_random_uuid(),
  lien_id uuid not null,
  operation text not null check (operation in ('INSERT', 'UPDATE')),
  ancien jsonb,
  nouveau jsonb not null,
  motif text not null,
  auteur_id uuid,
  cree_le timestamptz not null default now()
);
alter table public.encheck_socle_regle_sources_audit enable row level security;
drop policy if exists encheck_socle_regle_sources_audit_read on public.encheck_socle_regle_sources_audit;
create policy encheck_socle_regle_sources_audit_read on public.encheck_socle_regle_sources_audit
  for select to authenticated using (public.encheck_est_super_admin());
grant select on public.encheck_socle_regle_sources_audit to authenticated;
revoke insert, update, delete on public.encheck_socle_regle_sources_audit from anon, authenticated;

create or replace function public.encheck_socle_lien_audit()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  insert into public.encheck_socle_regle_sources_audit
    (lien_id, operation, ancien, nouveau, motif, auteur_id)
  values (
    new.id,
    tg_op,
    case when tg_op = 'UPDATE' then to_jsonb(old) else null end,
    to_jsonb(new),
    new.motif_maj,
    public.current_admin_id()
  );
  return new;
end; $$;
drop trigger if exists encheck_socle_lien_audit on public.encheck_socle_regle_sources;
create trigger encheck_socle_lien_audit
  after insert or update on public.encheck_socle_regle_sources
  for each row execute function public.encheck_socle_lien_audit();

create or replace function public.encheck_socle_regle_source_ecrire(
  p_regle_id uuid,
  p_source_key text,
  p_role text,
  p_article_cite text,
  p_version_reference text,
  p_support_url text,
  p_portee text,
  p_applicabilite text,
  p_applicabilite_base text,
  p_motif text,
  p_provenance jsonb default '{}'::jsonb
)
returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_regle public.encheck_socle_regles%rowtype;
  v_source public.encheck_socle_sources%rowtype;
  v_count integer;
  v_id uuid;
  v_meta jsonb := coalesce(p_provenance, '{}'::jsonb);
begin
  if not public.encheck_est_super_admin() then
    raise exception 'ecriture des liens du socle reservee au super-administrateur' using errcode = '42501';
  end if;
  if p_regle_id is null or nullif(btrim(p_source_key), '') is null then
    raise exception 'regle et cle source obligatoires' using errcode = '22023';
  end if;
  if nullif(btrim(p_article_cite), '') is null or nullif(btrim(p_version_reference), '') is null then
    raise exception 'article et version explicites obligatoires (une mention inconnue reste bloquante pour le calcul)' using errcode = '22023';
  end if;
  if nullif(btrim(p_motif), '') is null or length(btrim(p_motif)) < 10 then
    raise exception 'motif de modification obligatoire (10 caractères minimum)' using errcode = '22023';
  end if;
  if p_applicabilite not in ('established', 'declared_unverified', 'unknown', 'not_applicable') then
    raise exception 'statut d''applicabilite inconnu' using errcode = '22023';
  end if;
  if p_applicabilite in ('established', 'not_applicable') and nullif(btrim(p_applicabilite_base), '') is null then
    raise exception 'base de determination de l''applicabilite obligatoire' using errcode = '22023';
  end if;
  if jsonb_typeof(v_meta) <> 'object'
    or coalesce(v_meta->>'supportType', 'unknown') not in ('unknown', 'official_copy', 'secondary_reproduction', 'transcription', 'bibliographic_notice', 'other')
    or coalesce(v_meta->>'independenceStatus', 'unknown') not in ('unknown', 'independent_confirmed', 'not_independent')
    or coalesce(v_meta->>'versionStatus', 'unknown') not in ('unknown', 'in_force_confirmed', 'historical', 'repealed', 'amended')
    or coalesce(v_meta->>'amendmentStatus', 'unknown') not in ('unknown', 'none_confirmed', 'reviewed')
    or coalesce(v_meta->>'humanReviewStatus', 'not_reviewed') not in ('not_reviewed', 'review_requested', 'approved_for_scope', 'rejected', 'expired') then
    raise exception 'metadonnees de provenance invalides' using errcode = '22023';
  end if;
  if coalesce(v_meta->>'humanReviewStatus', 'not_reviewed') = 'approved_for_scope'
    and (nullif(btrim(v_meta->>'reviewedBy'), '') is null or nullif(btrim(v_meta->>'reviewScope'), '') is null or nullif(v_meta->>'reviewedAt', '') is null) then
    raise exception 'revue approuvee exige auteur, date et portee' using errcode = '22023';
  end if;
  select * into v_regle from public.encheck_socle_regles where id = p_regle_id and nature_regle = 'legale';
  if not found then raise exception 'regle legale absente' using errcode = 'P0002'; end if;
  select count(*) into v_count from public.encheck_socle_sources s
    where s.cle = p_source_key
      and (upper(s.pays_code) = upper(v_regle.pays_code)
        or (s.pays_code is null and s.nature = 'SUPRANATIONAL'));
  if v_count = 0 then raise exception 'source absente pour ce pays' using errcode = 'P0002'; end if;
  if v_count > 1 then raise exception 'source ambigue pour ce pays et cette cle' using errcode = '21000'; end if;
  select * into v_source from public.encheck_socle_sources s
    where s.cle = p_source_key
      and (upper(s.pays_code) = upper(v_regle.pays_code)
        or (s.pays_code is null and s.nature = 'SUPRANATIONAL'));

  insert into public.encheck_socle_regle_sources
    (regle_id, source_id, role, article_cite, version_reference, support_url, portee,
     applicabilite, applicabilite_base, support_type, independence_status, version_status,
     effective_from, effective_to, amendment_status, human_review_status, reviewed_by,
     reviewed_at, review_scope, motif_maj, maj_par)
  values
    (v_regle.id, v_source.id, p_role, btrim(p_article_cite), btrim(p_version_reference),
     p_support_url, p_portee, p_applicabilite, p_applicabilite_base,
     coalesce(v_meta->>'supportType', 'unknown'), coalesce(v_meta->>'independenceStatus', 'unknown'),
     coalesce(v_meta->>'versionStatus', 'unknown'), nullif(v_meta->>'effectiveFrom', '')::date,
     nullif(v_meta->>'effectiveTo', '')::date, coalesce(v_meta->>'amendmentStatus', 'unknown'),
     coalesce(v_meta->>'humanReviewStatus', 'not_reviewed'), v_meta->>'reviewedBy',
     nullif(v_meta->>'reviewedAt', '')::timestamptz, v_meta->>'reviewScope',
     btrim(p_motif), public.current_admin_id())
  on conflict (regle_id, source_id, role, article_cite, version_reference)
  do update set support_url = excluded.support_url, portee = excluded.portee,
    applicabilite = excluded.applicabilite, applicabilite_base = excluded.applicabilite_base,
    support_type = excluded.support_type, independence_status = excluded.independence_status,
    version_status = excluded.version_status, effective_from = excluded.effective_from,
    effective_to = excluded.effective_to, amendment_status = excluded.amendment_status,
    human_review_status = excluded.human_review_status, reviewed_by = excluded.reviewed_by,
    reviewed_at = excluded.reviewed_at, review_scope = excluded.review_scope,
    actif = true, motif_maj = excluded.motif_maj, maj_par = excluded.maj_par, maj_le = now()
  returning id into v_id;
  return v_id;
end; $$;
revoke all on function public.encheck_socle_regle_source_ecrire(uuid,text,text,text,text,text,text,text,text,text,jsonb) from public, anon;
grant execute on function public.encheck_socle_regle_source_ecrire(uuid,text,text,text,text,text,text,text,text,text,jsonb) to authenticated;
-- Calls omitting p_provenance use the default unknown/not_reviewed metadata; calculation consumers reject them.

create or replace function public.encheck_socle_regle_source_desactiver(p_lien_id uuid, p_motif text)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if not public.encheck_est_super_admin() then
    raise exception 'ecriture des liens du socle reservee au super-administrateur' using errcode = '42501';
  end if;
  if p_lien_id is null or nullif(btrim(p_motif), '') is null or length(btrim(p_motif)) < 10 then
    raise exception 'lien et motif de desactivation (10 caractères minimum) obligatoires' using errcode = '22023';
  end if;
  update public.encheck_socle_regle_sources
    set actif = false, motif_maj = btrim(p_motif), maj_par = public.current_admin_id(), maj_le = now()
    where id = p_lien_id and actif is true;
  if not found then raise exception 'lien absent ou déjà inactif' using errcode = 'P0002'; end if;
end; $$;
revoke all on function public.encheck_socle_regle_source_desactiver(uuid,text) from public, anon;
grant execute on function public.encheck_socle_regle_source_desactiver(uuid,text) to authenticated;
