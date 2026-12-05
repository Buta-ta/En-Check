-- ═══════════════════════════════════════════════════════════════════════════
-- 🔒 SIX TABLES DE PLANNING CESSENT D'ÊTRE LISIBLES SANS SESSION
--    et `landing_page_visits` garde son écriture anonyme, perd sa lecture
--
-- CE QUE J'AI MESURÉ EN PRODUCTION (lecture seule, le 05/12)
-- ────────────────────────────────────────────────────────────────────────────
--   begin; set local role anon;
--   select count(*) from public.work_schedules;      →  17
--   select count(*) from public.employee_schedules;  →  16
--
--   Droits relevés (`has_table_privilege('anon', …, 'SELECT')`) :
--
--     employees ....................... non   ← DÉJÀ FERMÉ
--     work_schedules .................. oui
--     employee_schedules .............. oui
--     schedule_change_requests ........ oui
--     enterprise_holiday_overrides .... oui
--     public_holidays ................. oui
--     landing_page_visits ............. oui
--
--   ⚠️ Le durcissement a été fait À MOITIÉ. C'est le MÊME motif que sur
--   TRUNCATE (lot 2) : 35 tables sur 129 correctement traitées, 61 laissées
--   au défaut. Ici : `employees` fermé, ses six voisines non.
--
-- POURQUOI LES FERMER NE CASSE RIEN — vérifié, jamais supposé
-- ────────────────────────────────────────────────────────────────────────────
--   1. L'APP FLUTTER NE LIT PLUS AUCUNE DE CES TABLES.
--      Bascule datée dans son dépôt : commits du 25 et 26/10/2026
--      (« fin des lectures anonymes », `git log -S employees_public`). Depuis,
--      `grep -rn "from('employees')\|from('employee_schedules')\|from('work_schedules')"`
--      ne renvoie RIEN dans ses 93 fichiers Dart. Elle passe par des RPC
--      `security definer` : `encheck_employe_profil` (79 appels anon mesurés)
--      et `encheck_pause_prevue` (81). Une fonction `security definer` lit les
--      tables AVEC LES DROITS DE SON PROPRIÉTAIRE : elle n'a jamais eu besoin
--      que `anon` y accède directement.
--
--   2. TOUS LES LECTEURS DU WEB SONT DERRIÈRE UN GARDE.
--      `AdminRoute` : Dashboard, Pauses, Employes, Employee360, JoursFeries.
--      `EmployeeRoute` : /employee/horaires, /employee/conges.
--      Ces pages s'exécutent avec un JWT : elles sont en rôle `authenticated`,
--      pas `anon`.
--
--   3. LE SEUL ÉCRAN PUBLIC, `/poste`, N'APPELLE AUCUNE TABLE.
--      `PostePointage.jsx` n'utilise que des RPC (`encheck_punch`,
--      `encheck_pointages_historique`, `encheck_employee_login_qr`).
--
--   4. AUCUNE POLITIQUE D'ACCÈS D'UNE AUTRE TABLE NE DÉPEND DE CES LECTURES.
--      Balayage des `qual` et `with_check` de `pg_policies` : 0 résultat.
--      Fermer ne peut donc pas faire basculer l'accès d'une table voisine.
--
-- CE QUI EXPLIQUE LES 12 431 LECTURES `anon` MESURÉES — et ce que je n'affirme pas
-- ────────────────────────────────────────────────────────────────────────────
--   Ces lectures existent réellement (354 jours de `pg_stat_statements`) et
--   elles ne viennent PAS de la tablette, qui n'interroge que `enterprises`.
--   Elles viennent du web, en rôle `anon`.
--
--   ⚠️ Je n'ai pas pu établir le chemin exact : aucun composant actuel ne fait
--   ces lectures hors d'un garde. Trois explications restent possibles — une
--   session expirée pendant qu'une page admin était ouverte, une version
--   antérieure du web encore en cache (service worker), ou un appel non
--   authentifié sur un déploiement de prévisualisation. Je ne tranche pas.
--
--   ⚠️ CONSÉQUENCE ASSUMÉE : si l'une de ces trois explications est la bonne,
--   la lecture échouera là où elle réussissait. Elle échouait déjà pour
--   `employees`, dont ces pages dépendent toutes pour afficher un nom : le
--   chemin fautif est donc déjà cassé. Le risque résiduel est faible, mais il
--   existe et il est écrit ici plutôt que découvert en production.
--
-- ⚠️ `landing_page_visits` — UNE EXCEPTION, TRAITÉE COMME TELLE
-- ────────────────────────────────────────────────────────────────────────────
--   Le site public INSÈRE une visite à chaque chargement, sans session
--   (`analyticsService.js:99`). Ce n'est pas une fuite : c'est la mesure
--   d'audience. On lui GARDE `INSERT` et on lui RETIRE `SELECT` : aucun
--   anonyme ne lisait (`0` lecture `anon` mesurée sur 354 jours).
--
--   ⚠️ Effet de bord réel : la déduplication par `session_id` côté client
--   (`isReturningVisitor`) ne pourra plus relire les visites précédentes.
--   Elle retombera sur « nouveau visiteur ». C'est un défaut de mesure
--   d'audience, pas un défaut de sécurité — et le dire vaut mieux que le
--   découvrir dans un rapport faux.
--
-- ⚠️ CE QUE CETTE MIGRATION NE FAIT PAS
-- ────────────────────────────────────────────────────────────────────────────
--   • Elle ne retire SELECT à `authenticated` sur aucune table : c'est le rôle
--     des écrans admin, qui en ont besoin.
--   • Elle ne touche pas `work_schedules` en ÉCRITURE pour `authenticated` :
--     les écrans de planning créent et modifient des horaires.
--   • Elle ne ferme pas les autres tables lisibles par `anon` hors de ces six
--     (il n'en reste aucune de la liste mesurée ; `landing_page_visits` est
--     traitée ici).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. LES SIX TABLES — plus de lecture anonyme
--     On retire le droit de table ET les politiques ouvertes au rôle `public`.
--     Les deux sont nécessaires : le droit sans politique ne suffit pas à
--     lire, et la politique sans droit ne suffit pas non plus — mais laisser
--     l'un des deux en place, c'est laisser une porte dont il ne manque qu'une
--     clé. On ferme les deux.
-- ───────────────────────────────────────────────────────────────────────────
REVOKE SELECT ON TABLE public.work_schedules FROM anon;
REVOKE SELECT ON TABLE public.employee_schedules FROM anon;
REVOKE SELECT ON TABLE public.schedule_change_requests FROM anon;
REVOKE SELECT ON TABLE public.enterprise_holiday_overrides FROM anon;
REVOKE SELECT ON TABLE public.public_holidays FROM anon;

