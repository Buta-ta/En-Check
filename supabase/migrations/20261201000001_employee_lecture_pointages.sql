-- Le portail employé lit ses propres pointages avec sa session Supabase.
-- Sans politique permissive SELECT, la RLS ne renvoie aucune ligne : un
-- pointage existant ressemble alors à une absence de pointage.
-- get_current_employee vérifie l'utilisateur auth, le portail et l'activité.
-- L'entreprise doit aussi correspondre ; aucun droit d'écriture n'est ajouté.
DROP POLICY IF EXISTS encheck_employe_lit_ses_pointages ON public.attendances;
CREATE POLICY encheck_employe_lit_ses_pointages
  ON public.attendances FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.get_current_employee() AS employe
      WHERE employe.employee_id = attendances.employee_id
        AND employe.enterprise_id = attendances.enterprise_id
    )
  );
