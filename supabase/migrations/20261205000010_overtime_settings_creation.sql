-- ═══════════════════════════════════════════════════════════════════════════
-- 🧱 CRÉER `overtime_settings` — la migration qui manquait (faille n°7)
--
-- LE PROBLÈME, MESURÉ
-- ────────────────────────────────────────────────────────────────────────────
-- La table existe en production, elle porte des réglages de paie, et AUCUNE
-- migration du dépôt ne la crée :
--
--   grep -rni "create table.*overtime_settings" supabase/migrations/  →  0
--   grep -rni "overtime_settings" supabase/migrations/                →  3
--     dont 1 commentaire, et 1 garde `to_regclass` qui constate son absence
--
-- Un environnement neuf (staging, préproduction, futur projet) n'a donc pas
-- cette table. Or le code qui l'écrit existe et ÉCHOUE EN SILENCE :
--
--   featureService.js:540  saveOvertimeSettings
--     → `catch { console.error(...); return false }`
--     → l'écran affiche « Erreur lors de la sauvegarde », sans dire pourquoi.
--
-- CE FICHIER EST ÉCRIT D'APRÈS LA PRODUCTION, PAS D'APRÈS LE CODE
-- ────────────────────────────────────────────────────────────────────────────
-- J'ai lu le catalogue réel (`pg_attribute`, `pg_attrdef`, `pg_constraint`),
-- pas le code applicatif. La différence n'est pas théorique : le code ne
-- donne ni les précisions numériques ni les longueurs de caractères.
--
--   calculation_mode ....... character varying(20)   le code ne dit pas 20
--   daily_threshold ........ numeric(4,2)            le code ne dit pas (4,2)
--   weekly_threshold ....... numeric(5,2)
--   rate_normal ............ numeric(5,2)  non nul, défaut 25.00
--   alerte_hebdo_activee ... boolean non nul, défaut false
--
-- ⚠️ ÉCART TROUVÉ ENTRE LE CODE ET LA PRODUCTION
--   `include_weekends` a pour défaut **`false`** en production.
--   Le code écrit `settings.include_weekends ?? true` — donc `true` quand
--   l'écran ne l'envoie pas. Les deux ne disent pas la même chose. Je recopie
--   la PRODUCTION : c'est elle qui décide de ce que les lignes existantes
--   contiennent. L'écart reste à arbitrer côté application, et je ne le
--   corrige pas ici — ce serait changer un comportement de paie sans mesure.
--
-- POURQUOI CETTE MIGRATION EST IDEMPOTENTE
-- ────────────────────────────────────────────────────────────────────────────
-- Elle est datée `20261205`, donc APRÈS les migrations qui utilisent déjà la
-- table. Sur la production, `create table if not exists` ne fait rien : la
-- table est là. Sur un environnement neuf, elle la crée.
--
-- C'est volontaire : une migration de création qui échouerait sur la
-- production ne pourrait jamais être appliquée. L'idempotence est ce qui
-- permet aux deux mondes de converger avec le même fichier.
--
-- ⚠️ LA CLÉ ÉTRANGÈRE EST CONDITIONNELLE — et ce n'est pas un luxe
--   La production déclare :
--     FOREIGN KEY (enterprise_id) REFERENCES enterprises(id) ON DELETE CASCADE
--   Or `enterprises` N'EST PAS créée par ce dépôt non plus (elle fait partie
--   des 91 tables absentes). Un `references enterprises(id)` en dur ferait
--   échouer cette migration sur tout environnement neuf.
--   On ajoute donc la contrainte SEULEMENT si la table parente existe — et on
--   le dit dans un NOTICE, pour que l'absence soit visible plutôt que
--   silencieuse.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. LA TABLE — 19 colonnes, types et défauts recopiés du catalogue réel
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.overtime_settings (
  id                        uuid NOT NULL DEFAULT gen_random_uuid(),
  enterprise_id             uuid NOT NULL,
  calculation_mode          character varying(20) NOT NULL DEFAULT 'daily',
  daily_threshold           numeric(4,2) NOT NULL DEFAULT 8.00,
  daily_threshold_major     numeric(4,2) DEFAULT 10.00,
  weekly_threshold          numeric(5,2) NOT NULL DEFAULT 40.00,
  weekly_threshold_major    numeric(5,2) DEFAULT 48.00,
  rate_normal               numeric(5,2) NOT NULL DEFAULT 25.00,
  rate_major                numeric(5,2) NOT NULL DEFAULT 50.00,
  rate_sunday               numeric(5,2) DEFAULT 100.00,
  rate_holiday              numeric(5,2) DEFAULT 100.00,
  include_weekends          boolean DEFAULT false,
  auto_calculate            boolean DEFAULT true,
  require_approval          boolean DEFAULT false,
  created_at                timestamp with time zone DEFAULT now(),
  updated_at                timestamp with time zone DEFAULT now(),
  created_by                uuid,
  overtime_major_after_hours numeric(4,2) DEFAULT 2.00,
  alerte_hebdo_activee      boolean NOT NULL DEFAULT false,
  CONSTRAINT overtime_settings_pkey PRIMARY KEY (id)
);

