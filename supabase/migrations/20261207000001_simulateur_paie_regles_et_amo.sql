-- ═══════════════════════════════════════════════════════════════════════════
-- SIMULATEUR DE PAIE — les données qui manquaient
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Trois trous, trois tables/colonnes. Aucune ne contient de valeur par défaut
-- sur une donnée que l'entreprise doit fournir : le vide doit rester vide.
--
--   1. `taux_risques_professionnels` — attribué par la CNSS, jamais deviné.
--   2. `payroll_rule_choices`        — la trace des choix de l'utilisateur.
--   3. `employee_amo`                — la prime AMO réelle, par salarié.
--
-- ⚠️ AUCUN `default` chiffré. Un défaut à 0 sur le taux de risques ferait
--    exactement ce que ce chantier combat : un chiffre plausible et faux.
--
-- ⚠️ ERREUR CORRIGÉE AVANT EXÉCUTION : ma première rédaction visait
--    `enterprise_payroll_config`. Cette table N'EXISTE PAS — la vraie est
--    `payroll_settings`. La migration aurait échoué sur la première ligne,
--    et le code applicatif avec elle. Vérifié en interrogeant la vraie base
--    le 24 octobre 2026, pas en relisant le dépôt.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Le taux de risques professionnels ────────────────────────────────────
--    Il n'est PAS un choix : la CNSS l'attribue selon l'activité de
--    l'entreprise, et il est attaché à son numéro employeur.
--    Fourchette légale : 1 % à 4 %.
--
--    ⚠️ `numeric(5,2)` et pas `integer` : un taux de 2,5 % existe.
--    ⚠️ PAS de `default 1` : on ne peut pas supposer un taux.
alter table public.payroll_settings
  add column if not exists taux_risques_professionnels numeric(5,2);

alter table public.payroll_settings
  add column if not exists taux_risques_piece text;

alter table public.payroll_settings
  add column if not exists taux_risques_le date;

comment on column public.payroll_settings.taux_risques_professionnels is
  'Taux de risques professionnels CNSS, en pourcentage. Attribué selon l''activité, '
  'attaché au numéro employeur. NULL = non renseigné : le calcul patronal doit être '
  'signalé incomplet, JAMAIS complété par un défaut.';

comment on column public.payroll_settings.taux_risques_piece is
  'Référence de la pièce justificative (notification d''affiliation CNSS).';

-- Une contrainte de plage, mais PAS de contrainte de présence :
-- `NULL` est autorisé, parce qu'une entreprise peut ne pas l'avoir encore.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'payroll_settings_risques_chk'
  ) then
    alter table public.payroll_settings
      add constraint payroll_settings_risques_chk
      check (
        taux_risques_professionnels is null
        or (taux_risques_professionnels >= 1 and taux_risques_professionnels <= 4)
      );
  end if;
end $$;

-- ── 2. La trace des choix ──────────────────────────────────────────────────
--    Chaque choix de règle est conservé avec sa source, son état, l'écart
--    mesuré et son auteur. Un choix non tracé ne se défend pas en contrôle.
--
--    ⚠️ On garde l'ÉCART et le SALAIRE DE RÉFÉRENCE : un choix se juge au
--       moment où il est fait. Si le barème change ensuite, l'écart d'hier
--       reste la preuve de ce qui a été décidé.
create table if not exists public.payroll_rule_choices (
  id                 uuid primary key default gen_random_uuid(),
  enterprise_id      uuid not null references public.enterprises(id) on delete cascade,
  rule_key           text not null,
  valeur             text not null,
  etat               text not null,
  source_texte       text,
  source_date        date,
  ecart_impot        numeric(14,2),
  ecart_net          numeric(14,2),
  ecart_cout         numeric(14,2),
  salaire_reference  numeric(14,2),
  mois_reference     smallint,
  choisi_par         uuid references public.admins(id) on delete set null,
  choisi_le          timestamptz not null default now(),
  actif              boolean not null default true
);

comment on table public.payroll_rule_choices is
  'Trace des règles où la loi est muette et où l''entreprise a tranché. '
  'Conservée avec source, écart mesuré et auteur.';

