BEGIN;

CREATE TABLE IF NOT EXISTS public.enterprise_retirement_settings (
  enterprise_id uuid PRIMARY KEY REFERENCES public.enterprises(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  lead_months integer[] NOT NULL DEFAULT ARRAY[12,6,3],
  notify_employee boolean NOT NULL DEFAULT false,
  updated_by uuid NULL REFERENCES public.admins(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT enterprise_retirement_lead_months_valid CHECK (
    cardinality(lead_months) BETWEEN 1 AND 6
    AND lead_months <@ ARRAY[1,2,3,6,9,12,18,24]
  )
);

CREATE TABLE IF NOT EXISTS public.employee_retirement_tracking (
  employee_id uuid PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  enterprise_id uuid NOT NULL REFERENCES public.enterprises(id) ON DELETE CASCADE,
  regime text NOT NULL DEFAULT 'cnss_general',
  birth_date_verified_at timestamptz NULL,
  verified_birth_date date NULL,
  insurance_months_reported integer NULL CHECK (insurance_months_reported BETWEEN 0 AND 1200),
  insurance_months_source text NULL CHECK (insurance_months_source IN ('cnss_statement','employee_report','other')),
  statement_date date NULL,
  statement_document_id uuid NULL,
  statement_verified_at timestamptz NULL,
  statement_verified_months integer NULL,
  statement_verified_source text NULL,
  statement_verified_date date NULL,
  statement_verified_document_id uuid NULL,
  statement_verified_by uuid NULL REFERENCES public.admins(id) ON DELETE SET NULL,
  planned_cessation_date date NULL,
  reminder_enabled boolean NULL,
  reminder_lead_months integer[] NULL CHECK (
    reminder_lead_months IS NULL OR (
      cardinality(reminder_lead_months) BETWEEN 1 AND 6
      AND reminder_lead_months <@ ARRAY[1,2,3,6,9,12,18,24]
    )
  ),
  updated_by uuid NULL REFERENCES public.admins(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT employee_retirement_tracking_enterprise_employee_unique
    UNIQUE (enterprise_id, employee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS employees_enterprise_id_id_retirement_fk_idx
  ON public.employees (enterprise_id, id);
DO $same_enterprise$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.employee_retirement_tracking'::regclass
      AND conname='employee_retirement_tracking_same_enterprise_fk'
  ) THEN
    ALTER TABLE public.employee_retirement_tracking
      ADD CONSTRAINT employee_retirement_tracking_same_enterprise_fk
      FOREIGN KEY (enterprise_id, employee_id)
      REFERENCES public.employees (enterprise_id, id) ON DELETE CASCADE;
  END IF;
END
$same_enterprise$;

CREATE INDEX IF NOT EXISTS employee_retirement_tracking_enterprise_idx
  ON public.employee_retirement_tracking (enterprise_id, planned_cessation_date);

ALTER TABLE public.enterprise_retirement_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_retirement_tracking ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.enterprise_retirement_settings, public.employee_retirement_tracking FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.enterprise_retirement_settings, public.employee_retirement_tracking TO authenticated;

DROP POLICY IF EXISTS enterprise_retirement_settings_authenticated_base ON public.enterprise_retirement_settings;
CREATE POLICY enterprise_retirement_settings_authenticated_base
  ON public.enterprise_retirement_settings FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS enterprise_retirement_settings_admin_access ON public.enterprise_retirement_settings;
CREATE POLICY enterprise_retirement_settings_admin_access
  ON public.enterprise_retirement_settings AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    public.current_admin_id() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.admins a WHERE a.id=public.current_admin_id() AND a.is_active IS TRUE AND a.role IN ('admin','super_admin'))
    AND public.admin_has_access_to_enterprise(enterprise_id) IS TRUE
    AND public.encheck_custom_role_id() IS NULL
    AND public.encheck_admin_channel_allowed() IS TRUE
    AND public.encheck_mfa_access_allowed() IS TRUE
  )
  WITH CHECK (
    public.current_admin_id() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.admins a WHERE a.id=public.current_admin_id() AND a.is_active IS TRUE AND a.role IN ('admin','super_admin'))
    AND public.admin_has_access_to_enterprise(enterprise_id) IS TRUE
    AND public.encheck_custom_role_id() IS NULL
    AND public.encheck_admin_channel_allowed() IS TRUE
    AND public.encheck_mfa_access_allowed() IS TRUE
  );

DROP POLICY IF EXISTS employee_retirement_tracking_authenticated_base ON public.employee_retirement_tracking;
CREATE POLICY employee_retirement_tracking_authenticated_base
  ON public.employee_retirement_tracking FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS employee_retirement_tracking_admin_access ON public.employee_retirement_tracking;
CREATE POLICY employee_retirement_tracking_admin_access
  ON public.employee_retirement_tracking AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    public.current_admin_id() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.admins a WHERE a.id=public.current_admin_id() AND a.is_active IS TRUE AND a.role IN ('admin','super_admin'))
    AND public.admin_has_access_to_enterprise(enterprise_id) IS TRUE
    AND public.encheck_custom_role_id() IS NULL
    AND public.encheck_admin_channel_allowed() IS TRUE
    AND public.encheck_mfa_access_allowed() IS TRUE
  )
  WITH CHECK (
    public.current_admin_id() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.admins a WHERE a.id=public.current_admin_id() AND a.is_active IS TRUE AND a.role IN ('admin','super_admin'))
    AND public.admin_has_access_to_enterprise(enterprise_id) IS TRUE
    AND public.encheck_custom_role_id() IS NULL
    AND public.encheck_admin_channel_allowed() IS TRUE
    AND public.encheck_mfa_access_allowed() IS TRUE
  );

