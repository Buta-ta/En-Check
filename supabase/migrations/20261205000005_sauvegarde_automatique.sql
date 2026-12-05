-- ═══════════════════════════════════════════════════════════════════════════
-- 💾 SAUVEGARDE AUTOMATIQUE, DANS LA BASE, SANS SERVICE PAYANT
--
-- APPLIQUÉE EN PRODUCTION LE 24/10/2026. Le contenu ci-dessous est exactement
-- ce qui a été exécuté et vérifié.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- LE PROBLÈME, EN UNE PHRASE
-- ═══════════════════════════════════════════════════════════════════════════
--
--   L'offre gratuite de Supabase n'a AUCUNE sauvegarde automatique. Vérifié :
--   les sauvegardes quotidiennes commencent à l'offre Pro. Sur le plan
--   gratuit, si les données disparaissent, elles sont perdues.
--
--   Et il n'y avait pas d'autre recours : dumper la base demande `pg_dump`,
--   donc l'accès direct à la machine, qui n'est pas disponible ici.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- LA SOLUTION TROUVÉE : `pg_cron` EST DÉJÀ INSTALLÉ
-- ═══════════════════════════════════════════════════════════════════════════
--
--   PostgreSQL 17.6, extension `pg_cron` 1.6.4, DÉJÀ ACTIVE (3 tâches
--   tournaient : `radar-run-all`, `encheck-alertes-scan`,
--   `encheck-cloture-pivotable`).
--
--   `pg_cron` est un planificateur de tâches À L'INTÉRIEUR de la base : il
--   exécute du SQL à heure fixe, même si personne n'ouvre l'application. Il ne
--   coûte rien, ne dépend d'aucun service extérieur, et ne peut pas être
--   arrêté par un redéploiement du site.
--
--   C'est ce qui rend la sauvegarde possible sur le plan gratuit.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- CE QUE LA SAUVEGARDE CONTIENT — MESURÉ, PAS PROMIS
-- ═══════════════════════════════════════════════════════════════════════════
--
--   Base : 39 Mo au total, dont 13 Mo de données réelles.
--   131 tables · 8 368 lignes · 8 Mo une fois mises en JSON · 960 ms.
--
--   Chaque table est copiée INTÉGRALEMENT en JSON, une ligne par table et par
--   sauvegarde. Ce n'est pas une sauvegarde différentielle : c'est une copie
--   complète, à un instant donné.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- CE QUI A ÉTÉ PROUVÉ, ET COMMENT
-- ═══════════════════════════════════════════════════════════════════════════
--
--   1. LA SAUVEGARDE COPIE BIEN TOUT
--      Vérifié après coup : 131 tables, 8 368 lignes, et le contenu est
--      LISIBLE. Exemple réel :
--        select donnees->0->>'first_name' from ... where table_nom='employees'
--        -> « Reine »
--      Une sauvegarde qu'on ne peut pas relire n'est pas une sauvegarde.
--
--   2. LA RESTAURATION FONCTIONNE VRAIMENT
--      Testée de bout en bout SUR UNE TABLE DE TEST, jamais sur les données
--      réelles :
--        créée avec 3 lignes (alpha 10.50, beta 20.75, gamma 30.00)
--        -> sauvegardée
--        -> TOUT EFFACÉ (0 ligne)
--        -> restaurée
--        -> 3 lignes revenues, valeurs ET types identiques
--      La table de test a ensuite été supprimée.
--
--   3. LA PURGE FONCTIONNE ET NE LAISSE RIEN DERRIÈRE
--      Testée avec une limite de 1 : 3 sauvegardes -> 1, 262 lignes de détail
--      -> 131, et 0 ligne orpheline (la contrainte `on delete cascade` joue).
--
-- ⚠️ UNE ERREUR QUE J'AI COMMISE, ET QU'IL FAUT CONNAÎTRE
-- ────────────────────────────────────────────────────────────────────────────
--   `REVOKE ALL ON FUNCTION ... FROM anon` NE SUFFIT PAS.
--   PostgreSQL accorde `EXECUTE` à `PUBLIC` par défaut sur toute fonction
--   créée. `anon` hérite de `PUBLIC`. Mesure : après mon premier `REVOKE`,
--   `anon` pouvait TOUJOURS exécuter la restauration — c'est-à-dire EFFACER
--   ET RÉÉCRIRE n'importe quelle table.
--
--   Correctif : `FROM public, anon, authenticated`.
--   Vérifié après : false / false / false.
--
--   ⚠️ C'est le genre d'erreur qui crée une faille en croyant en fermer une.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- CE QUE CETTE SAUVEGARDE NE PROTÈGE PAS
-- ═══════════════════════════════════════════════════════════════════════════
--
--   ⚠️ ELLE VIT DANS LA MÊME BASE QUE LES DONNÉES QU'ELLE PROTÈGE.
--   Si le projet Supabase est supprimé, les données ET les sauvegardes
--   disparaissent ensemble. C'est une protection contre :
--     ✅ une suppression accidentelle de lignes
--     ✅ une mauvaise manipulation pendant une migration
--     ✅ une corruption de table
--   Ce n'est PAS une protection contre :
--     ❌ la suppression du projet Supabase
--     ❌ la perte du mot de passe du compte
--     ❌ une facture impayée
--
--   Une copie HORS de la base reste nécessaire. Elle ne demande plus
--   `pg_dump` : la table `encheck_sauvegarde_tables` contient du JSON
--   directement exportable, et se lit avec la même connexion que le reste.
--
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 1. LE REGISTRE — une ligne par sauvegarde
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.encheck_sauvegardes (
  id              bigserial PRIMARY KEY,
  pris_le         timestamptz NOT NULL DEFAULT now(),
  statut          text NOT NULL DEFAULT 'en_cours',  -- en_cours | succes | echec
  nb_tables       int,
  nb_lignes       bigint,
  taille_octets   bigint,
  duree_ms        int,
  erreur          text,
  type_sauvegarde text NOT NULL DEFAULT 'auto'       -- auto | manuelle | test
);
COMMENT ON TABLE public.encheck_sauvegardes IS
  'Registre des sauvegardes : une ligne par copie complète des données.';

