-- Préalable à toute nouvelle donnée de rémunération sur employees.
-- À valider avec les parcours employés, les administrateurs et leurs rôles
-- personnalisés avant application : ne modifie ni planning ni bulletins.
begin;

drop policy if exists "Allow public read access to employees" on public.employees;
drop policy if exists "Allow read access to active employees" on public.employees;

-- Les politiques restrictives encheck_custom_* restent inchangées : elles
-- doivent continuer à borner les administrateurs à rôle personnalisé, même
-- lorsqu'une autre politique permissive leur accorde l'accès à l'entreprise.

-- Le salarié peut mettre à jour les informations personnelles déjà autorisées,
-- mais pas sa rémunération ou son mode de paiement. Les colonnes ajoutées par
-- la migration suivante sont comparées par JSON, sans dépendance d'ordre DDL.
create function public.encheck_employees_remuneration_guard()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_champ text; v_autorise boolean;
begin
  if auth.uid() is null then return new; end if;
  foreach v_champ in array array['salaire_base','salary_type','hourly_rate','daily_rate','mode_paiement','payment_frequency','preferred_payment_day'] loop
    if to_jsonb(new)->v_champ is distinct from to_jsonb(old)->v_champ then
      if public.encheck_custom_role_id() is not null then
        v_autorise := public.encheck_custom_row_allowed('employees','update',to_jsonb(old))
          and public.encheck_custom_row_allowed('employees','update',to_jsonb(new));
      else
        v_autorise := public.current_admin_id() is not null
          and public.admin_has_access_to_enterprise(old.enterprise_id)
          and public.admin_has_access_to_enterprise(new.enterprise_id);
      end if;
      if v_autorise is not true then
        raise exception 'Modification de la rémunération non autorisée.' using errcode='42501';
      end if;
      exit;
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.encheck_employees_remuneration_guard() from public, anon, authenticated;
create trigger encheck_employees_remuneration_guard before update on public.employees
  for each row execute function public.encheck_employees_remuneration_guard();

notify pgrst, 'reload schema';
commit;
