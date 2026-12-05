-- Les employés ne doivent pas pouvoir écrire leur solde ni lire tous les
-- paramètres de paie. Cette lecture ne révèle que les quatre paramètres de
-- congés de leur propre entreprise, à partir de la session authentifiée.
CREATE OR REPLACE FUNCTION public.encheck_employee_leave_config()
RETURNS TABLE (
  employee_id uuid,
  enterprise_id uuid,
  leave_days_per_month numeric,
  annual_leave_cap integer,
  leave_carry_over boolean,
  leave_reference_date text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT e.employee_id, e.enterprise_id, p.leave_days_per_month,
         p.annual_leave_cap, p.leave_carry_over, p.leave_reference_date
  FROM public.get_current_employee() AS e
  LEFT JOIN public.payroll_settings AS p ON p.enterprise_id = e.enterprise_id
  WHERE public.encheck_admin_channel_allowed()
    AND public.encheck_mfa_access_allowed();
$$;

REVOKE ALL ON FUNCTION public.encheck_employee_leave_config() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.encheck_employee_leave_config() TO authenticated;
