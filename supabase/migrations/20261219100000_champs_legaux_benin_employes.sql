-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════
-- 🇧🇯 CHAMPS LÉGAUX BÉNINOIS SUR LA FICHE SALARIÉ
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════
--
-- POURQUOI CES COLONNES
--   Le Code du travail béninois (loi 98-004, loi 2017-05, CCT 2005) et les
--   arrêtés d'application exigent des mentions que la fiche salarié ne
--   stockait pas : adresse du salarié, lieu de travail, salaire de base,
--   primes/avantages, mode et date de paiement, durée hebdomadaire,
--   temps plein/partiel, délai de préavis, motif et renouvellement du CDD,
--   convention collective, date/lieu/statut de la signature.
--
--   Elles sont ajoutées à `employees` pour que le modal `FicheEmployeModal`
--   puisse les saisir quand l'entreprise du salarié est au Bénin
--   (`enterprises.country_code = 'BJ'`). Elles n'ont aucun effet sur le
--   bulletin de paie : elles rendent la conformité lisible et saisissable.
--
-- ⚠️ NULL = « non renseigné », jamais une valeur par défaut déduite. Le
--    produit affiche « non renseigné » plutôt que d'inventer un salaire,
--    un mode de paiement ou un motif de CDD.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.employees
  add column if not exists adresse_postale text,
  add column if not exists lieu_travail text,
  add column if not exists salaire_base numeric(12, 0),
  add column if not exists primes_avantages text,
  add column if not exists mode_paiement text,
  add column if not exists date_paiement date,
  add column if not exists duree_hebdomadaire integer,
  add column if not exists temps_partiel boolean not null default false,
  add column if not exists delai_preavis integer,
  add column if not exists motif_cdd text,
  add column if not exists renouvellement_cdd boolean not null default false,
  add column if not exists convention_collective text,
  add column if not exists date_signature date,
  add column if not exists lieu_signature text,
  add column if not exists statut_signature text;

comment on column public.employees.adresse_postale is
  'Adresse personnelle du salarié (mention du bulletin de paie, art. 3 de l’'
  || 'arrêté n° 155 du 12 juin 2003).';
comment on column public.employees.lieu_travail is
  'Lieu d’exécution du contrat (code du travail, art. 141 : affichage de la '
  || 'durée et de l’horaire à la charge de l’employeur sur les lieux de travail).';
comment on column public.employees.salaire_base is
  'Salaire de base mensuel, en XOF. Confronté au SMIG et à la classification.';
comment on column public.employees.primes_avantages is
  'Primes et avantages accessoires (mention « primes » et « indemnités » du '
  || 'bulletin, art. 3 de l’arrêté n° 155).';
comment on column public.employees.mode_paiement is
  'Mode de règlement du salaire (virement, espèces, chèque, monnaie mobile…).';
comment on column public.employees.date_paiement is
  'Date de paiement dans le mois (art. 222 : paiement au plus tard huit jours '
  || 'après la fin du mois travaillé ; art. 221 : intervalles réguliers ≤ 1 mois).';
comment on column public.employees.duree_hebdomadaire is
  'Durée hebdomadaire contractuelle (40 h légales, art. 142 ; 2 400 h/an en '
  || 'agriculture, art. 143).';
comment on column public.employees.temps_partiel is
  'Contrat à temps partiel (au moins 1/5 de moins que la durée légale, '
  || 'loi 2017-05, art. 14 ; écrit obligatoire, art. 14).';
comment on column public.employees.delai_preavis is
  'Délai de préavis en jours (code du travail, art. 53 : 15 jours / 1 mois / '
  || '3 mois selon la catégorie).';
comment on column public.employees.motif_cdd is
  'Motif du recours au CDD (CDD = contrat écrit, terme certain, loi 2017-05, '
  || 'art. 12).';
comment on column public.employees.renouvellement_cdd is
  'Le CDD a été renouvelé. Le renouvellement est illimité (loi 2017-05, art. 13) ; '
  || 'à partir du quatrième terme, tout non-renouvellement est précédé d’un préavis.';
comment on column public.employees.convention_collective is
  'Convention collective applicable (CCT générale 2005 si l’entreprise est '
  || 'dans son champ ; sinon préciser la branche ou « aucune »).';
comment on column public.employees.date_signature is
  'Date de signature du contrat par le salarié et l’employeur.';
comment on column public.employees.lieu_signature is
  'Lieu de signature du contrat.';
comment on column public.employees.statut_signature is
  'Statut de signature du contrat : signé / en_attente / non_signe.';

-- Borne de cohérence sur les durées saisies (une durée négative n’a pas de
-- sens ; au-delà de 365 jours ce n’est plus un essai/préavis usuel).
alter table public.employees
  drop constraint if exists employees_duree_hebdomadaire_bornes;
alter table public.employees
  add constraint employees_duree_hebdomadaire_bornes
  check (duree_hebdomadaire is null or (duree_hebdomadaire >= 1 and duree_hebdomadaire <= 168));

alter table public.employees
  drop constraint if exists employees_delai_preavis_bornes;
alter table public.employees
  add constraint employees_delai_preavis_bornes
  check (delai_preavis is null or (delai_preavis >= 0 and delai_preavis <= 365));

-- ⚠️ Pas de `grant` ici : les colonnes héritent des privilèges de la table
--    `employees`, déjà lue par `authenticated` via ses politiques RLS.
