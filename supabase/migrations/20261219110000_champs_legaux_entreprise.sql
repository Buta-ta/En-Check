-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- 🏢 CHAMPS LÉGAUX ET D'IDENTITÉ DE L'EMPLOYEUR SUR `enterprises`
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════
--
-- POURQUOI CES COLONNES
--   Le modal « Fiche employeur » (Mon entreprise > Mes informations) doit
--   afficher et saisir l'identité complète de l'employeur, au même titre que
--   la fiche salarié. Certaines colonnes existent déjà (name, code,
--   country_code, currency, timezone, logo_url, matricule_prefix…). Les
--   colonnes ci-dessous complètent l'employeur : adresse, téléphone, email,
--   identifiants fiscaux et sociaux, forme juridique, date de création,
--   effectif, capital, site web.
--
--   Elles sont affichées dans le modal selon le pays de l'entreprise
--   (`enterprises.country_code`), comme pour la fiche salarié BJ.
--
-- ⚠️ NULL = « non renseigné », jamais une valeur par défaut déduite. Le
--    produit affiche « non renseigné » plutôt que d'inventer une adresse,
--    un numéro fiscal ou une date de création.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.enterprises
  add column if not exists photo_url text,
  add column if not exists adresse_postale text,
  add column if not exists code_postal text,
  add column if not exists ville text,
  add column if not exists telephone text,
  add column if not exists email text,
  add column if not exists site_web text,
  add column if not exists ifu text,
  add column if not exists niu text,
  add column if not exists cnps_employeur text,
  add column if not exists convention_collective text,
  add column if not exists rcs text,
  add column if not exists forme_juridique text,
  add column if not exists date_creation date,
  add column if not exists capital_social numeric(15, 0),
  add column if not exists nombre_employes integer,
  add column if not exists devise text,
  add column if not exists devise_consolidation text;

comment on column public.enterprises.photo_url is
  'Logo ou photo de profil de l''entreprise, affiché dans la fiche employeur.';
comment on column public.enterprises.adresse_postale is
  'Adresse postale du siège de l''entreprise.';
comment on column public.enterprises.code_postal is
  'Code postal du siège.';
comment on column public.enterprises.ville is
  'Ville du siège.';
comment on column public.enterprises.telephone is
  'Téléphone principal de l''entreprise.';
comment on column public.enterprises.email is
  'Email de contact de l''entreprise.';
comment on column public.enterprises.site_web is
  'Site web de l''entreprise.';
comment on column public.enterprises.ifu is
  'Identifiant Fiscal Unique (IFU) de l''entreprise.';
comment on column public.enterprises.niu is
  'Numéro d''Identification Unique (NIU) de l''entreprise.';
comment on column public.enterprises.cnps_employeur is
  'Numéro d''immatriculation de l''employeur à la CNSS.';
comment on column public.enterprises.convention_collective is
  'Convention collective applicable (CCT générale 2005 ou branche).';
comment on column public.enterprises.rcs is
  'Numéro d''immatriculation au Registre du Commerce et des Sociétés (RCS).';
comment on column public.enterprises.forme_juridique is
  'Forme juridique de l''entreprise (SARL, SA, SAS, EURL, etc.).';
comment on column public.enterprises.date_creation is
  'Date de création ou d''immatriculation de l''entreprise.';
comment on column public.enterprises.capital_social is
  'Capital social de l''entreprise, en monnaie de la devise de l''entreprise.';
comment on column public.enterprises.nombre_employes is
  'Effectif de l''entreprise.';
comment on column public.enterprises.devise is
  'Devise de l''entreprise (redondance de `currency` pour la fiche employeur).';
comment on column public.enterprises.devise_consolidation is
  'Devise de consolidation du groupe, le cas échéant.';

-- Borne de cohérence sur l'effectif et le capital saisis.
alter table public.enterprises
  drop constraint if exists enterprises_nombre_employes_bornes;
alter table public.enterprises
  add constraint enterprises_nombre_employes_bornes
  check (nombre_employes is null or (nombre_employes >= 0 and nombre_employes <= 1000000));

alter table public.enterprises
  drop constraint if exists enterprises_capital_social_bornes;
alter table public.enterprises
  add constraint enterprises_capital_social_bornes
  check (capital_social is null or capital_social >= 0);

-- ⚠️ Pas de `grant` ici : les colonnes héritent des privilèges de la table
--    `enterprises`, déjà lue par `authenticated` via ses politiques RLS.