comment on column public.payroll_rule_choices.etat is
  'sourcee = la loi tranche ; usage = usage constaté sans article ; '
  'choisie = décision de l''entreprise.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'payroll_rule_choices_etat_chk'
  ) then
    alter table public.payroll_rule_choices
      add constraint payroll_rule_choices_etat_chk
      check (etat in ('sourcee', 'usage', 'choisie'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'payroll_rule_choices_rule_key_chk'
  ) then
    alter table public.payroll_rule_choices
      add constraint payroll_rule_choices_rule_key_chk
      check (rule_key in ('its_tranches', 'its_base', 'vps_taux'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'payroll_rule_choices_mois_chk'
  ) then
    alter table public.payroll_rule_choices
      add constraint payroll_rule_choices_mois_chk
      check (mois_reference is null or (mois_reference between 1 and 12));
  end if;
end $$;

-- Un seul choix ACTIF par règle et par entreprise. Les anciens sont conservés
-- (`actif = false`) : l'historique ne se supprime pas.
create unique index if not exists payroll_rule_choices_actif_uniq
  on public.payroll_rule_choices (enterprise_id, rule_key)
  where actif;

create index if not exists payroll_rule_choices_entreprise_idx
  on public.payroll_rule_choices (enterprise_id, choisi_le desc);

-- ── 3. L'AMO par salarié ───────────────────────────────────────────────────
--    Décret n° 2025-672 du 29 octobre 2025.
--      art. 5  : chaque salarié est couvert, sans seuil d'effectif ;
--      art. 10 : l'employeur paie AU MOINS 80 % de la prime ; le solde (20 %
--                au plus) est retenu à la source ;
--      art. 23 : polices transmises à la CNSS dans les 12 mois suivant la
--                publication — soit le 29 octobre 2026 ;
--      art. 25 : 200 000 F d'amende par salarié non affilié.
--
--    ⚠️ `part_employeur_pct` a un défaut à 80 : c'est un PLANCHER légal, pas
--       une estimation. Le laisser vide reviendrait à traiter la loi comme
--       une donnée incertaine.
--    ⚠️ `prime_annuelle` n'a AUCUN défaut : c'est le prix du contrat réel,
--       et le tarif de référence (16 000 F adulte / 9 000 F enfant) n'est
--       qu'un ordre de grandeur, pas un montant dû.
create table if not exists public.employee_amo (
  employee_id         uuid primary key references public.employees(id) on delete cascade,
  organisme           text,
  prime_annuelle      numeric(14,2),
  part_employeur_pct  numeric(5,2) not null default 80,
  nb_ayants_droit     smallint not null default 0,
  police_reference    text,
  date_effet          date,
  cree_le             timestamptz not null default now(),
  maj_le              timestamptz not null default now()
);

comment on table public.employee_amo is
  'Couverture AMO par salarié (décret 2025-672). La part salariale est retenue '
  'à la source par l''employeur, qui paie la prime globale à l''assureur.';

comment on column public.employee_amo.part_employeur_pct is
  'Plancher légal : 80 % (décret 2025-672, art. 10). Peut être supérieur, '
  'jamais inférieur.';

comment on column public.employee_amo.prime_annuelle is
  'Prime RÉELLE du contrat. NULL = inconnue : le simulateur doit le dire, et '
  'non appliquer le tarif de référence comme si c''était un montant dû.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'employee_amo_part_chk'
  ) then
    alter table public.employee_amo
      add constraint employee_amo_part_chk
      check (part_employeur_pct >= 80 and part_employeur_pct <= 100);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'employee_amo_ayants_chk'
  ) then
    alter table public.employee_amo
      add constraint employee_amo_ayants_chk
      check (nb_ayants_droit >= 0 and nb_ayants_droit <= 5);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'employee_amo_prime_chk'
  ) then
    alter table public.employee_amo
      add constraint employee_amo_prime_chk
      check (prime_annuelle is null or prime_annuelle >= 0);
  end if;
end $$;

