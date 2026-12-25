BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.employee_retirement_tracking') IS NULL
    OR to_regclass('public.employee_hr_documents') IS NULL THEN
    RAISE EXCEPTION 'Tables de suivi retraite ou coffre RH absentes; liaison annulée.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid='public.employee_hr_documents'::regclass
      AND attname='employee_id' AND attnum > 0 AND NOT attisdropped
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid='public.employee_hr_documents'::regclass
      AND attname='enterprise_id' AND attnum > 0 AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Le coffre RH ne porte pas les identifiants salarié/entreprise attendus.';
  END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.encheck_retirement_document_scope_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.statement_document_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.employee_hr_documents d
    WHERE d.id=NEW.statement_document_id
      AND d.employee_id=NEW.employee_id
      AND d.enterprise_id=NEW.enterprise_id
  ) THEN
    RAISE EXCEPTION 'Le relevé doit provenir du coffre RH de ce salarié et de cette entreprise.';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.encheck_retirement_document_scope_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS employee_retirement_document_scope_guard ON public.employee_retirement_tracking;
CREATE TRIGGER employee_retirement_document_scope_guard
  BEFORE INSERT OR UPDATE OF statement_document_id, employee_id, enterprise_id
  ON public.employee_retirement_tracking
  FOR EACH ROW EXECUTE FUNCTION public.encheck_retirement_document_scope_guard();

DO $document_fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.employee_retirement_tracking'::regclass
      AND conname='employee_retirement_tracking_document_fk'
  ) THEN
    ALTER TABLE public.employee_retirement_tracking
      ADD CONSTRAINT employee_retirement_tracking_document_fk
      FOREIGN KEY (statement_document_id)
      REFERENCES public.employee_hr_documents(id) ON DELETE SET NULL;
  END IF;
END
$document_fk$;

COMMIT;
