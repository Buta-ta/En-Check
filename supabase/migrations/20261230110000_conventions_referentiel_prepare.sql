-- Référentiel documentaire isolé : aucun calcul, activation ou affectation.
-- L'insertion et la lecture sont réservées au super-administrateur ; toute
-- modification passe par une nouvelle ligne. Aucun document privé ici.
begin;
create table public.convention_textes (
 id uuid primary key default gen_random_uuid(),
 pays_code text not null check (pays_code ~ '^[A-Z]{2}$'),
 titre text not null check (length(trim(titre)) between 1 and 300),
 champ text not null check (length(trim(champ)) between 1 and 3000),
 cree_par uuid not null default auth.uid(), cree_le timestamptz not null default now()
);
create table public.convention_versions (
 id uuid primary key default gen_random_uuid(),
 texte_id uuid not null references public.convention_textes(id),
 source_id uuid not null references public.encheck_socle_sources(id),
 libelle text not null check (length(trim(libelle)) between 1 and 300),
 debut date, fin date, fin_statut text not null check (fin_statut in ('connue', 'inconnue')),
 limites text not null check (length(trim(limites)) between 1 and 3000),
 cree_par uuid not null default auth.uid(), cree_le timestamptz not null default now(),
 check ((fin_statut = 'connue' and fin is not null) or (fin_statut = 'inconnue' and fin is null)),
 check (fin is null or debut is null or fin >= debut)
);
create table public.convention_regles_documentaires (
 id uuid primary key default gen_random_uuid(),
 version_id uuid not null references public.convention_versions(id),
 contexte text not null check (contexte in ('heures_supplementaires','classification','minima','primes','conges','autre')),
 articles text not null check (length(trim(articles)) between 1 and 500),
 description text not null check (length(trim(description)) between 1 and 5000),
 limites text not null check (length(trim(limites)) between 1 and 3000),
 cree_par uuid not null default auth.uid(), cree_le timestamptz not null default now()
);
create table public.convention_examens (
 id uuid primary key default gen_random_uuid(),
 regle_id uuid not null references public.convention_regles_documentaires(id),
 nature text not null check (nature in ('documentaire','juridique')),
 decision text not null check (decision in ('validee','a_revoir','rejetee')),
 justification text not null check (length(trim(justification)) between 1 and 5000),
 examine_par uuid not null default auth.uid(), examine_le timestamptz not null default now()
);
create index on public.convention_versions(texte_id);
create index on public.convention_regles_documentaires(version_id, contexte);
create index on public.convention_examens(regle_id, examine_le desc, id);

alter table public.convention_textes enable row level security;
alter table public.convention_versions enable row level security;
alter table public.convention_regles_documentaires enable row level security;
alter table public.convention_examens enable row level security;
revoke all on public.convention_textes, public.convention_versions, public.convention_regles_documentaires, public.convention_examens from public, anon, authenticated;
grant select on public.convention_textes, public.convention_versions, public.convention_regles_documentaires, public.convention_examens to authenticated;
-- Les colonnes acteur, horodatage et identifiant ne sont jamais fournies par le client.
grant insert (pays_code, titre, champ) on public.convention_textes to authenticated;
grant insert (texte_id, source_id, libelle, debut, fin, fin_statut, limites) on public.convention_versions to authenticated;
grant insert (version_id, contexte, articles, description, limites) on public.convention_regles_documentaires to authenticated;
grant insert (regle_id, nature, decision, justification) on public.convention_examens to authenticated;
create policy convention_textes_mfa on public.convention_textes as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy convention_versions_mfa on public.convention_versions as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy convention_regles_mfa on public.convention_regles_documentaires as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy convention_examens_mfa on public.convention_examens as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy convention_textes_read on public.convention_textes for select to authenticated using (public.encheck_est_super_admin());
create policy convention_textes_insert on public.convention_textes for insert to authenticated with check (auth.uid() is not null and public.encheck_est_super_admin());
create policy convention_versions_read on public.convention_versions for select to authenticated using (public.encheck_est_super_admin());
create policy convention_versions_insert on public.convention_versions for insert to authenticated with check (auth.uid() is not null and public.encheck_est_super_admin());
create policy convention_regles_read on public.convention_regles_documentaires for select to authenticated using (public.encheck_est_super_admin());
create policy convention_regles_insert on public.convention_regles_documentaires for insert to authenticated with check (auth.uid() is not null and public.encheck_est_super_admin());
create policy convention_examens_read on public.convention_examens for select to authenticated using (public.encheck_est_super_admin());
create policy convention_examens_insert on public.convention_examens for insert to authenticated with check (auth.uid() is not null and public.encheck_est_super_admin());
comment on table public.convention_examens is 'Avis documentaire ou juridique, non une décision d’applicabilité ni une activation de paie.';
commit;