-- ───────────────────────────────────────────────────────────────────────────
-- 2. LES COLONNES AJOUTÉES APRÈS COUP — pour une table qui existerait déjà
--     en version ancienne. `if not exists` sur chaque colonne : rejouable.
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.overtime_settings
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS overtime_major_after_hours numeric(4,2) DEFAULT 2.00,
  ADD COLUMN IF NOT EXISTS alerte_hebdo_activee boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS weekly_threshold numeric(5,2) NOT NULL DEFAULT 40.00,
  ADD COLUMN IF NOT EXISTS weekly_threshold_major numeric(5,2) DEFAULT 48.00;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. LES CONTRAINTES — une seule ligne de réglages par entreprise
--     C'est ce qui rend `saveOvertimeSettings` cohérent : il cherche une ligne
--     existante, puis met à jour ou insère. Sans cette unicité, deux lignes
--     concurrentes seraient possibles et le calcul de paie deviendrait
--     indéterminé.
-- ───────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.overtime_settings'::regclass
       AND conname  = 'overtime_settings_enterprise_unique'
  ) THEN
    ALTER TABLE public.overtime_settings
      ADD CONSTRAINT overtime_settings_enterprise_unique UNIQUE (enterprise_id);
    RAISE NOTICE 'contrainte d''unicité ajoutée : une ligne de réglages par entreprise';
  END IF;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. LA CLÉ ÉTRANGÈRE — seulement si la table parente existe
--     ⚠️ `enterprises` fait partie des 91 tables absentes du dépôt. On ajoute
--     la contrainte quand elle est là, et on le signale quand elle ne l'est
--     pas : c'est une dette visible, pas un oubli silencieux.
-- ───────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.enterprises') IS NULL THEN
    RAISE NOTICE 'clé étrangère NON ajoutée : la table public.enterprises n''existe pas dans cet environnement (elle fait partie des 91 tables sans migration de création). À rejouer après sa création.';
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.overtime_settings'::regclass
       AND conname  = 'overtime_settings_enterprise_id_fkey'
  ) THEN
    ALTER TABLE public.overtime_settings
      ADD CONSTRAINT overtime_settings_enterprise_id_fkey
      FOREIGN KEY (enterprise_id) REFERENCES public.enterprises(id) ON DELETE CASCADE;
    RAISE NOTICE 'clé étrangère ajoutée : supprimer une entreprise supprime ses réglages d''heures supplémentaires';
  END IF;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 5. RLS — ACTIVÉE D'EMBLÉE
--     ⚠️ C'est le point le plus important de ce fichier.
--     En production, cette table a longtemps été lisible par `anon` parce
--     qu'elle avait quatre politiques `using (true)` et des droits par défaut.
--     La migration `20261205000001` a fermé tout cela sur l'instance
--     existante. Ici on ferme AVANT d'ouvrir : RLS activée, aucune politique
--     publique, et les droits retirés à `anon`.
--
--     Sans cette section, recréer la table dans un environnement neuf
--     reproduirait exactement la faille qu'on vient de payer trois lots à
--     corriger.
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.overtime_settings ENABLE ROW LEVEL SECURITY;

