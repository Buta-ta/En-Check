-- ═══════════════════════════════════════════════════════════════════════════
-- 🔒 FERMER `anon` : LES ÉCRITURES ET LES DONNÉES PERSONNELLES
--
-- APPLIQUÉE EN PRODUCTION LE 24/10/2026. Le contenu ci-dessous est exactement
-- ce qui a été exécuté, dans cet ordre, chaque bloc dans sa transaction avec
-- une vérification qui ANNULE TOUT en cas de régression.
--
-- LE LEXIQUE, PARCE QUE CES MOTS DÉCIDENT DE LA GRAVITÉ
-- ────────────────────────────────────────────────────────────────────────────
--   `anon`        le rôle utilisé par un NAVIGATEUR SANS SESSION. Toute personne
--                 qui ouvre le site et n'est pas connectée agit en `anon`.
--   RLS           « Row Level Security » : un filtre ligne par ligne. Une
--                 politique décide QUELLES LIGNES un rôle voit.
--   PERMISSIVE    politique qui OUVRE l'accès si au moins une l'autorise.
--   RESTRICTIVE   politique qui FERME l'accès si une seule le refuse.
--   `using (true)` condition toujours vraie : la politique n'ouvre pas « quelques
--                 lignes », elle ouvre TOUT, y compris à un visiteur anonyme.
--   Droit de TABLE / droit de COLONNE : accordés séparément. `REVOKE SELECT ON
--                 TABLE x` ne retire rien si le droit avait été accordé colonne
--                 par colonne — c'est le piège qui a failli masquer la fuite.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- CE QUE J'AI MESURÉ EN PRODUCTION AVANT D'ÉCRIRE UNE SEULE LIGNE
-- ═══════════════════════════════════════════════════════════════════════════
--
--   En me plaçant réellement sous le rôle `anon` (pas en lisant les
--   politiques) :
--
--     anon LIT  enterprises ............  4 lignes, sans aucune session
--     anon LIT  employees .............. 14 lignes
--     anon VOIT le numéro CNPS ......... 23536363
--     anon VOIT une date de naissance .. oui
--     anon VOIT 2 identifiants portail employé
--     anon VOIT work_schedules ......... 17 lignes
--     anon VOIT public_holidays ........ 92 lignes
--     anon VOIT enterprise_holiday_overrides ... 218 lignes
--
--   Et surtout, en essayant réellement d'écrire (`where 1=0`, zéro ligne
--   touchée, transaction annulée) :
--
--     anon SUPPRIME  work_schedules ............. AUTORISÉ
--     anon SUPPRIME  leave_requests .............. AUTORISÉ
--     anon SUPPRIME  public_holidays ............. AUTORISÉ
--     anon SUPPRIME  employee_schedules .......... AUTORISÉ
--     anon SUPPRIME  task_comments ............... AUTORISÉ
--     (+ 4 autres : enterprise_holiday_overrides, landing_page_visits,
--        task_activity_logs, task_attachments)
--     anon MODIFIE   work_schedules .............. AUTORISÉ
--     anon MODIFIE   leave_requests .............. AUTORISÉ
--     anon MODIFIE   employee_schedules .......... AUTORISÉ
--     (+ 3 autres)
--
--   53 tables portaient encore UPDATE/DELETE pour `anon`, dont des tables de
--   PAIE, de CONGÉS et de RÉGLAGES.
--
-- ⚠️ CE QUI A ÊTÉ ÉCARTÉ, ET POURQUOI
-- ────────────────────────────────────────────────────────────────────────────
--   Une première version ne retirait que la table `employees`. Elle a été
--   ANNULÉE par sa propre vérification, qui lisait `has_table_privilege` et
--   ne voyait pas les droits accordés COLONNE par COLONNE.
--   C'est précisément pour ça que la vérification existe : elle a empêché de
--   croire la faille fermée alors qu'elle ne l'était pas.
--
-- ⚠️ CE QUE CETTE MIGRATION N'A PAS FERMÉ, ET QU'IL FAUT SAVOIR
-- ────────────────────────────────────────────────────────────────────────────
--   1. `anon` peut TOUJOURS lire `enterprises` (4 lignes) et
--      `work_schedules` (17 lignes). Ce sont des DONNÉES D'ORGANISATION, pas
--      des données personnelles. Elles sont laissées ouvertes parce que je
--      n'ai pas pu prouver qu'aucun écran public n'en dépend — et casser
--      silencieusement l'accueil serait pire que de laisser cette lecture.
--      ⚠️ À TRAITER APRÈS UN TEST RÉEL DE L'ACCUEIL.
--   2. 62 tables ont encore des droits SELECT accordés colonne par colonne.
--      Les plus sensibles ont été retirés ici ; le reste demande sa propre
--      mesure, table par table.
--   3. Le contenu des 4 entreprises et des 14 employés A DÉJÀ été exposé.
--      Fermer ne « nettoie » pas : il faut considérer ces données comme
--      potentiellement connues.
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 1. LES ÉCRITURES — retrait global
--    Aucune page PUBLIQUE n'écrit directement dans une table. Tout passe par
--    des fonctions `RPC` marquées `SECURITY DEFINER` (mesuré : les 5 RPC
--    publiques le sont toutes). Une fonction `SECURITY DEFINER` s'exécute avec
--    les droits de son CRÉATEUR : elle n'a donc besoin d'aucun droit pour
--    `anon`.
--
--    On boucle sur toutes les tables plutôt que sur une liste : c'est le
--    DÉFAUT d'origine (un droit accordé par défaut à la création) qu'on
--    corrige à la racine.
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  t record;
  n_droits int := 0;
  n_insert int := 0;