--  ⚠️ On retire AUSSI les droits d'écriture anonymes sur ces cinq tables :
--  aucune n'a de chemin d'écriture public mesuré, et les laisser serait
--  rouvrir par la bande ce que la lecture ferme.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.work_schedules FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.employee_schedules FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.schedule_change_requests FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.enterprise_holiday_overrides FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.public_holidays FROM anon;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. `landing_page_visits` — écrire oui, lire non
-- ───────────────────────────────────────────────────────────────────────────
REVOKE SELECT, UPDATE, DELETE ON TABLE public.landing_page_visits FROM anon;
--     `INSERT` est CONSERVÉ : c'est la mesure d'audience du site public.
GRANT INSERT ON TABLE public.landing_page_visits TO anon;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. LES POLITIQUES OUVERTES AU RÔLE `public`
--     Le rôle `public` en PostgreSQL signifie « tout le monde », y compris
--     `anon` : une politique `to public using (true)` annule tout ce qu'on
--     vient de retirer côté droits si un futur GRANT rouvre la table.
--     On les supprime plutôt que de les réécrire : deux jeux de règles
--     empilés, c'est la dette qu'on vient de payer trois fois.
-- ───────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS Lecture_publique ON public.work_schedules;
DROP POLICY IF EXISTS Permettre_la_lecture ON public.employee_schedules;
DROP POLICY IF EXISTS employee_insert_schedule_change_requests ON public.schedule_change_requests;
DROP POLICY IF EXISTS public_holidays_all ON public.public_holidays;
DROP POLICY IF EXISTS enterprise_holiday_overrides_all ON public.enterprise_holiday_overrides;
DROP POLICY IF EXISTS Allow_anonymous_inserts ON public.landing_page_visits;
DROP POLICY IF EXISTS Allow_anonymous_updates ON public.landing_page_visits;

--     ⚠️ Ces deux-là portent `to public` mais NE SONT PAS ouvertes : leur
--     expression est `auth.role() = 'authenticated'`. Elles ne laissent donc
--     passer qu'un utilisateur connecté — la forme est correcte, le rôle
--     déclaré ne l'est pas. On les remplace par leur équivalent écrit
--     `to authenticated` : même effet, mais la vérification peut alors
--     exiger qu'AUCUNE politique `to public` ne subsiste, sans exception à
--     maintenir à la main.
DROP POLICY IF EXISTS Allow_authenticated_reads ON public.landing_page_visits;
DROP POLICY IF EXISTS Allow_authenticated_deletes ON public.landing_page_visits;

