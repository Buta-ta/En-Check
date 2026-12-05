-- ═══════════════════════════════════════════════════════════════════════════
-- 🔒 `overtime_settings` CESSE D'ÊTRE PUBLIQUE — fermeture du chemin anonyme
--    et cloisonnement par entreprise
--
-- CE QUE J'AI MESURÉ AVANT D'ÉCRIRE CE FICHIER
-- ────────────────────────────────────────────────────────────────────────────
-- Le 05/12, en lecture sur la production (`SET LOCAL ROLE anon`) :
--
--   select count(*) from public.overtime_settings;                     →  2
--   update … set rate_normal = rate_normal returning enterprise_id;   →  2
--   has_table_privilege('anon','public.overtime_settings','TRUNCATE')  →  true
--
-- Et sous `authenticated`, sans identité d'administrateur :
--
--   select count(*) from public.overtime_settings;                     →  2
--   (un administrateur de A lisait donc aussi le réglage de B)
--
-- Quatre politiques permissives ouvertes au rôle `public` :
--
--   overtime_settings_select   select  using (true)
--   overtime_settings_insert   insert  with check (true)
--   overtime_settings_update   update  using (true) with check (true)
--   overtime_settings_delete   delete  using (true)
--
-- POURQUOI C'EST GRAVE — ces nombres sont des PARAMÈTRES DE PAIE
-- ────────────────────────────────────────────────────────────────────────────
-- `featureService.js:627-656` lit `rate_normal`, `rate_major`, `rate_sunday`
-- pour calculer les majorations d'heures supplémentaires des fiches de paie.
-- Les deux lignes réelles portent des taux PERSONNALISÉS (`20.00`, `15.00`,
-- `60.00`) : ce ne sont pas des valeurs par défaut, ce sont des décisions
-- d'employeur. Un visiteur muni de la clé publique — celle que tout navigateur
-- reçoit — pouvait les lire, les modifier, les supprimer, et **vider la table
-- entière** sans même lire (TRUNCATE échappe à la RLS).
--
-- CE QUE LA RECHERCHE A ÉCARTÉ — vérifié, pas supposé
-- ────────────────────────────────────────────────────────────────────────────
--   • L'application de pointage Flutter ne lit PAS cette table : 0 occurrence
--     de « overtime » dans ses 93 fichiers Dart et dans les 336 commits de son
--     historique (dépôt `Buta-ta/En-Check-App-Pointage`). Elle ne s'authentifie
--     même jamais : elle reste en rôle `anon` en permanence.
--   • Les 154 appels `anon` relevés sur 354 jours sont des LECTURES (SELECT
--     par `enterprise_id`), plus 5 ÉCRITURES dont l'auteur est inconnu. La
--     seule écriture identifiée dans ce dépôt passe par un administrateur
--     connecté (`HeuresSupplementaires.jsx:406`) et échouerait donc sous
--     `anon` faute d'identité. ⚠️ 5 écritures anonymes ont bien eu lieu : je
--     ne prétends pas savoir qui les a produites. Leur trace est dans
--     `pg_stat_statements` et n'est pas effaçable par cette migration.
--
-- POURQUOI `authenticated` N'ÉTAIT PAS PROTÉGÉ NON PLUS
-- ────────────────────────────────────────────────────────────────────────────
-- La garde `encheck_custom_row_allowed` (20261025000010:55-65) traduit une
-- table en « module » de permission par une correspondance explicite :
-- employees→employees, work_schedules→planning, employee_payslips→payroll…
-- `overtime_settings` n'y figure pas : la fonction renvoie `false`, donc la
-- politique restrictive ne s'applique pas. Ce n'est pas un défaut de la garde,
-- c'est une table jamais inscrite. J'ajoute la correspondance à la source
-- plutôt que de réécrire une politique locale : ça garde une seule règle.
--
-- CE QUE CE FICHIER NE FAIT PAS, ET POURQUOI
-- ────────────────────────────────────────────────────────────────────────────
--   ⚠️ Il ne touche AUCUNE autre table. Six autres tables restent lisibles par
--      `anon` (`employee_schedules`, `work_schedules`,
--      `schedule_change_requests`, `enterprise_holiday_overrides`,
--      `public_holidays`, `landing_page_visits`). Deux d'entre elles sont
--      appelées par la tablette (10 317 et 12 481 appels `anon` mesurés) :
--      les fermer ici casserait le pointage. Elles demandent leur propre lot.
--
--   ⚠️ Il ne remplit pas `created_by`. La colonne existe (relevé, `uuid`,
--      nullable) et n'est JAMAIS renseignée : les deux lignes de production
--      ont `created_by` à NULL. Le déclencheur ci-dessous la remplit pour les
--      écritures FUTURES ; il ne peut pas inventer le passé.
--
--   ⚠️ Il n'écrit pas la migration de CRÉATION de la table. Elle existe en
--      production sans être dans le dépôt. La créer ici reviendrait à graver
--      les accès ouverts : c'est après cette fermeture qu'elle pourra être
--      écrite. Ordre volontaire.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. LE DROIT DE TABLE — la politique RLS ne sert à rien sans lui
--     On retire à `anon` tout droit sur la table. `TRUNCATE` en particulier
--     n'est pas filtré par la RLS : c'est un droit de table, et il était
--     accordé. Une politique ne l'aurait jamais arrêté.
-- ───────────────────────────────────────────────────────────────────────────
REVOKE ALL ON TABLE public.overtime_settings FROM anon;