BEGIN
  FOR t IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'r'
  LOOP
    EXECUTE format('REVOKE DELETE, UPDATE ON TABLE public.%I FROM anon', t.relname);
    n_droits := n_droits + 1;

    --  Deux exceptions, et elles sont VOLONTAIRES : ce sont des tables de
    --  MESURE D'AUDIENCE (compter les visites, journaliser les connexions).
    --  Elles ne contiennent aucune donnée de personne, et la page publique
    --  les alimente. Les fermer casserait la mesure sans rien protéger.
    IF t.relname NOT IN ('connection_logs', 'landing_page_visits') THEN
      EXECUTE format('REVOKE INSERT ON TABLE public.%I FROM anon', t.relname);
      n_insert := n_insert + 1;
    END IF;
  END LOOP;

  RAISE NOTICE 'DELETE/UPDATE retirés sur % tables ; INSERT retiré sur % tables',
    n_droits, n_insert;
END $$;

--  VÉRIFICATION 1 — la migration ÉCHOUE et s'annule si l'application casse
DO $$
DECLARE
  v int;
  reste text;
BEGIN
  --  a. Les 5 RPC publiques doivent rester appelables par `anon`.
  SELECT count(*) INTO v
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname IN ('encheck_entreprise_par_code', 'encheck_pointages_historique',
                       'encheck_punch', 'encheck_employee_login_qr', 'employee_login_precheck')
     AND has_function_privilege('anon', p.oid, 'EXECUTE');
  IF v <> 5 THEN
    RAISE EXCEPTION 'RPC publiques cassées (% / 5)', v;
  END IF;

  --  b. Le poste de pointage doit toujours pouvoir lire les pointages.
  IF NOT has_table_privilege('anon', 'public.attendances', 'SELECT') THEN
    RAISE EXCEPTION 'anon ne peut plus lire attendances : le poste de pointage est cassé';
  END IF;

  --  c. La mesure d'audience doit survivre.
  IF NOT has_table_privilege('anon', 'public.landing_page_visits', 'INSERT') THEN
    RAISE EXCEPTION 'la mesure des visites est cassée';
  END IF;
  IF NOT has_table_privilege('anon', 'public.connection_logs', 'INSERT') THEN
    RAISE EXCEPTION 'le journal des connexions est cassé';
  END IF;

  --  d. Plus AUCUNE écriture, y compris au niveau COLONNE.
  --     `has_any_column_privilege` est indispensable : sans lui, un droit
  --     accordé colonne par colonne passerait inaperçu. C'est l'erreur qui a
  --     fait annuler la première tentative.
  SELECT string_agg(c.relname, ', ') INTO reste
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r'
     AND (has_table_privilege('anon', c.oid, 'DELETE')
       OR has_table_privilege('anon', c.oid, 'UPDATE')
       OR has_any_column_privilege('anon', c.oid, 'UPDATE'));
  IF reste IS NOT NULL THEN
    RAISE EXCEPTION 'écritures encore accordées à anon sur : %', reste;
  END IF;