--     ⚠️ On retire aussi les variantes au nom plus large qui existent en
--     production (relevées par `pg_policies`) : `Permettre toutes les
--     opérations` sur `work_schedules` et `employee_schedules`.
DROP POLICY IF EXISTS Permettre_toutes_les_operations ON public.work_schedules;
DROP POLICY IF EXISTS Permettre_toutes_les_operations ON public.employee_schedules;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. LES POLITIQUES DE REMPLACEMENT — rôle connecté, cloisonné par entreprise
--     `admin_has_access_to_enterprise` est `security definer` : elle répond
--     pour les quatre gestes et lit `admins`/`admin_entreprises` même quand
--     l'appelant n'y a pas accès directement.
--
--     `work_schedules` et `employee_schedules` portent une colonne
--     `enterprise_id` en propre.
-- ───────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS work_schedules_admin_entreprise ON public.work_schedules;
CREATE POLICY work_schedules_admin_entreprise ON public.work_schedules
  AS PERMISSIVE FOR ALL TO authenticated
  USING (public.admin_has_access_to_enterprise(enterprise_id))
  WITH CHECK (public.admin_has_access_to_enterprise(enterprise_id));

--     `employee_schedules` n'a pas d'`enterprise_id` : il faut passer par
--     l'employé. La jointure est faite avec un `EXISTS`, pas une sous-requête
--     scalaire : plus lisible et plus sûre si un employé a plusieurs lignes.
DROP POLICY IF EXISTS employee_schedules_admin_entreprise ON public.employee_schedules;
CREATE POLICY employee_schedules_admin_entreprise ON public.employee_schedules
  AS PERMISSIVE FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees e
       WHERE e.id = employee_schedules.employee_id
         AND public.admin_has_access_to_enterprise(e.enterprise_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.employees e
       WHERE e.id = employee_schedules.employee_id
         AND public.admin_has_access_to_enterprise(e.enterprise_id)
    )
  );

--     Les trois autres sont cloisonnées par `enterprise_id` quand elles en ont
--     une ; `public_holidays` est un référentiel pays, lisible par tout
--     utilisateur connecté.
DROP POLICY IF EXISTS schedule_change_requests_admin_entreprise ON public.schedule_change_requests;
CREATE POLICY schedule_change_requests_admin_entreprise ON public.schedule_change_requests
  AS PERMISSIVE FOR ALL TO authenticated
  USING (public.admin_has_access_to_enterprise(enterprise_id))
  WITH CHECK (public.admin_has_access_to_enterprise(enterprise_id));

DROP POLICY IF EXISTS enterprise_holiday_overrides_admin_entreprise ON public.enterprise_holiday_overrides;
CREATE POLICY enterprise_holiday_overrides_admin_entreprise ON public.enterprise_holiday_overrides
  AS PERMISSIVE FOR ALL TO authenticated
  USING (public.admin_has_access_to_enterprise(enterprise_id))
  WITH CHECK (public.admin_has_access_to_enterprise(enterprise_id));

DROP POLICY IF EXISTS public_holidays_lecture_connectee ON public.public_holidays;
CREATE POLICY public_holidays_lecture_connectee ON public.public_holidays
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS public_holidays_admin ON public.public_holidays;
CREATE POLICY public_holidays_admin ON public.public_holidays
  AS PERMISSIVE FOR ALL TO authenticated
  USING (public.current_admin_id() IS NOT NULL)
  WITH CHECK (public.current_admin_id() IS NOT NULL);

-- ───────────────────────────────────────────────────────────────────────────
-- 5. `landing_page_visits` — les politiques du rôle connecté
--     L'écriture publique passe par le GRANT d'INSERT et une politique
--     d'insertion ouverte à `anon`. La lecture reste réservée au connecté.
-- ───────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS landing_page_visits_insert_public ON public.landing_page_visits;
CREATE POLICY landing_page_visits_insert_public ON public.landing_page_visits
  AS PERMISSIVE FOR INSERT TO anon
  WITH CHECK (true);

