BEGIN;

ALTER TABLE public.employee_retirement_tracking
  ADD COLUMN IF NOT EXISTS cessation_confirmed_date date,
  ADD COLUMN IF NOT EXISTS cessation_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS cessation_confirmed_by uuid REFERENCES public.admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cessation_source text,
  ADD COLUMN IF NOT EXISTS cessation_document_id uuid,
  ADD COLUMN IF NOT EXISTS verified_seniority_start_date date,
  ADD COLUMN IF NOT EXISTS seniority_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS seniority_verified_by uuid REFERENCES public.admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS indemnity_convention_name text,
  ADD COLUMN IF NOT EXISTS indemnity_convention_document_id uuid,
  ADD COLUMN IF NOT EXISTS indemnity_convention_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS indemnity_convention_verified_by uuid REFERENCES public.admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS salary_reference_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS salary_reference_source text,
  ADD COLUMN IF NOT EXISTS salary_reference_document_id uuid,
  ADD COLUMN IF NOT EXISTS salary_reference_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS salary_reference_verified_by uuid REFERENCES public.admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS indemnity_base_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS indemnity_base_source text,
  ADD COLUMN IF NOT EXISTS indemnity_base_document_id uuid,
  ADD COLUMN IF NOT EXISTS indemnity_base_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS indemnity_base_verified_by uuid REFERENCES public.admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS indemnity_percentage numeric(7,3),
  ADD COLUMN IF NOT EXISTS indemnity_percentage_source text,
  ADD COLUMN IF NOT EXISTS indemnity_percentage_document_id uuid,
  ADD COLUMN IF NOT EXISTS indemnity_percentage_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS indemnity_percentage_verified_by uuid REFERENCES public.admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cnss_confirmation_document_id uuid,
  ADD COLUMN IF NOT EXISTS cnss_confirmation_date date,
  ADD COLUMN IF NOT EXISTS cnss_confirmation_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS cnss_confirmation_verified_by uuid REFERENCES public.admins(id) ON DELETE SET NULL,
  ADD CONSTRAINT retirement_salary_reference_positive CHECK (salary_reference_amount IS NULL OR salary_reference_amount > 0),
  ADD CONSTRAINT retirement_indemnity_base_nonnegative CHECK (indemnity_base_amount IS NULL OR indemnity_base_amount >= 0),
  ADD CONSTRAINT retirement_indemnity_percentage_valid CHECK (indemnity_percentage IS NULL OR (indemnity_percentage >= 0 AND indemnity_percentage <= 100));

CREATE TABLE IF NOT EXISTS public.employee_retirement_tracking_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  enterprise_id uuid NOT NULL REFERENCES public.enterprises(id) ON DELETE CASCADE,
  changed_by uuid REFERENCES public.admins(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  operation text NOT NULL CHECK (operation IN ('INSERT','UPDATE')),
  before_state jsonb,
  after_state jsonb NOT NULL,
  CONSTRAINT employee_retirement_tracking_audit_scope_fk
    FOREIGN KEY (enterprise_id, employee_id)
    REFERENCES public.employees (enterprise_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS employee_retirement_tracking_audit_employee_idx
  ON public.employee_retirement_tracking_audit (enterprise_id, employee_id, changed_at DESC);
ALTER TABLE public.employee_retirement_tracking_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_retirement_tracking_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.employee_retirement_tracking_audit TO authenticated;
DROP POLICY IF EXISTS employee_retirement_tracking_audit_admin_read ON public.employee_retirement_tracking_audit;
CREATE POLICY employee_retirement_tracking_audit_admin_read
  ON public.employee_retirement_tracking_audit AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    public.current_admin_id() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.admins a WHERE a.id=public.current_admin_id() AND a.is_active IS TRUE AND a.role IN ('admin','super_admin'))
    AND public.admin_has_access_to_enterprise(enterprise_id) IS TRUE
    AND public.encheck_custom_role_id() IS NULL
    AND public.encheck_admin_channel_allowed() IS TRUE
    AND public.encheck_mfa_access_allowed() IS TRUE
  );
CREATE POLICY employee_retirement_tracking_audit_authenticated_base
  ON public.employee_retirement_tracking_audit FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.encheck_retirement_document_scope_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE linked_document uuid;
BEGIN
  FOREACH linked_document IN ARRAY ARRAY[
    NEW.statement_document_id,
    NEW.cessation_document_id,
    NEW.indemnity_convention_document_id,
    NEW.salary_reference_document_id,
    NEW.indemnity_base_document_id,
    NEW.indemnity_percentage_document_id,
    NEW.cnss_confirmation_document_id
  ] LOOP
    IF linked_document IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.employee_hr_documents d
      WHERE d.id=linked_document AND d.employee_id=NEW.employee_id AND d.enterprise_id=NEW.enterprise_id
    ) THEN
      RAISE EXCEPTION 'Le document doit appartenir au coffre RH de ce salarié et de cette entreprise.';
    END IF;
  END LOOP;
  RETURN NEW;
