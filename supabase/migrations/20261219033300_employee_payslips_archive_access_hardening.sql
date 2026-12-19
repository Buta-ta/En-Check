-- Correctif autonome : limiter les archives de bulletins sans attendre
-- la migration Planning complète. Le modèle MFA existant reste inchangé :
-- encheck_mfa_access_allowed() applique les obligations déjà enregistrées.
-- La politique permissive historique est conservée comme base; la politique
-- restrictive ci-dessous la borne par identité, entreprise, canal et MFA.
BEGIN;

DO $preflight$
DECLARE
  v_table regclass := to_regclass('public.employee_payslips_archive');
  v_authenticated oid;
BEGIN
  SELECT oid INTO v_authenticated FROM pg_roles WHERE rolname='authenticated';
  IF v_table IS NULL OR to_regclass('public.admins') IS NULL THEN
    RAISE EXCEPTION 'Table d’archive ou table admins absente : correctif annulé.';
  END IF;
  IF v_authenticated IS NULL THEN
    RAISE EXCEPTION 'Rôle authenticated absent : correctif annulé.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute a
    WHERE a.attrelid=v_table AND a.attname='ligne' AND a.atttypid='jsonb'::regtype
      AND a.attnum>0 AND NOT a.attisdropped
  ) THEN
    RAISE EXCEPTION 'Colonne jsonb employee_payslips_archive.ligne absente : correctif annulé.';
  END IF;
  IF to_regprocedure('public.current_admin_id()') IS NULL
    OR to_regprocedure('public.admin_has_access_to_enterprise(uuid)') IS NULL
    OR to_regprocedure('public.encheck_custom_role_id()') IS NULL
    OR to_regprocedure('public.encheck_admin_channel_allowed()') IS NULL
    OR to_regprocedure('public.encheck_mfa_access_allowed()') IS NULL THEN
    RAISE EXCEPTION 'Helpers de sécurité attendus absents : correctif annulé.';
  END IF;
  -- Refuser un déploiement qui supprimerait par inadvertance le seul socle
  -- permissif SELECT. Le filtre administratif reste porté par la politique
  -- restrictive, combinée par AND avec ce socle.
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy p
    WHERE p.polrelid=v_table AND p.polname='employee_payslips_archive_lecture'
      AND p.polcmd='r' AND p.polpermissive
      AND v_authenticated=ANY(p.polroles)
  ) THEN
    RAISE EXCEPTION 'Politique permissive SELECT historique absente : revue manuelle requise.';
  END IF;
END
$preflight$;

ALTER TABLE public.employee_payslips_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.employee_payslips_archive
  FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.employee_payslips_archive TO authenticated;

DROP POLICY IF EXISTS employee_payslips_archive_admin_only
  ON public.employee_payslips_archive;
CREATE POLICY employee_payslips_archive_admin_only
  ON public.employee_payslips_archive AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    CASE
      WHEN coalesce(ligne->>'enterprise_id','') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        public.current_admin_id() IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.admins a
          WHERE a.id=public.current_admin_id()
            AND a.is_active IS TRUE
            AND a.role IN ('admin','super_admin')
        )
        AND public.admin_has_access_to_enterprise((ligne->>'enterprise_id')::uuid) IS TRUE
        AND public.encheck_custom_role_id() IS NULL
        AND public.encheck_admin_channel_allowed() IS TRUE
        AND public.encheck_mfa_access_allowed() IS TRUE
      ELSE FALSE
    END
  );

DO $postflight$
DECLARE
  v_table regclass := 'public.employee_payslips_archive'::regclass;
  v_authenticated oid;
  v_privilege text;
BEGIN
  SELECT oid INTO v_authenticated FROM pg_roles WHERE rolname='authenticated';
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid=v_table) THEN
    RAISE EXCEPTION 'RLS non activée sur employee_payslips_archive.';
  END IF;
  IF has_table_privilege('anon',v_table,'SELECT')
    OR NOT has_table_privilege('authenticated',v_table,'SELECT') THEN
    RAISE EXCEPTION 'Privilèges SELECT inattendus sur employee_payslips_archive.';
  END IF;
  FOREACH v_privilege IN ARRAY ARRAY[
    'INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'
  ] LOOP
    IF has_table_privilege('anon',v_table,v_privilege)
      OR has_table_privilege('authenticated',v_table,v_privilege) THEN
      RAISE EXCEPTION 'Privilège % encore accordé à anon/authenticated sur employee_payslips_archive.',v_privilege;
    END IF;
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy p
    WHERE p.polrelid=v_table AND p.polname='employee_payslips_archive_admin_only'
      AND p.polcmd='r' AND NOT p.polpermissive
      AND v_authenticated=ANY(p.polroles)
  ) THEN
    RAISE EXCEPTION 'Politique restrictive admin/MFA absente sur employee_payslips_archive.';
  END IF;
END
$postflight$;

NOTIFY pgrst,'reload schema';
COMMIT;