--     Remplacement des deux politiques reformulées ci-dessus : lecture pour
--     tout utilisateur connecté, suppression reservee a un administrateur.
DROP POLICY IF EXISTS landing_page_visits_lecture_connectee ON public.landing_page_visits;
CREATE POLICY landing_page_visits_lecture_connectee ON public.landing_page_visits
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS landing_page_visits_admin_suppression ON public.landing_page_visits;
CREATE POLICY landing_page_visits_admin_suppression ON public.landing_page_visits
  AS PERMISSIVE FOR DELETE TO authenticated
  USING (public.current_admin_id() IS NOT NULL);

-- ───────────────────────────────────────────────────────────────────────────
-- 6. VÉRIFICATION — la migration ÉCHOUE si le résultat n'est pas celui promis
--     Un correctif de sécurité appliqué à moitié est pire qu'aucun correctif.
--     Même forme que les lots 1 et 2.
--
--     ⚠️ Chaque contrôle est précédé de `to_regclass(...) is not null` :
--     `has_table_privilege` LÈVE une erreur sur une table absente au lieu de
--     renvoyer `false`. Or 91 des 129 tables ne sont pas créées par le dépôt —
--     défaut déjà trouvé et corrigé dans le lot 2.
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_reste text;
  v_ouvertes int;
BEGIN
  --  a. Plus aucune lecture anonyme sur les six tables.
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO v_reste
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN aclexplode(c.relacl) a
    JOIN pg_roles r ON r.oid = a.grantee
   WHERE n.nspname = 'public'
     AND c.relkind = 'r'
     AND c.relname IN ('work_schedules', 'employee_schedules',
                       'schedule_change_requests', 'enterprise_holiday_overrides',
                       'public_holidays', 'landing_page_visits')
     AND r.rolname = 'anon'
     AND a.privilege_type = 'SELECT';

  IF v_reste IS NOT NULL THEN
    RAISE EXCEPTION 'anon lit encore : %', v_reste;
  END IF;

  --  b. Plus aucune politique permissive ouverte au rôle `public`.
  SELECT count(*) INTO v_ouvertes
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename IN ('work_schedules', 'employee_schedules',
                       'schedule_change_requests', 'enterprise_holiday_overrides',
                       'public_holidays', 'landing_page_visits')
     AND 'public' = any (roles)
     AND permissive = 'PERMISSIVE';

  IF v_ouvertes > 0 THEN
    RAISE EXCEPTION '% politique(s) permissive(s) ouverte(s) au rôle public subsistent', v_ouvertes;
  END IF;

  --  c. ⚠️ LE CONTRAIRE AUSSI : l'application doit continuer de fonctionner.
  --     Sans ces gardes, une migration trop zélée produirait une panne
  --     silencieuse découverte en production.
  IF to_regclass('public.work_schedules') IS NOT NULL THEN
    IF NOT has_table_privilege('authenticated', 'public.work_schedules', 'SELECT')
       OR NOT has_table_privilege('authenticated', 'public.work_schedules', 'INSERT')
       OR NOT has_table_privilege('authenticated', 'public.work_schedules', 'UPDATE') THEN
      RAISE EXCEPTION 'trop retiré : les écrans de planning ne peuvent plus gérer les horaires';
    END IF;
  END IF;

  IF to_regclass('public.employee_schedules') IS NOT NULL THEN
    IF NOT has_table_privilege('authenticated', 'public.employee_schedules', 'SELECT') THEN
      RAISE EXCEPTION 'trop retiré : la lecture des affectations de planning est cassée';
    END IF;
  END IF;

  --  d. L'écriture anonyme de la mesure d'audience doit survivre.
  IF to_regclass('public.landing_page_visits') IS NOT NULL THEN
    IF NOT has_table_privilege('anon', 'public.landing_page_visits', 'INSERT') THEN
      RAISE EXCEPTION 'trop retiré : le site public ne peut plus enregistrer une visite';
    END IF;
    IF NOT has_table_privilege('authenticated', 'public.landing_page_visits', 'SELECT') THEN
      RAISE EXCEPTION 'trop retiré : les statistiques de visite ne sont plus lisibles';
    END IF;
  END IF;

  --  e. `public_holidays` reste lisible par un utilisateur connecté : les
  --     calculs de majoration de jour férié en dépendent (`triggerCalculator`).
  IF to_regclass('public.public_holidays') IS NOT NULL THEN
    IF NOT has_table_privilege('authenticated', 'public.public_holidays', 'SELECT') THEN
      RAISE EXCEPTION 'trop retiré : le référentiel des jours fériés n''est plus lisible';
    END IF;
  END IF;

  RAISE NOTICE 'lecture anonyme fermée sur les tables de planning ; écriture d''audience et droits applicatifs vérifiés';
END;
$$;

COMMIT;
