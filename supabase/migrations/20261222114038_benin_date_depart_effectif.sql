-- Date réelle distincte de l'échéance contractuelle prévue. Aucun historique
-- n'est inventé à partir de contract_end_date ou du statut actif.
alter table public.employees
  add column if not exists date_depart_effectif date;

comment on column public.employees.date_depart_effectif is
  'Date de départ effectif renseignée depuis la fiche, distincte du terme contractuel prévu.';

-- La contrainte protège aussi les écritures qui ne passent pas par la modale.
alter table public.employees
  add constraint employees_date_depart_effectif_check
  check (date_depart_effectif is null or hire_date is null or date_depart_effectif >= hire_date);