--     `authenticated` garde SELECT/INSERT/UPDATE/DELETE : c'est le rôle des
--     administrateurs connectés, et l'écran d'heures supplémentaires en dépend.
--     En revanche TRUNCATE, REFERENCES et TRIGGER ne lui servent à rien ici et
--     permettent de contourner la RLS. On les retire.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.overtime_settings FROM authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. LES QUATRE POLITIQUES OUVERTES — supprimées, pas réécrites
--     Elles s'appliquaient au rôle `public`, donc à tout le monde, et leurs
--     expressions valaient `true`. Les garder en changeant leur expression
--     laisserait deux jeux de règles empilés. On les retire.
-- ───────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS overtime_settings_select ON public.overtime_settings;
DROP POLICY IF EXISTS overtime_settings_insert ON public.overtime_settings;
DROP POLICY IF EXISTS overtime_settings_update ON public.overtime_settings;
DROP POLICY IF EXISTS overtime_settings_delete ON public.overtime_settings;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. LE CLOISONNEMENT PAR ENTREPRISE — réservé au rôle connecté
--     Une seule politique `for all` suffit : `admin_has_access_to_enterprise`
--     répond déjà pour les quatre gestes, et elle est `security definer`
--     (elle lit `admins` et `admin_entreprises` même quand l'appelant n'y a
--     pas accès directement). Le `with check` empêche de créer ou de déplacer
--     une ligne vers une entreprise que l'on n'administre pas.
-- ───────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS overtime_settings_admin_entreprise ON public.overtime_settings;
CREATE POLICY overtime_settings_admin_entreprise ON public.overtime_settings
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (public.admin_has_access_to_enterprise(enterprise_id))
  WITH CHECK (public.admin_has_access_to_enterprise(enterprise_id));

--     `service_role` n'est PAS filtré par la RLS (il la contourne par
--     conception) : aucun traitement particulier n'est nécessaire ici.

