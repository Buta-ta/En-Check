-- ═══════════════════════════════════════════════════════════════════════════
-- 🔒 FERMER LES TABLES DE SAUVEGARDE À LA CLÉ PUBLIQUE
--
-- MESURE DU 24/10/2026, AVANT CETTE MIGRATION
-- ───────────────────────────────────────────────────────────────────────────
-- Sur 145 tables du schéma `public`, 4 n'avaient AUCUNE RLS :
--
--   encheck_corrections_demandes        0 ligne   (vide)
--   encheck_sauvegardes                 5 lignes  (en-têtes de sauvegarde)
--   encheck_sauvegarde_tables         672 lignes  (DONNÉES, GRANT refusé)
--   encheck_sauvegarde_modele_ennous   13 lignes  ⚠️ EXPOSÉE
--
-- Sur les trois « sauvegardes », le GRANT par défaut de Supabase ne laissait
-- en réalité RIEN passer — sauf pour `encheck_sauvegarde_modele_ennous`, qui
-- accordait à `anon` ET `authenticated` :
--
--     SELECT · INSERT · UPDATE · DELETE · TRUNCATE · REFERENCES · TRIGGER
--
-- `anon` est le rôle de la clé publique. Cette clé est dans le bundle
-- JavaScript, donc publique par construction. Concrètement, AVANT cette
-- migration, n'importe qui pouvait, sans être connecté :
--
--   · lire  : les règles fiscales de l'entreprise (tranches, cotisations,
--             abattements) — lues par `anon` en SELECT ;
--   · écrire : les MODIFIER (UPDATE), en AJOUTER (INSERT) ;
--   · vider : les effacer (DELETE, TRUNCATE).
--
-- Pourquoi c'est grave au-delà de la donnée elle-même : un barème modifié
-- avant un calcul produit une paie FAUSSE qui a l'air normale. Ce n'est pas
-- une fuite de lecture, c'est une corruption d'intégrité — et elle serait
-- indétectable après coup, puisque le bulletin ne dirait pas d'où venait la
-- règle.
--
-- ⚠️ CE QUE J'AI DÛ VÉRIFIER AVANT D'ÉCRIRE, ET QUI CHANGE L'AMPLEUR
--    Le nom `encheck_sauvegarde_tables` inquiétait : 672 lignes avec une
--    colonne `donnees` jsonb, potentiellement toute la base. Vérifié dans
--    `information_schema.role_table_grants` : aucun GRANT pour `anon` ni
--    `authenticated`. Sur Supabase, `anon` n'a rien par défaut : la table
--    était donc fermée PAR ABSENCE DE DROIT. Il ne fallait pas la « corriger »
--    en la croyant exposée — on l'aurait fermée en la croyant ouverte, ce qui
--    ne coûte rien, mais on aurait écrit un rapport faux.
--
-- CE QUE FAIT CETTE MIGRATION
--    1. Active la RLS sur les 4 tables (défense en profondeur : même si un
--       GRANT traînait un jour, la RLS resterait devant).
--    2. Révoque TOUS les droits de `anon` et `authenticated` sur les 4.
--       Aucune politique n'est créée : personne ne passe, sauf le
--       `service_role` (les scripts de sauvegarde), qui contourne la RLS.
--    3. Vérifie elle-même qu'il ne reste aucun GRANT — et échoue sinon.
--
-- ⚠️ POURQUOI AUCUNE POLITIQUE PLUTÔT QU'UNE POLITIQUE RESTRICTIVE
--    Une politique `using (false)` dit « on a réfléchi et on refuse ».
--    L'absence de politique dit la même chose, mais ne peut pas être
--    mal écrite. Pour des tables que l'application ne lit JAMAIS (vérifié :
--    aucun `from('encheck_sauvegarde…')` dans `src/`), la politique la plus
--    sûre est celle qui n'existe pas.
--
-- Idempotent : rejouable sans conséquence.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. La RLS, sur les quatre ───────────────────────────────────────────────
alter table public.encheck_sauvegarde_modele_ennous  enable row level security;
alter table public.encheck_sauvegarde_tables         enable row level security;
alter table public.encheck_sauvegardes               enable row level security;
alter table public.encheck_corrections_demandes      enable row level security;

-- ── 2. Plus aucun droit pour les rôles exposés à la clé publique ────────────
revoke all on public.encheck_sauvegarde_modele_ennous from anon, authenticated;
revoke all on public.encheck_sauvegarde_tables        from anon, authenticated;
revoke all on public.encheck_sauvegardes              from anon, authenticated;
revoke all on public.encheck_corrections_demandes     from anon, authenticated;

--  La séquence d'identification, s'il en existe une : sans ça, un INSERT
--  refusé laisserait quand même la séquence avancer, et les identifiants
--  deviendraient observables par différence.
do $$
declare
  v_seq text;
begin
  for v_seq in
    select pg_get_serial_sequence('public.encheck_sauvegarde_modele_ennous', 'id')
  loop
    if v_seq is not null then
      execute format('revoke all on sequence %s from anon, authenticated', v_seq);
    end if;
  end loop;
end $$;

-- ── 3. Le contrôle qui prouve que la migration a fait ce qu'elle dit ────────
do $$
declare
  v_restants int;
  v_sans_rls int;
begin
  select count(*) into v_restants
    from information_schema.role_table_grants
   where table_schema = 'public'
     and table_name in (
       'encheck_sauvegarde_modele_ennous', 'encheck_sauvegarde_tables',
       'encheck_sauvegardes', 'encheck_corrections_demandes'
     )
     and grantee in ('anon', 'authenticated');

  if v_restants > 0 then
    raise exception
      'Fermeture incomplète : % droit(s) subsistent pour anon/authenticated.', v_restants;
  end if;

  select count(*) into v_sans_rls
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind = 'r'
     and c.relname in (
       'encheck_sauvegarde_modele_ennous', 'encheck_sauvegarde_tables',
       'encheck_sauvegardes', 'encheck_corrections_demandes'
     )
     and c.relrowsecurity = false;

  if v_sans_rls > 0 then
    raise exception 'RLS non activée sur % table(s).', v_sans_rls;
  end if;

  raise notice 'Tables de sauvegarde fermées : 0 droit anon/authenticated, RLS active sur 4.';
end $$;

commit;