END
$function$;
DROP TRIGGER IF EXISTS employee_retirement_document_scope_guard ON public.employee_retirement_tracking;
CREATE TRIGGER employee_retirement_document_scope_guard
  BEFORE INSERT OR UPDATE OF statement_document_id, cessation_document_id,
    indemnity_convention_document_id, salary_reference_document_id,
    indemnity_base_document_id, indemnity_percentage_document_id,
    cnss_confirmation_document_id, employee_id, enterprise_id
  ON public.employee_retirement_tracking
  FOR EACH ROW EXECUTE FUNCTION public.encheck_retirement_document_scope_guard();

CREATE OR REPLACE FUNCTION public.encheck_retirement_stamp_human_verification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE actor uuid := public.current_admin_id();
BEGIN
  IF NEW.statement_verified_at IS NOT NULL AND (TG_OP='INSERT' OR NEW.statement_verified_at IS DISTINCT FROM OLD.statement_verified_at) THEN NEW.statement_verified_by := actor; END IF;
  IF NEW.cessation_confirmed_at IS NOT NULL AND (TG_OP='INSERT' OR NEW.cessation_confirmed_at IS DISTINCT FROM OLD.cessation_confirmed_at) THEN NEW.cessation_confirmed_by := actor; END IF;
  IF NEW.seniority_verified_at IS NOT NULL AND (TG_OP='INSERT' OR NEW.seniority_verified_at IS DISTINCT FROM OLD.seniority_verified_at) THEN NEW.seniority_verified_by := actor; END IF;
  IF NEW.indemnity_convention_verified_at IS NOT NULL AND (TG_OP='INSERT' OR NEW.indemnity_convention_verified_at IS DISTINCT FROM OLD.indemnity_convention_verified_at) THEN NEW.indemnity_convention_verified_by := actor; END IF;
  IF NEW.salary_reference_verified_at IS NOT NULL AND (TG_OP='INSERT' OR NEW.salary_reference_verified_at IS DISTINCT FROM OLD.salary_reference_verified_at) THEN NEW.salary_reference_verified_by := actor; END IF;
  IF NEW.indemnity_base_verified_at IS NOT NULL AND (TG_OP='INSERT' OR NEW.indemnity_base_verified_at IS DISTINCT FROM OLD.indemnity_base_verified_at) THEN NEW.indemnity_base_verified_by := actor; END IF;
  IF NEW.indemnity_percentage_verified_at IS NOT NULL AND (TG_OP='INSERT' OR NEW.indemnity_percentage_verified_at IS DISTINCT FROM OLD.indemnity_percentage_verified_at) THEN NEW.indemnity_percentage_verified_by := actor; END IF;
  IF NEW.cnss_confirmation_verified_at IS NOT NULL AND (TG_OP='INSERT' OR NEW.cnss_confirmation_verified_at IS DISTINCT FROM OLD.cnss_confirmation_verified_at) THEN NEW.cnss_confirmation_verified_by := actor; END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.encheck_retirement_stamp_human_verification() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS employee_retirement_human_verification_stamp ON public.employee_retirement_tracking;
CREATE TRIGGER employee_retirement_human_verification_stamp
  BEFORE INSERT OR UPDATE ON public.employee_retirement_tracking
  FOR EACH ROW EXECUTE FUNCTION public.encheck_retirement_stamp_human_verification();

CREATE OR REPLACE FUNCTION public.encheck_retirement_tracking_audit_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE old_json jsonb;
DECLARE new_json jsonb;
BEGIN
  IF TG_OP='UPDATE' THEN old_json := to_jsonb(OLD); END IF;
  new_json := to_jsonb(NEW);
  INSERT INTO public.employee_retirement_tracking_audit(employee_id, enterprise_id, changed_by, operation, before_state, after_state)
  VALUES (NEW.employee_id, NEW.enterprise_id, public.current_admin_id(), TG_OP, old_json, new_json);
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.encheck_retirement_tracking_audit_write() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS employee_retirement_tracking_audit_log ON public.employee_retirement_tracking;
CREATE TRIGGER employee_retirement_tracking_audit_log
  AFTER INSERT OR UPDATE ON public.employee_retirement_tracking
  FOR EACH ROW EXECUTE FUNCTION public.encheck_retirement_tracking_audit_write();

NOTIFY pgrst, 'reload schema';
COMMIT;