-- ───────────────────────────────────────────────────────────────────────────
-- 4. INSCRIRE LA TABLE DANS LA GARDE DE PERMISSIONS EXISTANTE
--     `encheck_custom_row_allowed` traduit une table en module. Sans entrée,
--     elle renvoie `false` et la politique restrictive ne s'applique pas. On
--     ajoute la correspondance sans réécrire la fonction entière : on insère
--     une branche au début de la correspondance existante.
--     Module `payroll` : ces réglages décident du calcul des majorations, donc
--     de la paie. Un rôle personnalisé sans accès paie ne doit pas y toucher.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.encheck_custom_row_allowed(
  p_table text, p_action text, p_row jsonb
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
declare module_name text; enterprise uuid; linked_enterprise uuid; actor uuid;
begin
 if public.encheck_custom_role_id() is null then return true; end if;
 if not public.encheck_admin_channel_allowed() then return false; end if;
 select id into strict actor from public.admins where user_id=auth.uid() and is_active is true;
 -- Own account metadata is readable, not directly editable. All mutations use
 -- the narrow reviewed self-service RPCs, never a direct role/profile PATCH.
 if p_action='read' then
  if p_table='admins' then return p_row->>'id'=actor::text; end if;
  if p_table='admin_account_events' then return p_row->>'target_id'=actor::text; end if;
  if p_table='admin_entreprises' then return p_row->>'admin_id'=actor::text; end if;
  if p_table='enterprises' then return exists(select 1 from public.admin_permission_roles r,jsonb_array_elements(r.grants) g where r.id=public.encheck_custom_role_id() and g->>'enterprise_id'=p_row->>'id'); end if;
 end if;
 module_name:=case p_table
  when 'employees' then 'employees'
  when 'attendances' then 'attendance'
  when 'work_schedules' then 'planning'
  when 'employee_payslips' then 'payroll'
  when 'payroll_bonuses' then 'payroll'
  when 'payroll_deductions' then 'payroll'
  --  ⚠️ AJOUT 05/12 : la table des majorations d'heures supplémentaires
  --  décide du calcul de paie. Sans cette ligne, la garde répondait `false`
  --  et la politique restrictive ne protégeait rien.
  when 'overtime_settings' then 'payroll'
  when 'tasks' then 'tasks'
  when 'teams' then 'tasks'
  else null end;
 if module_name is null then return false; end if;
 enterprise:=nullif(p_row->>'enterprise_id','')::uuid;
 -- Prevent a permitted enterprise_id from disguising a foreign employee/team.
 if p_row->>'employee_id' is not null then
  select enterprise_id into linked_enterprise from public.employees where id=(p_row->>'employee_id')::uuid;
  if linked_enterprise is null or (enterprise is not null and linked_enterprise<>enterprise) then return false; end if;
 end if;
 return public.encheck_custom_has_permission(module_name,p_action,enterprise);
end $function$;

-- ───────────────────────────────────────────────────────────────────────────
-- 5. L'AUTEUR DES ÉCRITURES FUTURES — `created_by` existe et restait vide
--     Le 1er ÉCRITURE anonyme relevée insérait explicitement `created_by` :
--     quelqu'un l'envoie, personne ne le contrôle. On le remplace par
--     l'auteur RÉEL de la requête, jamais par la valeur du client — sinon
--     `created_by` deviendrait un champ que l'appelant choisit, ce qui est
--     pire que vide.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.encheck_overtime_settings_auteur()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  --  On n'écrase jamais une valeur déjà posée sur une ligne existante :
  --  `created_by` raconte celui qui a CRÉÉ la ligne, pas le dernier à l'avoir
  --  modifiée. `updated_at` joue déjà ce rôle.
  if tg_op = 'INSERT' then
    new.created_by := public.current_admin_id();
  else
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  return new;
end $function$;

REVOKE ALL ON FUNCTION public.encheck_overtime_settings_auteur() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS encheck_overtime_settings_auteur ON public.overtime_settings;
CREATE TRIGGER encheck_overtime_settings_auteur
  BEFORE INSERT OR UPDATE ON public.overtime_settings
  FOR EACH ROW EXECUTE FUNCTION public.encheck_overtime_settings_auteur();

-- ───────────────────────────────────────────────────────────────────────────
-- 6. VÉRIFICATION — la migration ÉCHOUE si le résultat n'est pas celui promis
--     Un correctif de sécurité appliqué à moitié est pire qu'aucun correctif :
--     il donne la conviction sans la protection. Même forme que
--     `20261129000001_revocation_pauses_anon.sql`.
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_reste text;
  v_ouvertes int;
BEGIN
  --  a. Aucun droit de `anon` ne doit subsister sur la table.
  SELECT string_agg(p.privilege_type, ', ') INTO v_reste
    FROM information_schema.role_table_grants p
   WHERE p.table_schema = 'public'
     AND p.table_name   = 'overtime_settings'
     AND p.grantee      = 'anon';

  IF v_reste IS NOT NULL THEN
    RAISE EXCEPTION 'anon détient encore des droits sur overtime_settings : %', v_reste;
  END IF;

  --  b. Aucune politique ne doit viser le rôle `public` (donc tout le monde).
  SELECT count(*) INTO v_ouvertes
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename  = 'overtime_settings'
     AND 'public' = any (roles);

  IF v_ouvertes > 0 THEN
    RAISE EXCEPTION '% politique(s) ouverte(s) au rôle public subsistent sur overtime_settings', v_ouvertes;
  END IF;

  --  c. L'admin connecté doit GARDER ses droits, sinon l'écran de paie casse.
  IF NOT has_table_privilege('authenticated', 'public.overtime_settings', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.overtime_settings', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated a perdu l''accès à overtime_settings : l''écran heures supplémentaires serait cassé';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename  = 'overtime_settings'
       AND policyname = 'overtime_settings_admin_entreprise'
  ) THEN
    RAISE EXCEPTION 'la politique de cloisonnement par entreprise est absente';
  END IF;

  --  d. La garde de permissions doit reconnaître la table, sinon la politique
  --     restrictive répond `false` et ne protège rien.
  IF public.encheck_custom_row_allowed(
       'overtime_settings', 'read',
       jsonb_build_object('enterprise_id', '00000000-0000-4000-8000-000000000000')
     ) IS NULL THEN
    RAISE EXCEPTION 'la garde encheck_custom_row_allowed ne répond pas pour overtime_settings';
  END IF;

  RAISE NOTICE 'overtime_settings : anon fermé, % politique(s) publique(s) retirée(s), cloisonnement par entreprise posé, garde de permissions inscrite', v_ouvertes;
END;
$$;

COMMIT;