-- ── 4. La sécurité, dans la ligne du projet ────────────────────────────────
--    Le projet a UNE fonction de contrôle d'accès : `admin_has_access_to_enterprise`.
--    ⚠️ Ma première version appelait `encheck_est_membre_entreprise`, qui
--       N'EXISTE PAS. Elle aurait créé les tables sans AUCUNE politique —
--       et le `if exists` l'aurait fait en silence. C'est exactement le genre
--       d'erreur que ce chantier combat : un contrôle qui ne s'exécute pas
--       doit échouer, pas passer inaperçu.
--       👉 Désormais : pas de `if exists`, la fonction est requise.
alter table public.payroll_rule_choices enable row level security;
alter table public.employee_amo enable row level security;

-- Prérequis explicite : si la fonction manque, la migration s'arrête ici.
do $$
begin
  if not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'admin_has_access_to_enterprise'
  ) then
    raise exception
      'admin_has_access_to_enterprise absente : RLS non installable, migration interrompue.';
  end if;
end $$;

drop policy if exists payroll_rule_choices_lecture on public.payroll_rule_choices;
create policy payroll_rule_choices_lecture on public.payroll_rule_choices
  for select to authenticated
  using (public.admin_has_access_to_enterprise(enterprise_id));

drop policy if exists payroll_rule_choices_ecriture on public.payroll_rule_choices;
create policy payroll_rule_choices_ecriture on public.payroll_rule_choices
  for insert to authenticated
  with check (public.admin_has_access_to_enterprise(enterprise_id));

drop policy if exists payroll_rule_choices_maj on public.payroll_rule_choices;
create policy payroll_rule_choices_maj on public.payroll_rule_choices
  for update to authenticated
  using (public.admin_has_access_to_enterprise(enterprise_id))
  with check (public.admin_has_access_to_enterprise(enterprise_id));

drop policy if exists employee_amo_lecture on public.employee_amo;
create policy employee_amo_lecture on public.employee_amo
  for select to authenticated
  using (
    exists (
      select 1 from public.employees e
       where e.id = employee_amo.employee_id
         and public.admin_has_access_to_enterprise(e.enterprise_id)
    )
  );

drop policy if exists employee_amo_ecriture on public.employee_amo;
create policy employee_amo_ecriture on public.employee_amo
  for all to authenticated
  using (
    exists (
      select 1 from public.employees e
       where e.id = employee_amo.employee_id
         and public.admin_has_access_to_enterprise(e.enterprise_id)
    )
  )
  with check (
    exists (
      select 1 from public.employees e
       where e.id = employee_amo.employee_id
         and public.admin_has_access_to_enterprise(e.enterprise_id)
    )
  );

-- ⚠️ AUCUN accès anonyme. `revoke` explicite : sans cela, un GRANT antérieur
--    sur le schéma pourrait suffire à lire des primes d'assurance.
revoke all on table public.payroll_rule_choices from anon;
revoke all on table public.employee_amo from anon;

grant select, insert, update on table public.payroll_rule_choices to authenticated;
grant select, insert, update, delete on table public.employee_amo to authenticated;

-- ── 5. Contrôle ────────────────────────────────────────────────────────────
do $$
declare
  v_cols int;
  v_tables int;
begin
  select count(*) into v_cols
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'payroll_settings'
     and column_name like 'taux_risques%';

  select count(*) into v_tables
    from information_schema.tables
   where table_schema = 'public'
     and table_name in ('payroll_rule_choices', 'employee_amo');

  if v_cols <> 3 then
    raise exception 'Attendu 3 colonnes taux_risques, trouvé %', v_cols;
  end if;
  if v_tables <> 2 then
    raise exception 'Attendu 2 tables, trouvé %', v_tables;
  end if;

  -- ⚠️ Une table sans politique est une table ouverte. On le vérifie.
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname in ('payroll_rule_choices', 'employee_amo')
       and c.relrowsecurity = false
  ) then
    raise exception 'RLS absente sur une des deux tables du simulateur.';
  end if;

  if (select count(*) from pg_policies
       where schemaname = 'public' and tablename = 'payroll_rule_choices') < 3 then
    raise exception 'Politiques manquantes sur payroll_rule_choices.';
  end if;

  raise notice 'Simulateur : 3 colonnes taux_risques, 2 tables, RLS et politiques vérifiées.';
  raise notice 'Le taux de risques reste NULL tant que l''entreprise ne l''a pas fourni. C''est voulu.';
end $$;
