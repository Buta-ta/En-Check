-- Qualification des éléments ponctuels sans changer leur montant ni calculer
-- de cotisations. Une ancienne ligne non qualifiée reste inconnue.
create function public.encheck_cnss_periodes_valides(p_periodes jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog as $$
declare p jsonb; d date; f date;
begin
  if p_periodes is null or jsonb_typeof(p_periodes) <> 'array' then return false; end if;
  if jsonb_array_length(p_periodes) = 0 then return false; end if;
  for p in select value from jsonb_array_elements(p_periodes) loop
    if jsonb_typeof(p) <> 'object' or coalesce(p->>'debut', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p->>'fin', '') !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
    begin
      d := (p->>'debut')::date; f := (p->>'fin')::date;
    exception when datetime_field_overflow or invalid_datetime_format then return false;
    end;
    if d > f then return false; end if;
  end loop;
  return true;
end;
$$;

alter table public.payroll_bonuses
  add column cnss_rubrique text,
  add column cnss_periodes_rappel jsonb,
  add constraint payroll_bonuses_cnss_rubrique_check
    check (cnss_rubrique is null or cnss_rubrique in ('brut', 'rappel', 'retraite', 'licenciement', 'autres')),
  add constraint payroll_bonuses_cnss_periodes_check
    check ((cnss_rubrique = 'rappel' and public.encheck_cnss_periodes_valides(cnss_periodes_rappel))
      or (cnss_rubrique is distinct from 'rappel' and cnss_periodes_rappel is null));

-- Une prime récurrente ne porte pas de période de rappel : celle-ci dépendrait
-- de chaque bulletin. Les anciens enregistrements restent non qualifiés.
alter table public.employee_allowances
  add column cnss_rubrique text,
  add constraint employee_allowances_cnss_rubrique_check
    check (cnss_rubrique is null or cnss_rubrique in ('brut', 'retraite', 'licenciement', 'autres'));