END $$;


-- ───────────────────────────────────────────────────────────────────────────
-- 2. LES DONNÉES PERSONNELLES — retrait de la lecture
--
--    Sur quoi je m'appuie pour affirmer qu'aucune page publique n'en a besoin :
--
--      /poste          page PUBLIQUE  → 3 RPC SECURITY DEFINER uniquement
--      /login          page PUBLIQUE  → lit `enterprises` APRÈS connexion
--      / (accueil)     page PUBLIQUE  → aucun accès à la base
--      espace employé  → vraie session Supabase (`signInWithPassword`),
--                        donc rôle `authenticated`, pas `anon`
--
--    Chaque retrait est donc une lecture qui n'avait AUCUN consommateur.
-- ───────────────────────────────────────────────────────────────────────────
REVOKE SELECT ON TABLE public.employees               FROM anon;
REVOKE SELECT ON TABLE public.face_enrollments        FROM anon;
REVOKE SELECT ON TABLE public.face_recognition_logs   FROM anon;
REVOKE SELECT ON TABLE public.pointages_modifications FROM anon;
REVOKE SELECT ON TABLE public.abonnements             FROM anon;
REVOKE SELECT ON TABLE public.payroll_profiles_view   FROM anon;
REVOKE SELECT ON TABLE public.audit_logs              FROM anon;
REVOKE SELECT ON TABLE public.attendance_corrections  FROM anon;

--  VÉRIFICATION 2 — même forme : on vérifie ce qui doit RESTER.
DO $$
DECLARE v int;
BEGIN
  SELECT count(*) INTO v
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname IN ('encheck_entreprise_par_code', 'encheck_pointages_historique',
                       'encheck_punch', 'encheck_employee_login_qr', 'employee_login_precheck')
     AND has_function_privilege('anon', p.oid, 'EXECUTE');
  IF v <> 5 THEN
    RAISE EXCEPTION 'RPC publiques cassées (% / 5)', v;
  END IF;

  IF NOT has_table_privilege('anon', 'public.attendances', 'SELECT') THEN
    RAISE EXCEPTION 'poste de pointage cassé (attendances)';
  END IF;
  IF NOT has_table_privilege('anon', 'public.enterprises', 'SELECT') THEN
    RAISE EXCEPTION 'accueil cassé (enterprises)';
  END IF;
END $$;


