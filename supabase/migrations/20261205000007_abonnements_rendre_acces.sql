-- ═══════════════════════════════════════════════════════════════════════════
-- 💳 RENDRE L'ACCÈS AUX DEUX ENTREPRISES — APPLIQUÉ LE 24/10/2026
--
-- DEMANDE EXPLICITE DU FONDATEUR : « ils doivent la garder ».
--
-- CONTEXTE
--   La règle « les deux » (migration 20260408) exige le module ET l'abonnement.
--   Deux entreprises avaient le module activé mais AUCUNE option dans leur
--   abonnement : elles ont donc perdu l'accès au déploiement du 24/10.
--
--     EN-NOUS (586d6be9)        module=true   abonnement : inexistant
--     Épicerie du Port (69d9f838) module=true   abonnement : gratuit, []
--
-- CE QUI A ÉTÉ FAIT
--   · EN-NOUS    : création d'un abonnement `gratuit` contenant
--                  `heures_supplementaires`.
--   · Épicerie   : ajout de `heures_supplementaires` à l'abonnement existant.
--
--   Aucune autre ligne n'a été touchée. Vérifié après :
--     abonnements 2 · entreprises 5 · employés 16 · pointages 3059
--     réglages heures sup 2 — identiques à l'avant.
--
-- ⚠️ DÉTAIL TECHNIQUE QUI A COÛTÉ DEUX ESSAIS
--   `features_actives` est un `text[]`. Écrire
--     features_actives || 'heures_supplementaires'
--   fait lever « malformed array literal » : PostgreSQL interprète le
--   littéral comme un TABLEAU, pas comme un élément. Il faut
--     features_actives || 'heures_supplementaires'::text
--   Sans le cast, l'opération échoue et RIEN n'est appliqué.
-- ═══════════════════════════════════════════════════════════════════════════

-- EN-NOUS : aucun abonnement -> on en crée un avec l'option
INSERT INTO public.abonnements (enterprise_id, plan, features_actives, date_activation)
VALUES ('586d6be9-2ed9-4a4e-a9e3-d7e465a1a5df', 'gratuit',
        ARRAY['heures_supplementaires']::text[], CURRENT_DATE)
ON CONFLICT (enterprise_id) DO UPDATE
  SET features_actives = abonnements.features_actives || 'heures_supplementaires'::text,
      updated_at = NOW();

-- Épicerie du Port : on ajoute l'option à l'abonnement existant
UPDATE public.abonnements
   SET features_actives = COALESCE(features_actives, '{}'::text[])
                          || 'heures_supplementaires'::text,
       updated_at = NOW()
 WHERE enterprise_id = '69d9f838-10c4-4c85-8361-95c5cb6e298a';

-- VÉRIFICATION : la migration ÉCHOUE si une seule des deux manque
DO $$
DECLARE v int;
BEGIN
  SELECT count(*) INTO v FROM public.abonnements
   WHERE enterprise_id IN ('586d6be9-2ed9-4a4e-a9e3-d7e465a1a5df',
                           '69d9f838-10c4-4c85-8361-95c5cb6e298a')
     AND 'heures_supplementaires' = ANY(features_actives);
  IF v <> 2 THEN
    RAISE EXCEPTION 'option manquante sur % entreprise(s) sur 2', 2 - v;
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- MARCHE ARRIÈRE (par entreprise, jamais en bloc)
-- ═══════════════════════════════════════════════════════════════════════════
--   UPDATE public.abonnements
--      SET features_actives = array_remove(features_actives, 'heures_supplementaires')
--    WHERE enterprise_id = '69d9f838-10c4-4c85-8361-95c5cb6e298a';
-- ═══════════════════════════════════════════════════════════════════════════
