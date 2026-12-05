-- ═══════════════════════════════════════════════════════════════════════════
-- 📤 EXPORT COMPLET — la copie qui quitte la base
--
-- APPLIQUÉE EN PRODUCTION LE 24/10/2026.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- POURQUOI CETTE FONCTION EXISTE
-- ═══════════════════════════════════════════════════════════════════════════
--
--   La sauvegarde automatique (migration 20261205000005) vit DANS la base
--   qu'elle protège. Si le projet Supabase disparaît, les données ET les
--   sauvegardes disparaissent ensemble.
--
--   `pg_dump` demanderait un accès direct à la machine : indisponible.
--   `pg_cron` ne peut rien envoyer vers l'extérieur sans une clé d'accès
--   stockée dans le projet — une clé qui, si elle est lue, donne un accès
--   permanent au stockage.
--
--   Cette fonction est donc le SEUL chemin propre : elle rend les données à
--   un administrateur CONNECTÉ, qui les télécharge depuis son navigateur.
--   Aucun service intermédiaire, aucune clé à conserver.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- CE QU'ELLE REND
-- ═══════════════════════════════════════════════════════════════════════════
--
--   Une ligne par table : (table_nom, nb_lignes, donnees)
--   `donnees` est un tableau JSON des lignes, avec les noms de colonnes et
--   les types préservés. Mesuré : 131 tables, 8 368 lignes, 8 Mo de JSON.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- ⚠️ CE FICHIER CONTIENT LES EMPREINTES DE MOTS DE PASSE
-- ═══════════════════════════════════════════════════════════════════════════
--
--   `employees.pin_hash`, `employees.password_hash`, `employees.qr_token`,
--   `employees.machine_pin`, `admins.*`…
--
--   C'est NÉCESSAIRE : sans elles, une restauration rendrait des comptes que
--   plus personne ne peut utiliser. Mais cela veut dire que le fichier exporté
--   a EXACTEMENT la même valeur que la base elle-même.
--
--   CONSÉQUENCES, à répéter à chaque fois :
--     · ne jamais le committer (`.gitignore` couvre `backups/`) ;
--     · ne jamais le partager par messagerie ni le joindre à un ticket ;
--     · le ranger comme un trousseau de clés, pas comme un document.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- QUI PEUT L'APPELER — ET QUI NE PEUT PAS
-- ═══════════════════════════════════════════════════════════════════════════
--
--   ✅ `authenticated` : un administrateur connecté.
--   ❌ `anon` : vérifié, `has_function_privilege('anon', …)` = false.
--
--   De plus, l'écran qui l'appelle est sous `<AdminRoute requireSuperAdmin>` :
--   deux verrous, pas un.
--
--   ⚠️ REVOKE DEPUIS `public` EST INDISPENSABLE — sans lui, PostgreSQL laisse
--   `EXECUTE` à PUBLIC, donc à `anon`. C'est l'erreur déjà rencontrée sur les
--   fonctions de sauvegarde : elle a été refaite ici, volontairement, en
--   vérifiant après coup.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.encheck_export_complet()
RETURNS TABLE (table_nom text, nb_lignes int, donnees jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t      record;
  v_json jsonb;
  v_n    int;
BEGIN
  --  Garde explicite, en plus des droits : même si un GRANT était accordé par
  --  erreur, un rôle anonyme ne passerait pas.
  IF current_user NOT IN ('authenticated', 'postgres', 'service_role') THEN
    RAISE EXCEPTION 'acces refuse';
  END IF;

  FOR t IN
    SELECT c.relname
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r'
       --  On n'exporte pas les sauvegardes : elles contiennent déjà tout, et
       --  les inclure doublerait le poids du fichier.
       AND c.relname NOT IN ('encheck_sauvegardes', 'encheck_sauvegarde_tables')
     ORDER BY c.relname
  LOOP
    EXECUTE format(
      'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb), count(*) FROM public.%I x',
      t.relname) INTO v_json, v_n;

    table_nom := t.relname;
    nb_lignes := v_n;
    donnees   := v_json;
    RETURN NEXT;
  END LOOP;
END;
$$;

--  ⚠️ `FROM public` d'abord : c'est ce qui ferme la porte à `anon`.
REVOKE EXECUTE ON FUNCTION public.encheck_export_complet() FROM public, anon;
GRANT  EXECUTE ON FUNCTION public.encheck_export_complet() TO authenticated;

--  VÉRIFICATION — la migration échoue si la porte est restée ouverte.
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.encheck_export_complet()', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon peut exporter toute la base : REVOKE FROM public manquant';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.encheck_export_complet()', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated ne peut plus exporter : le bouton sera inutilisable';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- MARCHE ARRIÈRE
-- ═══════════════════════════════════════════════════════════════════════════
--   DROP FUNCTION public.encheck_export_complet();
--   (et retirer la route `/export-sauvegarde` de `src/App.jsx`)
-- ═══════════════════════════════════════════════════════════════════════════