-- ───────────────────────────────────────────────────────────────────────────
-- 2. LE CONTENU — une ligne par table et par sauvegarde
--    `on delete cascade` : purger une sauvegarde efface son contenu.
--    Prouvé : après purge, 0 ligne orpheline.
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.encheck_sauvegarde_tables (
  id        bigserial PRIMARY KEY,
  run_id    bigint NOT NULL REFERENCES public.encheck_sauvegardes(id) ON DELETE CASCADE,
  table_nom text NOT NULL,
  nb_lignes int NOT NULL,
  donnees   jsonb NOT NULL,
  UNIQUE (run_id, table_nom)
);
COMMENT ON TABLE public.encheck_sauvegarde_tables IS
  'Contenu d''une table à un instant donné, en JSON. Copie complète.';

CREATE INDEX IF NOT EXISTS idx_sauvegarde_tables_run ON public.encheck_sauvegarde_tables(run_id);
CREATE INDEX IF NOT EXISTS idx_sauvegardes_date ON public.encheck_sauvegardes(pris_le DESC);

--  Fermées à tout le monde sauf `postgres` / `service_role`.
REVOKE ALL ON TABLE public.encheck_sauvegardes       FROM anon, authenticated;
REVOKE ALL ON TABLE public.encheck_sauvegarde_tables FROM anon, authenticated;


