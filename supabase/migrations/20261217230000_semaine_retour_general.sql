-- Rétablir l'horaire général sans effacer les décisions précédentes.
-- Aucun droit client ni activation d'entreprise n'est accordé ici.
begin;
create function public.encheck_semaine_reprendre_general(
  p_enterprise uuid, p_employee uuid, p_effet date, p_attendu bigint
) returns bigint language plpgsql volatile security definer
set search_path=pg_catalog,public as $$
begin
  if p_enterprise is null or p_employee is null or p_effet is null or not isfinite(p_effet)
     or public.current_admin_id() is null
     or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
     or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true
     or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true
     or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise) then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Transaction incompatible' using errcode='55000';
  end if;
  -- Utiliser le même ordre de verrouillage que l'écrivain des semaines.
  lock table public.encheck_semaine_prototype, public.encheck_modele_semaine_prototype in share row exclusive mode;
  if not exists(select 1 from public.encheck_semaine_prototype s
    where s.enterprise_id=p_enterprise and s.employee_id is null
      and s.mode='general' and s.effet_le<=p_effet) then
    raise exception 'Aucun horaire général à cette date' using errcode='22023';
  end if;
  return public.encheck_semaine_prototype_ecrire(p_enterprise,p_employee,p_effet,'semaine','herite',null,p_attendu,null);
end $$;
revoke all on function public.encheck_semaine_reprendre_general(uuid,uuid,date,bigint) from public,anon,authenticated;
commit;
