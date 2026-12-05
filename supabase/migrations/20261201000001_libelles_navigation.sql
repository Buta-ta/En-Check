-- ═══════════════════════════════════════════════════════════════════════════
-- 🏷️ RENOMMER LES ONGLETS DE LA BARRE — « Employés » devient « Collaborateurs »
--
-- Sa demande du 28/11 : « je veux la possibilité de pouvoir renommer le nom
-- d'un onglet dans le sidebar par exemple renommer "employés" en
-- "collaborateurs" si un client veut le faire ».
--
-- CE QUE CE FICHIER AJOUTE, ET RIEN DE PLUS
--   Une table de LIBELLÉS, une par entreprise. Elle ne touche ni aux routes,
--   ni aux composants de page, ni au contenu des écrans : elle change le MOT
--   que la barre affiche pour une entrée de navigation, et rien d'autre.
--   `/employes` reste `/employes` — un signet, un lien envoyé par message ou
--   un retour de navigateur continuent de fonctionner après un renommage.
--
--   C'est le choix décisif : renommer l'ADRESSE aurait cassé tous les liens
--   déjà envoyés, tous les favoris, et le journal d'audit qui cite des chemins.
--   Le mot est une étiquette ; l'adresse est un contrat.
--
-- POURQUOI UNE TABLE, ET PAS UNE COLONNE JSON SUR `enterprises`
--   1. Revenir au nom d'origine = SUPPRIMER une ligne. Avec un JSON, il
--      faudrait distinguer « clé absente » de « clé à chaîne vide », et un
--      enregistrement qui écrit `""` au lieu de supprimer laisserait un
--      onglet sans nom. Ici, l'absence est l'absence.
--   2. Chaque écriture est datée et attribuée à un administrateur
--      (`maj_par`), sur la ligne concernée.
--   3. La lecture est une requête indexée par entreprise, pas un objet de
--      plusieurs kilo-octets relu en entier à chaque page.
--
-- POURQUOI 24 CARACTÈRES
--   Le panneau de la barre fait 254 px, et la rubrique la plus longue déjà
--   livrée (« Configuration pointeuse ») en fait 24. Au-delà, le libellé est
--   tronqué à l'affichage de toute façon — autant le refuser à l'entrée
--   plutôt que de stocker du texte que personne ne lira.
--
-- CE QUE CE FICHIER NE FAIT PAS — ET C'EST DÉLIBÉRÉ
--   Il n'autorise PAS à renommer les rubriques (« Équipe », « Paie »…).
--   Celles-ci portent l'organisation du produit, et leurs icônes de rail
--   n'ont pas de place pour un nom long sur téléphone. On commence par ce qui
--   a été demandé : les onglets.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. La table ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.encheck_libelles_navigation (
  enterprise_id uuid NOT NULL REFERENCES public.enterprises(id) ON DELETE CASCADE,
  --  La clé de l'entrée : son CHEMIN (`/employes`). C'est la seule chose qui
  --  ne bouge jamais — un libellé peut changer dix fois, l'adresse reste.
  cle           text NOT NULL,
  libelle       text NOT NULL,
  maj_le        timestamptz NOT NULL DEFAULT now(),
  maj_par       uuid,
  CONSTRAINT encheck_libelles_nav_pk PRIMARY KEY (enterprise_id, cle),
  --  Une entrée de navigation est toujours un chemin absolu d'une page :
  --  on n'accueille pas de clé libre, qui deviendrait un dictionnaire
  --  parallèle de toute la navigation.
  CONSTRAINT encheck_libelles_nav_cle CHECK (cle ~ '^/[a-z0-9][a-z0-9/-]{0,63}$'),
  CONSTRAINT encheck_libelles_nav_libelle CHECK (
    length(btrim(libelle)) BETWEEN 1 AND 24
  )
);

COMMENT ON TABLE public.encheck_libelles_navigation IS
  'Noms personnalisés des onglets de la barre, par entreprise. L''absence de ligne = le nom d''origine du produit.';
COMMENT ON COLUMN public.encheck_libelles_navigation.cle IS
  'Chemin de la page (/employes). L''adresse ne change jamais : seul le mot affiché change.';

-- ── 2. La sécurité ─────────────────────────────────────────────────────────
ALTER TABLE public.encheck_libelles_navigation ENABLE ROW LEVEL SECURITY;

--  Lecture : qui a accès à l'entreprise. Aucun `anon`.
DROP POLICY IF EXISTS encheck_libelles_nav_lecture ON public.encheck_libelles_navigation;
CREATE POLICY encheck_libelles_nav_lecture ON public.encheck_libelles_navigation
  FOR SELECT TO authenticated
  USING (public.admin_has_access_to_enterprise(enterprise_id));