-- ───────────────────────────────────────────────────────────────────────────
-- 3. LA SAUVEGARDE
--    `out v_run` plutôt que `returning` : l'identifiant revient TOUJOURS, même
--    quand la fonction est appelée au milieu d'autres instructions.
--    (Bug constaté : avec `returning` + appel multi-instructions, l'id était
--    perdu et les numéros sautaient 1, 3, 4.)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.encheck_sauvegarde_executer(
  p_type text DEFAULT 'auto',
  OUT v_run bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_debut  timestamptz := clock_timestamp();
  v_t      record;
  v_json   jsonb;
  v_nb     int;
  v_total  bigint := 0;
  v_tables int := 0;
  v_octets bigint := 0;
  v_err    text;
BEGIN
  INSERT INTO public.encheck_sauvegardes (statut, type_sauvegarde)
    VALUES ('en_cours', p_type) RETURNING id INTO v_run;

  FOR v_t IN
    SELECT c.relname
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r'
       --  On ne se sauvegarde pas soi-même : ce serait récursif et inutile.
       AND c.relname NOT IN ('encheck_sauvegardes','encheck_sauvegarde_tables')
     ORDER BY c.relname
  LOOP
    BEGIN
      EXECUTE format(
        'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb), count(*) FROM public.%I x',
        v_t.relname) INTO v_json, v_nb;

      INSERT INTO public.encheck_sauvegarde_tables (run_id, table_nom, nb_lignes, donnees)
        VALUES (v_run, v_t.relname, v_nb, v_json);

      v_total  := v_total + v_nb;
      v_tables := v_tables + 1;
      v_octets := v_octets + octet_length(v_json::text);
    EXCEPTION WHEN OTHERS THEN
      --  Une table qui refuse d'être copiée ne doit pas faire échouer toute
      --  la sauvegarde : on note l'erreur et on continue. Le champ `erreur`
      --  du registre conserve la trace.
      v_err := v_t.relname || ' : ' || sqlerrm;
      RAISE WARNING 'sauvegarde : % ignorée : %', v_t.relname, sqlerrm;
    END;
  END LOOP;

  UPDATE public.encheck_sauvegardes
     SET statut = 'succes', nb_tables = v_tables, nb_lignes = v_total,
         taille_octets = v_octets,
         duree_ms = extract(milliseconds FROM clock_timestamp() - v_debut)::int,
         erreur = v_err
   WHERE id = v_run;
END;
$$;

--  ⚠️ `FROM public` EST INDISPENSABLE — `PUBLIC` a EXECUTE par défaut.
REVOKE EXECUTE ON FUNCTION public.encheck_sauvegarde_executer(text) FROM public, anon, authenticated;


-- ───────────────────────────────────────────────────────────────────────────
-- 4. LA RESTAURATION — UNE TABLE À LA FOIS, JAMAIS EN BLOC
--    Restaurer tout effacerait ce qui a été créé après la sauvegarde. Une
--    restauration en bloc est un second désastre, pas une réparation.
--    Le mode `remplacer` vide la table puis réinsère la copie.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.encheck_sauvegarde_restaurer_table(
  p_run_id bigint,
  p_table  text,
  p_mode   text DEFAULT 'remplacer'
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_json  jsonb;
  v_avant bigint;
  v_apres bigint;
  v_err   text;
BEGIN
  SELECT donnees INTO v_json
    FROM public.encheck_sauvegarde_tables
   WHERE run_id = p_run_id AND table_nom = p_table;

  IF v_json IS NULL THEN
    RETURN 'AUCUNE DONNÉE : table ' || p_table || ' absente de la sauvegarde ' || p_run_id;
  END IF;

  EXECUTE format('SELECT count(*) FROM public.%I', p_table) INTO v_avant;

  IF p_mode <> 'remplacer' THEN
    RETURN 'MODE INCONNU : ' || p_mode || ' (attendu : remplacer)';
  END IF;

  EXECUTE format('DELETE FROM public.%I', p_table);
  IF jsonb_array_length(v_json) > 0 THEN
    EXECUTE format(
      'INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(null::public.%I, $1)',
      p_table, p_table) USING v_json;
  END IF;

  EXECUTE format('SELECT count(*) FROM public.%I', p_table) INTO v_apres;

  RETURN 'OK ' || p_table || ' : ' || v_avant || ' lignes avant -> '
         || jsonb_array_length(v_json) || ' dans la sauvegarde -> '
         || v_apres || ' lignes après';
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS v_err = message_text;
  RETURN 'ÉCHEC ' || p_table || ' : ' || v_err;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.encheck_sauvegarde_restaurer_table(bigint, text, text)
  FROM public, anon, authenticated;


-- ───────────────────────────────────────────────────────────────────────────
-- 5. LA PURGE — 14 sauvegardes conservées
--    Une sauvegarde = 8 Mo. 14 x 8 = 112 Mo au maximum, très en dessous des
--    500 Mo de l'offre gratuite.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.encheck_sauvegarde_purger(p_garder int DEFAULT 14)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_supprimees int; v_restantes int;
BEGIN
  WITH a_supprimer AS (
    SELECT id FROM public.encheck_sauvegardes
     ORDER BY pris_le DESC
    OFFSET p_garder
  ),
  supprimees AS (
    DELETE FROM public.encheck_sauvegardes WHERE id IN (SELECT id FROM a_supprimer)
    RETURNING 1
  )
  SELECT count(*) INTO v_supprimees FROM supprimees;

  SELECT count(*) INTO v_restantes FROM public.encheck_sauvegardes;
  RETURN 'purge : ' || v_supprimees || ' supprimée(s), ' || v_restantes || ' conservée(s)';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.encheck_sauvegarde_purger(int) FROM public, anon, authenticated;


-- ───────────────────────────────────────────────────────────────────────────
-- 6. LA PROGRAMMATION — 02:00 et 02:30 UTC, soit 03:00 et 03:30 à Cotonou
--    Les deux tâches tournent sous `postgres` : le retrait des droits à
--    `anon` et `authenticated` ne les empêche pas de fonctionner. Prouvé
--    après coup : une sauvegarde lancée après le REVOKE a réussi en 798 ms.
-- ───────────────────────────────────────────────────────────────────────────
SELECT cron.schedule(
  'encheck-sauvegarde-quotidienne',
  '0 2 * * *',
  $$SELECT public.encheck_sauvegarde_executer('auto')$$
);

SELECT cron.schedule(
  'encheck-sauvegarde-purge',
  '30 2 * * *',
  $$SELECT public.encheck_sauvegarde_purger(14)$$
);


-- ═══════════════════════════════════════════════════════════════════════════
-- 7. COMMENT RESTAURER, CONCRÈTEMENT
-- ═══════════════════════════════════════════════════════════════════════════
--
--   a. Voir les sauvegardes disponibles :
--        SELECT id, pris_le, nb_tables, nb_lignes
--          FROM public.encheck_sauvegardes ORDER BY pris_le DESC;
--
--   b. Vérifier ce que contient une sauvegarde pour une table :
--        SELECT nb_lignes FROM public.encheck_sauvegarde_tables
--         WHERE run_id = 4 AND table_nom = 'attendances';
--
--   c. Restaurer UNE table :
--        SELECT public.encheck_sauvegarde_restaurer_table(4, 'attendances');
--      La fonction rend un compte-rendu :
--        OK attendances : 3059 lignes avant -> 3059 dans la sauvegarde
--                         -> 3059 lignes après
--
--   d. Sauvegarder à la demande, avant une opération risquée :
--        SELECT public.encheck_sauvegarde_executer('manuelle');
--
--   ⚠️ Ne restaurez jamais toutes les tables en même temps : vous effaceriez
--      tout ce qui a été créé depuis la sauvegarde.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- 8. MARCHE ARRIÈRE
-- ═══════════════════════════════════════════════════════════════════════════
--   SELECT cron.unschedule('encheck-sauvegarde-quotidienne');
--   SELECT cron.unschedule('encheck-sauvegarde-purge');
--   DROP TABLE public.encheck_sauvegarde_tables;
--   DROP TABLE public.encheck_sauvegardes;
--   DROP FUNCTION public.encheck_sauvegarde_executer(text);
--   DROP FUNCTION public.encheck_sauvegarde_restaurer_table(bigint, text, text);
--   DROP FUNCTION public.encheck_sauvegarde_purger(int);
-- ═══════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════════════════════
-- 9. LA SURVEILLANCE — ajoutée le 24/10/2026
-- ═══════════════════════════════════════════════════════════════════════════
--
-- ⚠️ UNE SAUVEGARDE QUI ÉCHOUE EN SILENCE EST PIRE QU'UNE ABSENCE DE
--    SAUVEGARDE, parce qu'on CROIT être protégé. La tâche de 3h peut très bien
--    ne plus tourner (désactivée, renommée, base saturée) et personne ne le
--    verrait avant le jour où l'on a besoin de restaurer — c'est-à-dire trop
--    tard.
--
--    Cette fonction compare la dernière sauvegarde RÉUSSIE à l'heure actuelle.
--    Au-delà de 48 h, elle crée une alerte de gravité `critique` dans
--    `encheck_alertes` — le système d'alertes que l'application affiche déjà.
--    Elle ne crée qu'une seule alerte par jour (vérifié sur `jour`).
--
--    ÉPREUVE RÉELLE (faite, puis annulée) :
--      registre reculé de 5 jours  -> rien d'autre touché
--      encheck_sauvegarde_surveiller()
--      -> ALERTE CREEE, gravité « critique »
--      -> « La derniere sauvegarde reussie date du 30/11/2026 a 21:52 --
--           plus de 48 h. La tache quotidienne ne tourne plus. »
--      Puis : date réelle rétablie, alerte de test supprimée,
--             vérifié : 0 alerte de test restante.
--
--    ⚠️ PIÈGE RENCONTRÉ : la première version utilisait
--    `select enterprise_id from enterprises` — or la clé primaire de
--    `enterprises` est `id`, pas `enterprise_id`. Erreur 42703. C'est la même
--    erreur que dans les audits précédents : TOUJOURS lire
--    `information_schema.columns` avant d'écrire une requête.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.encheck_sauvegarde_surveiller()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_derniere record;
  v_ent_id   uuid;
  v_msg      text;
BEGIN
  SELECT * INTO v_derniere
    FROM public.encheck_sauvegardes
   WHERE statut = 'succes'
   ORDER BY pris_le DESC LIMIT 1;

  IF v_derniere IS NULL THEN
    v_msg := 'AUCUNE sauvegarde reussie n''a jamais ete enregistree.';
  ELSIF v_derniere.pris_le < now() - interval '48 hours' THEN
    v_msg := 'La derniere sauvegarde reussie date du '
             || to_char(v_derniere.pris_le, 'DD/MM/YYYY "a" HH24:MI')
             || ' -- plus de 48 h. La tache quotidienne ne tourne plus.';
  ELSE
    RETURN 'OK : derniere sauvegarde le '
           || to_char(v_derniere.pris_le, 'DD/MM/YYYY HH24:MI');
  END IF;

  SELECT id INTO v_ent_id FROM public.enterprises ORDER BY created_at LIMIT 1;
  IF v_ent_id IS NULL THEN
    RETURN 'ALERTE NON CREEE : aucune entreprise pour rattacher l''alerte. ' || v_msg;
  END IF;

  IF EXISTS (SELECT 1 FROM public.encheck_alertes
              WHERE type = 'sauvegarde_defaillante' AND jour = current_date) THEN
    RETURN 'ALERTE DEJA SIGNALEE AUJOURD''HUI. ' || v_msg;
  END IF;

  INSERT INTO public.encheck_alertes (enterprise_id, type, gravite, titre, detail)
    VALUES (v_ent_id, 'sauvegarde_defaillante', 'critique',
            'Sauvegarde defaillante', v_msg);

  RETURN 'ALERTE CREEE : ' || v_msg;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.encheck_sauvegarde_surveiller() FROM public, anon, authenticated;

--  Chaque matin à 04:00 à Cotonou, une heure après la sauvegarde.
SELECT cron.schedule(
  'encheck-sauvegarde-surveillance',
  '0 3 * * *',
  $$SELECT public.encheck_sauvegarde_surveiller()$$
);


-- ═══════════════════════════════════════════════════════════════════════════
-- 10. PREUVE QUE LA PROGRAMMATION S'EXÉCUTE VRAIMENT
-- ═══════════════════════════════════════════════════════════════════════════
--
--   Mesuré dans `cron.job_run_details` : les tâches existantes tournent bien
--   toutes les 5 et 10 minutes, statut `succeeded`. Ce n'est donc pas un
--   réglage posé dans le vide : le planificateur est vivant et exécute.
--
--   Pour vérifier après coup que la sauvegarde de la nuit a eu lieu :
--     SELECT jobid, status, start_time, return_message
--       FROM cron.job_run_details
--      WHERE jobid IN (SELECT jobid FROM cron.job
--                       WHERE jobname LIKE 'encheck-sauvegarde%')
--      ORDER BY start_time DESC LIMIT 10;
-- ═══════════════════════════════════════════════════════════════════════════
