-- supabase/migrations/20261213090000_registres_obligatoires_benin.sql
-- ═══════════════════════════════════════════════════════════════════════════
--  📕 LES REGISTRES OBLIGATOIRES — CE QUI MANQUAIT À LA BASE
--
--  DÉCISION DU FONDATEUR (round 152) :
--    « En-Check doit gérer ces registres (paie, accidents du travail etc.) »
--    « En Check doit gérer cette déclaration sur imprimé de la caisse »
--
--  CE QUI A ÉTÉ MESURÉ LE 24/10/2026, AVANT CETTE MIGRATION :
--
--    · AUCUNE table d'accidents du travail. Zéro. Alors que l'article 57 de
--      la loi 98-019 impose de déclarer l'accident à l'inspecteur du travail
--      ET à la CNSS dans les 48 HEURES. Une obligation dont le délai se
--      compte en heures, et le produit n'avait pas un seul champ pour la
--      tenir.
--
--    · AUCUNE colonne d'immatriculation CNSS de l'employeur sur `enterprises`.
--      Or l'article 46 du code du travail exige que la lettre de licenciement
--      porte « le numéro d'immatriculation à la caisse de sécurité sociale et
--      l'adresse de l'employeur ». Le produit ne pouvait pas produire une
--      lettre de licenciement légale.
--
--    · Sur 10 salariés actifs, 9 n'ont pas de numéro CNPS. Sans lui, la
--      déclaration nominative de l'article 28 est inexploitable.
--
--  ⚠️ CE QUE CETTE MIGRATION NE FAIT PAS
--
--    · Elle N'INVENTE AUCUN NUMÉRO. Un numéro d'immatriculation ne se déduit
--      pas : il est délivré par la CNSS. Les colonnes sont NULLABLES et
--      l'application les signale comme manquantes.
--    · Elle NE CRÉE PAS de registre du personnel : il existe déjà, et il se
--      CONSTruit à partir de `employees` (src/lib/registrePersonnel.js). Un
--      registre recopié serait un registre qui se désynchronise.
--
--  ⚠️ HIÉRARCHIE DES SOURCES, RAPPELÉE ICI POUR QUE PERSONNE NE L'OUBLIE
--    Loi 98-004 art. 46 et 285 · Loi 98-019 art. 28 et 57 :
--      textes LUS → règle opposable.
--    Arrêté 470/MFPTRA/2004 (registre d'employeur) et arrêté
--      155/MFPTRA/2003 (bulletin de paie) : EXISTENCE CERTAINE, CONTENU NON LU
--      → aucune colonne n'est ajoutée sur la foi de leur contenu supposé.
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- 1. L'IMMATRICULATION DE L'EMPLOYEUR
-- ───────────────────────────────────────────────────────────────────────────
alter table public.enterprises
  add column if not exists cnss_employer_number text,
  add column if not exists cnss_registered_on    date;

comment on column public.enterprises.cnss_employer_number is
  'Numéro d''immatriculation CNSS de l''employeur. Délivré par la Caisse — jamais '
  'déduit. Exigé sur la lettre de licenciement par l''article 46 du code du travail '
  '(loi 98-004). Alimente aussi la colonne A de la déclaration nominative (loi 98-019, '
  'art. 28). NULL = non renseigné, et signalé comme tel.';

comment on column public.enterprises.cnss_registered_on is
  'Date d''immatriculation de l''employeur à la CNSS. NULL = inconnue.';

-- ───────────────────────────────────────────────────────────────────────────
-- 2. LES ACCIDENTS DU TRAVAIL — l'obligation des 48 heures
-- ───────────────────────────────────────────────────────────────────────────
create table if not exists public.work_accidents (
  id                       uuid primary key default gen_random_uuid(),
  enterprise_id            uuid not null references public.enterprises(id) on delete cascade,
  employee_id              uuid not null references public.employees(id) on delete restrict,

  -- ⚠️ DEUX DATES, JAMAIS UNE SEULE.
  --    `survenu_le` : quand l'accident a eu lieu.
  --    `informe_le` : quand l'EMPLOYEUR l'a appris.
  --    Le délai de 48 h court à partir de la SECONDE (« dès qu'il en a été
  --    informé », art. 57). Les confondre fait perdre des heures de délai —
  --    ou en fait gagner à tort.
  survenu_le               timestamptz not null,
  informe_le               timestamptz,
  informe_par              text,

  nature                   text not null,
  circonstances            text,
  gravite                  text not null,
  arret_jours              integer,
  temoins                  text,

  -- Les deux destinataires de l'article 57, stockés SÉPARÉMENT.
  -- Un seul ne suffit pas : la loi les nomme tous les deux.
  declaration_inspection_le timestamptz,
  declaration_cnss_le       timestamptz,

  statut                   text not null default 'ouvert',
  created_by               uuid,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),

  constraint work_accidents_gravite_check
    check (gravite in ('sans_arret', 'avec_arret', 'hospitalisation', 'mortel', 'non_renseignee')),
  constraint work_accidents_statut_check
    check (statut in ('ouvert', 'declare', 'clos')),
  -- L'information ne peut pas précéder l'accident.
  constraint work_accidents_informe_apres_check
    check (informe_le is null or informe_le >= survenu_le),
  constraint work_accidents_arret_positif
    check (arret_jours is null or arret_jours >= 0)
);