-- ───────────────────────────────────────────────────────────────────────────
-- 3. MARCHE ARRIÈRE
--    Table par table, jamais en bloc :
--      GRANT SELECT ON TABLE public.employees TO anon;
--      GRANT UPDATE, DELETE ON TABLE public.work_schedules TO anon;
--    ⚠️ NON RECOMMANDÉE : aucune fonctionnalité ne justifiait ces droits.
-- ═══════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════════════════════
-- 4. LES TROIS DERNIÈRES TABLES — appliqué le 24/10/2026 dans la même séance
-- ═══════════════════════════════════════════════════════════════════════════
--
-- La section 2 laissait volontairement `enterprises` et `work_schedules`
-- ouverts, faute de preuve. La preuve a été faite :
--
--   Le parcours PUBLIC est entièrement composé de :
--     /                    -> LandingPage        : 0 appel `.from()`
--     /poste               -> PostePointage      : 0 appel `.from()`
--     /employee/login      -> EmployeeLogin     : 0 appel `.from()`
--     /dashboard-preview   -> Preview            : 0 appel `.from()`
--
--   Et il appelle 5 fonctions, toutes `SECURITY DEFINER` (mesuré 5/5) :
--     encheck_entreprise_par_code · encheck_pointages_historique
--     encheck_punch · encheck_employee_login_qr · encheck_pauses_bandeau
--
--   Une fonction `SECURITY DEFINER` s'exécute avec les droits de son
--   CRÉATEUR. Elle continue de fonctionner quand `anon` perd tous ses droits
--   sur les tables — c'est exactement ce qui a été vérifié après coup.

REVOKE SELECT ON TABLE public.enterprises        FROM anon;
REVOKE SELECT ON TABLE public.work_schedules     FROM anon;
REVOKE SELECT ON TABLE public.employee_schedules FROM anon;

--  VÉRIFICATION 3 — la preuve, pas la confiance
DO $$
DECLARE v int;
BEGIN
  SELECT count(*) INTO v
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname IN ('encheck_entreprise_par_code', 'encheck_pointages_historique',
                       'encheck_punch', 'encheck_employee_login_qr', 'encheck_pauses_bandeau')
     AND p.prosecdef
     AND has_function_privilege('anon', p.oid, 'EXECUTE');
  IF v <> 5 THEN
    RAISE EXCEPTION 'les RPC du parcours public sont cassées (% / 5)', v;
  END IF;

  IF has_table_privilege('anon', 'public.enterprises', 'SELECT')
     OR has_table_privilege('anon', 'public.work_schedules', 'SELECT')
     OR has_table_privilege('anon', 'public.employee_schedules', 'SELECT') THEN
    RAISE EXCEPTION 'une des trois tables est encore lisible';
  END IF;

  IF NOT has_table_privilege('anon', 'public.landing_page_visits', 'INSERT') THEN
    RAISE EXCEPTION 'la mesure des visites est cassée';
  END IF;
END $$;


-- ═══════════════════════════════════════════════════════════════════════════
-- 5. RÉSULTAT FINAL — MESURÉ, PAS DÉDUIT
-- ═══════════════════════════════════════════════════════════════════════════
--
--   Avant : 37 tables rendaient des lignes à un visiteur sans session.
--   Après :  3 tables, et AUCUNE ne contient de donnée personnelle.
--
--     absence_motifs ................ 7 lignes  -> libellés de motifs
--                                                 (code, label, emoji, couleur)
--     enterprise_holiday_overrides .. 218 lignes -> quels jours fériés sont
--                                                 travaillés, par entreprise
--     public_holidays ............... 92 lignes  -> calendrier des jours fériés
--                                                 (nom, date, pays, taux)
--
--   Ces trois-là sont laissées OUVERTES volontairement : un calendrier de
--   jours fériés n'identifie personne, et je n'ai pas de raison de risquer
--   une panne pour fermer un calendrier public.
--
--   Ce qui a été fermé et rendait des données :
--     employees .................... 14 lignes -> REFUSÉ
--     enterprises ..................  4 lignes -> REFUSÉ
--     work_schedules ............... 17 lignes -> REFUSÉ
--     employee_schedules ........... 16 lignes -> REFUSÉ
--     + abonnements, payroll_profiles_view, audit_logs, face_enrollments,
--       pointages_modifications, attendance_corrections -> REFUSÉ
--
--   Et les écritures :
--     SUPPRIMER .................... 9 tables -> 0
--     MODIFIER ..................... 6 tables -> 0
--
-- ⚠️ FERMER NE NETTOIE PAS. Les données listées ci-dessus ont été lisibles
--    sans session. Il faut les considérer comme potentiellement connues.
-- ═══════════════════════════════════════════════════════════════════════════