CREATE OR REPLACE FUNCTION public.encheck_employee_retirement_reminder()
RETURNS TABLE (milestone_date date, next_reminder_date date)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  WITH self AS (
    SELECT e.id, e.date_of_birth, ent.country_code
    FROM public.get_current_employee() current_employee
    JOIN public.employees e ON e.id = current_employee.employee_id
    JOIN public.enterprises ent ON ent.id = e.enterprise_id
    LIMIT 1
  ), effective AS (
    SELECT s.*,
      (t.birth_date_verified_at IS NOT NULL AND t.verified_birth_date = s.date_of_birth) AS birth_verified,
      COALESCE(t.reminder_enabled, g.enabled, true) AS reminder_enabled,
      COALESCE(t.reminder_lead_months, g.lead_months, ARRAY[12,6,3]) AS lead_months,
      COALESCE(g.notify_employee, false) AS notify_employee
    FROM self s
    LEFT JOIN public.employee_retirement_tracking t ON t.employee_id = s.id
    LEFT JOIN public.enterprise_retirement_settings g ON g.enterprise_id = (
      SELECT e.enterprise_id FROM public.employees e WHERE e.id = s.id
    )
  ), due AS (
    SELECT (date_of_birth + interval '60 years')::date AS milestone,
      unnest(lead_months) AS lead_month
    FROM effective
    WHERE country_code = 'BJ' AND date_of_birth IS NOT NULL
      AND birth_verified AND reminder_enabled AND notify_employee
  )
  SELECT milestone,
    COALESCE(
      (SELECT min((milestone - make_interval(months => lead_month))::date)
       FROM due d WHERE (milestone - make_interval(months => lead_month))::date >= current_date),
      CASE WHEN milestone >= current_date THEN current_date ELSE NULL END
    )::date
  FROM (SELECT min(milestone) AS milestone, max(lead_month) AS max_lead FROM due) eligible
  WHERE milestone IS NOT NULL
    AND milestone <= current_date + make_interval(months => max_lead);
$function$;
REVOKE ALL ON FUNCTION public.encheck_employee_retirement_reminder() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.encheck_employee_retirement_reminder() TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