comment on table public.work_accidents is
  'Registre des accidents du travail. Article 57, loi 98-019 du 21/03/2003 : '
  'déclaration simultanée à l''inspecteur du travail du ressort ET à la CNSS dans '
  'les 48 heures à compter de l''information de l''employeur. '
  'NULL sur `informe_le` = délai non calculable, et l''application le dit — elle ne '
  'conclut jamais « à l''heure » par défaut.';

comment on column public.work_accidents.informe_le is
  'Date et heure auxquelles l''EMPLOYEUR a été informé — point de départ du délai de '
  '48 h. NULL = inconnu, et la déclaration est alors signalée comme non calculable.';

create index if not exists idx_work_accidents_entreprise
  on public.work_accidents (enterprise_id, survenu_le desc);
create index if not exists idx_work_accidents_employe
  on public.work_accidents (employee_id, survenu_le desc);

-- ───────────────────────────────────────────────────────────────────────────
-- 3. RLS — même modèle que le reste du produit
-- ───────────────────────────────────────────────────────────────────────────
alter table public.work_accidents enable row level security;

-- ⚠️ LE MODÈLE RLS RÉEL DU PRODUIT — mesuré, pas supposé.
--
--    J'ai d'abord écrit cette migration avec trois fonctions inventées
--    (`user_enterprise_id`, `current_enterprise_id`, `ma_entreprise_id`).
--    AUCUNE N'EXISTE dans le schéma. La migration aurait échoué.
--
--    Le modèle réel, lu dans `pg_policies` le 24/10/2026 :
--      encheck_custom_row_allowed(p_table, p_action, p_row)
--        → `encheck_custom_role_id()` : s'il est NULL, la politique laisse
--          TOUT passer (modèle hérité, géré par d'autres politiques) ;
--        → sinon, une LISTE BLANCHE de tables par `case` + un module.
--
--    Conséquence non négligeable : une table absente de ce `case` renvoie
--    `false`, c'est-à-dire INACCESSIBLE aux administrateurs à rôle restreint.
--    Il faut donc AJOUTER les deux tables à la liste blanche, sinon elles
--    n'existeraient que pour les comptes sans rôle restreint.
do $$
declare
  def text;
begin
  select pg_get_functiondef(p.oid) into def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'encheck_custom_row_allowed';

  if def is null then
    raise exception
      'encheck_custom_row_allowed est introuvable : le modèle RLS du produit a changé. '
      'La migration refuse de continuer à l''aveugle.';
  end if;

  -- ⚠️ Le remplacement est MONOLIGNE, et ce n'est pas un détail de style :
  --    une chaîne littérale PostgreSQL ne peut pas s'écrire sur plusieurs
  --    lignes. La première version de cette migration le faisait, et la
  --    requête a été rejetée par le serveur (« unterminated quoted string »).
  --    En PL/pgSQL l'indentation n'a aucune importance : la branche `when`
  --    peut suivre sur la même ligne.

  -- 1. Rattacher work_accidents au module paie (c'est une pièce de paie :
  --    il déclenche des indemnités et se déclare à la CNSS).
  if position('when ''work_accidents'' then ''payroll''' in def) = 0 then
    def := replace(
      def,
      'when ''employee_payslips'' then ''payroll''',
      'when ''employee_payslips'' then ''payroll'' when ''work_accidents'' then ''payroll'''
    );
  end if;

  -- 2. Rattacher cnss_declarations au même module.
  if position('when ''cnss_declarations'' then ''payroll''' in def) = 0 then
    def := replace(
      def,
      'when ''employee_payslips'' then ''payroll''',
      'when ''employee_payslips'' then ''payroll'' when ''cnss_declarations'' then ''payroll'''
    );
  end if;

  execute def;
end $$;

-- Les politiques, au modèle exact du produit : lecture, création, mise à jour.
-- Pas de politique DELETE : un registre d'accidents ne se supprime pas.
create policy work_accidents_read on public.work_accidents
  for select using (encheck_custom_row_allowed('work_accidents', 'read', to_jsonb(work_accidents.*)));
create policy work_accidents_create on public.work_accidents
  for insert with check (encheck_custom_row_allowed('work_accidents', 'create', to_jsonb(work_accidents.*)));
create policy work_accidents_update on public.work_accidents
  for update using (encheck_custom_row_allowed('work_accidents', 'update', to_jsonb(work_accidents.*)));

-- ───────────────────────────────────────────────────────────────────────────
-- 4. LE REGISTRE DES DÉCLARATIONS CNSS — la trace de ce qui a été déposé
-- ───────────────────────────────────────────────────────────────────────────
-- ⚠️ Pourquoi stocker une DÉCLARATION et pas seulement la recalculer :
--    une déclaration déposée est un FAIT daté. La recalculer plus tard donne
--    un autre chiffre (un salarié parti, un bulletin rectifié) et l'écart
--    avec ce qui a été réellement déclaré devient invisible — exactement ce
--    que la CNSS cherche lors d'un contrôle de l'assiette.
create table if not exists public.cnss_declarations (
  id                 uuid primary key default gen_random_uuid(),
  enterprise_id      uuid not null references public.enterprises(id) on delete cascade,

  periode_mois       integer not null check (periode_mois between 1 and 12),
  periode_annee      integer not null check (periode_annee between 2000 and 2100),

  -- Le numéro au moment du dépôt : il peut changer, et l'historique doit
  -- garder celui qui a servi.
  numero_employeur   text,

  nombre_travailleurs integer not null default 0 check (nombre_travailleurs >= 0),
  masse_salariale    numeric(14,2),
  -- ⚠️ Une masse salariale partielle n'est pas une masse salariale. Le drapeau
  --    empêche qu'un total incomplet soit relu comme définitif.
  masse_incomplete   boolean not null default false,

  taux_employeur     numeric(6,2),
  taux_salarie       numeric(6,2),
  ecart_taux         jsonb,

  deposee_le         timestamptz,
  reference_depot    text,
  statut             text not null default 'brouillon',

  created_by         uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint cnss_declarations_statut_check
    check (statut in ('brouillon', 'produite', 'deposee', 'rejetee'))
);

comment on table public.cnss_declarations is
  'Trace des déclarations nominatives de salaires (loi 98-019, art. 28). '
  'Une déclaration déposée est un fait daté : la recalculer plus tard donnerait un '
  'autre chiffre et rendrait invisible l''écart avec ce qui a été réellement déclaré.';

create unique index if not exists ux_cnss_declarations_periode
  on public.cnss_declarations (enterprise_id, periode_annee, periode_mois)
  where statut <> 'rejetee';

create index if not exists idx_cnss_declarations_entreprise
  on public.cnss_declarations (enterprise_id, periode_annee desc, periode_mois desc);

alter table public.cnss_declarations enable row level security;

create policy cnss_declarations_read on public.cnss_declarations
  for select using (encheck_custom_row_allowed('cnss_declarations', 'read', to_jsonb(cnss_declarations.*)));
create policy cnss_declarations_create on public.cnss_declarations
  for insert with check (encheck_custom_row_allowed('cnss_declarations', 'create', to_jsonb(cnss_declarations.*)));
create policy cnss_declarations_update on public.cnss_declarations
  for update using (encheck_custom_row_allowed('cnss_declarations', 'update', to_jsonb(cnss_declarations.*)));

-- ───────────────────────────────────────────────────────────────────────────
-- 5. TRIGGER updated_at — même convention que le reste du schéma
-- ───────────────────────────────────────────────────────────────────────────
create or replace function public.toucher_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trg_work_accidents_updated on public.work_accidents;
create trigger trg_work_accidents_updated
  before update on public.work_accidents
  for each row execute function public.toucher_updated_at();

drop trigger if exists trg_cnss_declarations_updated on public.cnss_declarations;
create trigger trg_cnss_declarations_updated
  before update on public.cnss_declarations
  for each row execute function public.toucher_updated_at();

-- ───────────────────────────────────────────────────────────────────────────
-- 6. LA LISTE DES SALARIÉS NON DÉCLARABLES — une vue, pas une requête répétée
-- ───────────────────────────────────────────────────────────────────────────
-- ⚠️ Elle existe pour une raison précise : 9 salariés actifs sur 10 n'ont pas
--    de numéro CNPS. Ce n'est pas un détail de qualité de données — c'est ce
--    qui empêche la déclaration de l'article 28 d'être produite.
create or replace view public.v_salaries_non_declarables as
select
  e.id                as employee_id,
  e.enterprise_id,
  e.matricule,
  trim(coalesce(e.last_name, '') || ' ' || coalesce(e.first_name, '')) as nom_complet,
  e.hire_date,
  e.is_active,
  (e.cnps_number is null or btrim(e.cnps_number) = '')   as sans_numero_assurance,
  (e.hire_date is null)                                  as sans_date_embauche,
  (e.contract_type is null or btrim(e.contract_type) = '') as sans_type_contrat
from public.employees e
where e.is_active
  and (
    e.cnps_number is null or btrim(e.cnps_number) = ''
    or e.hire_date is null
    or e.contract_type is null or btrim(e.contract_type) = ''
  );

comment on view public.v_salaries_non_declarables is
  'Salariés actifs dont une donnée empêche la déclaration nominative (loi 98-019, '
  'art. 28). La colonne B de la déclaration (numéro d''assurance) est le lien entre '
  'le salarié et son compte CNSS : sans elle, la déclaration est inexploitable.';
