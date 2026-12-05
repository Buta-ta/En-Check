-- ═══════════════════════════════════════════════════════════════════════════
-- 🧹 RETIRER LES TROIS DROITS DÉSTRUCTURANTS — TRUNCATE, REFERENCES, TRIGGER
--    accordés à `anon` et à `authenticated` sur les tables de `public`
--
-- LE LEXIQUE, PARCE QUE CES MOTS DÉCIDENT DE LA GRAVITÉ
-- ────────────────────────────────────────────────────────────────────────────
--   TRUNCATE    vide une table ENTIÈRE, en une commande, **sans lire une seule
--               ligne**. Il ne passe pas par la RLS : c'est un droit de TABLE,
--               pas de ligne. Une politique d'accès ne l'arrête jamais.
--   REFERENCES  autorise à créer une clé étrangère qui POINTE vers la table.
--               Sans intérêt pour une application ; sert surtout à sonder
--               l'existence de lignes.
--   TRIGGER     autorise à poser un déclencheur sur la table. Un déclencheur
--               s'exécute avec les droits de son créateur : c'est un chemin
--               d'escalade.
--
-- CE QUE J'AI MESURÉ EN PRODUCTION (lecture seule, le 05/12)
-- ────────────────────────────────────────────────────────────────────────────
--   Tables de `public` : 129. Répartition mesurée des droits TRUNCATE :
--
--     anon = oui, authenticated = oui ......... 61 tables
--     anon = non, authenticated = oui ......... 33 tables
--     anon = non, authenticated = non ......... 35 tables
--
--   Les 61 premières incluent :
--     payroll_slips, employee_payslips, payroll_items, payroll_runs,
--     payroll_imports, heures_supplementaires, audit_logs, absences,
--     demande_conges, soldes_conges, tasks, teams, notifications_envoyees,
--     encheck_regles_temps_travail, encheck_pauses, work_schedules,
--     employee_schedules, ...
--
--   Origine : `aclexplode(relacl)` montre le motif EXACT du défaut de
--   Supabase — {anon=arwdDxt, authenticated=arwdDxt, postgres, service_role}.
--   C'est la liste par défaut accordée à la création de table. Les 35 tables
--   sans ce défaut sont celles créées par des migrations récentes qui
--   révoquent explicitement.
--
-- CE QUE CE N'EST PAS — ET JE NE VEUX PAS SURVENDRE
-- ────────────────────────────────────────────────────────────────────────────
--   ⚠️ Ce n'est PAS une faille exploitable par un visiteur aujourd'hui, dans
--   l'état où je l'ai mesuré :
--
--     • PostgREST n'expose pas TRUNCATE : aucune de ses routes ne l'émet. Le
--       dépôt n'en contient aucun usage (`grep -rni truncate src/` → 0 hors
--       tests), l'app Flutter non plus (elle ne passe que par des RPC).
--     • `anon` reste de toute façon bloqué par la RLS sur ces tables dès
--       qu'une politique est fausse — mais TRUNCATE ne consulte pas la RLS,
--       donc c'est le droit de table qui est la seule barrière.
--     • `audit_logs` mesuré sous `anon` : 0 ligne visible. Les tables ne
--       sont pas nues.
--
--   ⚠️ C'est donc un droit LATENT : il ne sert à aucune fonctionnalité, et sa
--   seule raison d'exister est un défaut de configuration. Le garder, c'est
--   dépendre d'un détail d'implémentation de PostgREST pour être en sécurité.
--   Le retirer ne coûte rien de mesurable : aucune fonctionnalité ne l'utilise.
--
-- CE QUE CE FICHIER NE TOUCHE PAS, ET POURQUOI
-- ────────────────────────────────────────────────────────────────────────────
--   ⚠️ Il ne touche NI SELECT, NI INSERT, NI UPDATE, NI DELETE. C'est le point
--   le plus important : ces quatre droits SONT utilisés. Le web lit
--   `employee_schedules` en jointure (`Dashboard.jsx:369`, `HeuresSupplementaires.jsx:283`,
--   `Pauses.jsx:138`…) et `pg_stat_statements` a compté 12 431 lectures `anon`
--   et 73 906 `authenticated` sur `work_schedules` sur 354 jours. Les retirer
--   serait une panne, pas un durcissement.
--
--   ⚠️ Il ne touche pas `postgres` ni `service_role`. `postgres` est le rôle de
--   maintenance (sauvegardes, `pg_dump`, migrations) : lui retirer TRUNCATE
--   pourrait casser une restauration. `service_role` est la clé serveur, jamais
--   livrée au navigateur.
--
--   ⚠️ Il ne ferme pas les 6 tables encore lisibles par `anon`. C'est un autre
--   sujet, avec un autre risque (rupture de l'écran de pointage web), et il
--   demande sa propre mesure.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. LE RETRAIT — boucle sur toutes les tables de `public`
--     On boucle plutôt que de lister 129 noms : une table créée plus tard
--     doit être couverte sans qu'on y pense. C'est le défaut d'origine
--     (un droit par défaut) qu'on corrige à la racine.
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  t record;
  v_touchees int := 0;
BEGIN
  FOR t IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'r'
  LOOP
    EXECUTE format(
      'REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM anon, authenticated',
      t.relname
    );
    v_touchees := v_touchees + 1;
  END LOOP;

  RAISE NOTICE 'droits TRUNCATE/REFERENCES/TRIGGER retirés à anon et authenticated sur % tables', v_touchees;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. LES SÉQUENCES — même famille de droit, même origine
--     `anon` détenant `USAGE` sur une séquence peut appeler `nextval()` :
--     il fait alors consommer des identifiants, ce qui décale les compteurs
--     et peut créer des trous dans une numérotation de paie. Aucun écran
--     public n'en a besoin. On retire le droit d'ÉCRITURE sur les séquences,
--     en laissant `SELECT` (utile pour `currval()` dans une session qui vient
--     d'insérer — comportement standard des clients).
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  s record;
  v_touchees int := 0;
BEGIN
  FOR s IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'S'
  LOOP
    EXECUTE format('REVOKE USAGE, UPDATE ON SEQUENCE public.%I FROM anon', s.relname);
    v_touchees := v_touchees + 1;
  END LOOP;

  RAISE NOTICE 'séquences : USAGE/UPDATE retiré à anon sur % séquences', v_touchees;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. VÉRIFICATION — la migration ÉCHOUE si un droit subsiste
--     Un correctif de sécurité appliqué à moitié est pire qu'aucun correctif :
--     il donne la conviction sans la protection. Même forme que
--     `20261129000001_revocation_pauses_anon.sql` et
--     `20261205000001_overtime_settings_acces_ferme.sql`.
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_reste text;
  v_nb int;
BEGIN
  --  a. Plus aucun TRUNCATE pour anon ni authenticated, sur aucune table.
  SELECT string_agg(DISTINCT c.relname, ', ' ORDER BY c.relname), count(DISTINCT c.relname)
    INTO v_reste, v_nb
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN aclexplode(c.relacl) a
    JOIN pg_roles r ON r.oid = a.grantee
   WHERE n.nspname = 'public'
     AND c.relkind = 'r'
     AND r.rolname IN ('anon', 'authenticated')
     AND a.privilege_type = 'TRUNCATE';

  IF v_reste IS NOT NULL THEN
    RAISE EXCEPTION 'TRUNCATE encore accordé à anon/authenticated sur % table(s) : %', v_nb, v_reste;
  END IF;

  --  b. Plus aucun TRIGGER ni REFERENCES non plus.
  SELECT string_agg(DISTINCT c.relname || '/' || a.privilege_type, ', ')
    INTO v_reste
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN aclexplode(c.relacl) a
    JOIN pg_roles r ON r.oid = a.grantee
   WHERE n.nspname = 'public'
     AND c.relkind = 'r'
     AND r.rolname IN ('anon', 'authenticated')
     AND a.privilege_type IN ('TRIGGER', 'REFERENCES');

  IF v_reste IS NOT NULL THEN
    RAISE EXCEPTION 'TRIGGER/REFERENCES encore accordés à anon/authenticated : %', v_reste;
  END IF;

  --  c. ⚠️ LE CONTRAIRE AUSSI DOIT ÊTRE VÉRIFIÉ : les quatre droits UTILISÉS
  --     par l'application doivent rester accordés. Sans cette garde, une
  --     migration trop zélée produirait une panne silencieuse — l'écran de
  --     pointage ou de planning cesserait de fonctionner, et on l'apprendrait
  --     par un incident en production.
  --
  --  ⚠️ Chaque contrôle est précédé de `to_regclass(...) is not null`.
  --     `has_table_privilege` ne renvoie pas `false` quand la table est
  --     ABSENTE : il lève une erreur, ce qui fait échouer toute la migration.
  --     Or ces tables ne sont pas créées par le dépôt (voir le commentaire de
  --     tête de `20261205000001`) : dans un environnement neuf, 91 des 129
  --     tables n'existent pas. Vérifier une table absente doit être un
  --     NON-SUJET, pas une panne.
  IF to_regclass('public.work_schedules') IS NOT NULL THEN
    IF NOT has_table_privilege('authenticated', 'public.work_schedules', 'SELECT')
       OR NOT has_table_privilege('anon', 'public.work_schedules', 'SELECT') THEN
      RAISE EXCEPTION 'la migration a trop retiré : la lecture des plannings est cassée (l''écran de pointage en dépend)';
    END IF;
  END IF;

  IF to_regclass('public.employee_schedules') IS NOT NULL THEN
    IF NOT has_table_privilege('authenticated', 'public.employee_schedules', 'SELECT') THEN
      RAISE EXCEPTION 'la migration a trop retiré : la lecture des affectations de planning est cassée';
    END IF;
  END IF;

  IF to_regclass('public.overtime_settings') IS NOT NULL THEN
    IF NOT has_table_privilege('authenticated', 'public.overtime_settings', 'UPDATE') THEN
      RAISE EXCEPTION 'la migration a trop retiré : l''écran heures supplémentaires ne peut plus enregistrer';
    END IF;
  END IF;

  --  d. `postgres` et `service_role` doivent GARDER TRUNCATE : ce sont les
  --     rôles de maintenance et de service serveur (sauvegardes, restauration,
  --     purge planifiée). Les priver serait une autre panne.
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    IF NOT has_table_privilege('service_role', 'public.audit_logs', 'TRUNCATE') THEN
      RAISE EXCEPTION 'service_role a perdu TRUNCATE : la maintenance serveur serait cassée';
    END IF;
  END IF;

  RAISE NOTICE 'droits destructurants retirés ; droits applicatifs et rôles de maintenance vérifiés';
END;
$$;

COMMIT;