--  Aucune écriture directe : tout passe par la fonction ci-dessous, qui
--  vérifie l'accès, borne le texte et journalise. Une policy d'écriture
--  laisserait un client écrire n'importe quelle longueur ou n'importe quelle
--  clé, la contrainte n'étant qu'un filet de dernier recours.
REVOKE ALL ON TABLE public.encheck_libelles_navigation FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.encheck_libelles_navigation FROM authenticated;
GRANT SELECT ON TABLE public.encheck_libelles_navigation TO authenticated;
GRANT ALL ON TABLE public.encheck_libelles_navigation TO service_role;

-- ── 3. La lecture, en une requête ──────────────────────────────────────────
--  Rend un objet `{ "/employes": "Collaborateurs", … }` directement
--  consommable par la barre. `{}` quand rien n'a été renommé — jamais `null`,
--  pour que l'appelant n'ait pas deux cas à traiter.
CREATE OR REPLACE FUNCTION public.encheck_libelles_navigation_lire(p_entreprise uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO pg_catalog, public
AS $function$
DECLARE v jsonb;
BEGIN
  IF p_entreprise IS NULL THEN
    RETURN '{}'::jsonb;
  END IF;
  --  Une entreprise inconnue n'est pas une erreur de lecture : on rend le
  --  dictionnaire vide, la barre garde ses noms d'origine.
  IF NOT public.admin_has_access_to_enterprise(p_entreprise) THEN
    RETURN '{}'::jsonb;
  END IF;
  SELECT COALESCE(jsonb_object_agg(l.cle, l.libelle), '{}'::jsonb)
    INTO v
    FROM public.encheck_libelles_navigation l
   WHERE l.enterprise_id = p_entreprise;
  RETURN v;
END
$function$;

-- ── 4. L'écriture ──────────────────────────────────────────────────────────
--  `p_libelle` NULL ou vide = EFFACER : l'onglet reprend son nom d'origine.
--  C'est un acte explicite, et il est journalisé comme les autres.
CREATE OR REPLACE FUNCTION public.encheck_libelle_navigation_ecrire(
  p_entreprise uuid,
  p_cle        text,
  p_libelle    text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public
AS $function$
DECLARE
  actor    uuid;
  v_texte  text;
  v_avant  text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Session administrateur requise.' USING ERRCODE = '42501';
  END IF;

  IF p_entreprise IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.enterprises WHERE id = p_entreprise
  ) THEN
    RAISE EXCEPTION 'Entreprise inconnue.' USING ERRCODE = '22023';
  END IF;

  IF NOT public.admin_has_access_to_enterprise(p_entreprise) THEN
    RAISE EXCEPTION 'Acces refuse a cette entreprise.' USING ERRCODE = '42501';
  END IF;

  IF p_cle IS NULL OR p_cle !~ '^/[a-z0-9][a-z0-9/-]{0,63}$' THEN
    RAISE EXCEPTION 'Cle de navigation invalide (chemin attendu, ex. /employes).'
      USING ERRCODE = '22023';
  END IF;

  SELECT id INTO actor FROM public.admins WHERE user_id = auth.uid() LIMIT 1;
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Administrateur introuvable.' USING ERRCODE = '42501';
  END IF;

  v_texte := NULLIF(btrim(COALESCE(p_libelle, '')), '');
  IF v_texte IS NOT NULL AND length(v_texte) > 24 THEN
    RAISE EXCEPTION 'Nom trop long : 24 caracteres au maximum.' USING ERRCODE = '22023';
  END IF;

  SELECT libelle INTO v_avant
    FROM public.encheck_libelles_navigation
   WHERE enterprise_id = p_entreprise AND cle = p_cle;

  IF v_texte IS NULL THEN
    DELETE FROM public.encheck_libelles_navigation
     WHERE enterprise_id = p_entreprise AND cle = p_cle;
  ELSE
    INSERT INTO public.encheck_libelles_navigation (enterprise_id, cle, libelle, maj_par)
    VALUES (p_entreprise, p_cle, v_texte, actor)
    ON CONFLICT (enterprise_id, cle) DO UPDATE
      SET libelle = EXCLUDED.libelle,
          maj_le  = now(),
          maj_par = EXCLUDED.maj_par;
  END IF;

  --  Le journal garde l'AVANT et l'APRÈS : « qui a renommé quoi » ne se
  --  reconstitue pas à partir du seul état final.
  INSERT INTO public.audit_logs (enterprise_id, admin_id, action, details)
  VALUES (p_entreprise, actor,
          CASE WHEN v_texte IS NULL THEN 'navigation_libelle_efface'
               ELSE 'navigation_libelle_renomme' END,
          jsonb_build_object('cle', p_cle, 'avant', v_avant, 'apres', v_texte));

  RETURN jsonb_build_object(
    'ok', true,
    'cle', p_cle,
    'libelle', COALESCE(v_texte, ''),
    'origine', v_texte IS NULL
  );
END
$function$;

-- ── 5. Les droits ──────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.encheck_libelles_navigation_lire(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.encheck_libelle_navigation_ecrire(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.encheck_libelles_navigation_lire(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.encheck_libelle_navigation_ecrire(uuid, text, text) TO authenticated, service_role;