--     Aucun accès anonyme — ni lecture, ni écriture, ni vidage.
REVOKE ALL ON TABLE public.overtime_settings FROM anon;

--     Droits du rôle connecté : les quatre gestes, bornés par la politique
--     ci-dessous. `truncate`, `references` et `trigger` ne lui servent à rien
--     et permettent de contourner la RLS.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.overtime_settings FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.overtime_settings TO authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 6. LA POLITIQUE DE CLOISONNEMENT
--     `admin_has_access_to_enterprise` est `security definer` : elle répond
--     même quand l'appelant n'a pas accès à `admins` directement.
--
--     ⚠️ Elle doit exister. Si elle manque (environnement très incomplet), on
--     échoue BRUYAMMENT plutôt que de créer une table sans garde : une table
--     de paie sans cloisonnement vaut moins que pas de table du tout.
-- ───────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'admin_has_access_to_enterprise'
  ) THEN
    RAISE EXCEPTION 'admin_has_access_to_enterprise est absente : impossible de cloisonner overtime_settings par entreprise. Créer cette fonction d''abord (elle fait partie des 91 objets sans migration).';
  END IF;
END;
$$;

DROP POLICY IF EXISTS overtime_settings_admin_entreprise ON public.overtime_settings;
CREATE POLICY overtime_settings_admin_entreprise ON public.overtime_settings
  AS PERMISSIVE FOR ALL TO authenticated
  USING (public.admin_has_access_to_enterprise(enterprise_id))
  WITH CHECK (public.admin_has_access_to_enterprise(enterprise_id));

-- ───────────────────────────────────────────────────────────────────────────
-- 7. VÉRIFICATION — la migration échoue si la table n'est pas celle promue
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_colonnes int;
  v_notnull  int;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE attnotnull)
    INTO v_colonnes, v_notnull
    FROM pg_attribute
   WHERE attrelid = 'public.overtime_settings'::regclass
     AND attnum > 0
     AND NOT attisdropped;

  IF v_colonnes <> 19 THEN
    RAISE EXCEPTION 'overtime_settings a % colonnes au lieu des 19 relevées en production', v_colonnes;
  END IF;

  --  ⚠️ 8, pas 5 : mon premier jet disait 5, le test a compté 8. Les huit
  --  sont id, enterprise_id, calculation_mode, daily_threshold,
  --  weekly_threshold, rate_normal, rate_major et alerte_hebdo_activee.
  --  Un compte faux ici aurait laissé passer une colonne devenue nullable.
  IF v_notnull <> 8 THEN
    RAISE EXCEPTION 'overtime_settings a % colonnes NOT NULL au lieu des 8 relevées en production', v_notnull;
  END IF;

  --  Les trois défauts qui décident du calcul de paie.
  IF NOT EXISTS (
    SELECT 1 FROM pg_attrdef d
      JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
     WHERE d.adrelid = 'public.overtime_settings'::regclass
       AND a.attname = 'rate_normal'
       AND pg_get_expr(d.adbin, d.adrelid) LIKE '25.00%'
  ) THEN
    RAISE EXCEPTION 'le défaut de rate_normal n''est pas 25.00 : le calcul de paie partirait d''une autre base';
  END IF;

  --  RLS active, et aucune politique ouverte au rôle public.
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.overtime_settings'::regclass) THEN
    RAISE EXCEPTION 'RLS n''est pas active sur overtime_settings : reproduire la faille fermée au lot 1';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename  = 'overtime_settings'
       AND 'public' = any (roles)
       AND permissive = 'PERMISSIVE'
  ) THEN
    RAISE EXCEPTION 'une politique permissive ouverte au rôle public existe : la faille du lot 1 serait reproduite';
  END IF;

  --  Et aucun droit anonyme.
  IF has_table_privilege('anon', 'public.overtime_settings', 'SELECT') THEN
    RAISE EXCEPTION 'anon peut lire overtime_settings : reproduire la faille fermée au lot 1';
  END IF;

  RAISE NOTICE 'overtime_settings créée : % colonnes, % NOT NULL, RLS active, cloisonnée par entreprise, fermée à anon', v_colonnes, v_notnull;
END;
$$;

COMMIT;
