-- Utiliser des caractères explicites pour éviter toute ambiguïté d'échappement
-- entre les runners SQL, tout en gardant les titres sur une seule ligne.
begin;

alter table public.encheck_planning_titres_cartes
  drop constraint encheck_planning_titres_cartes_titre_valide;
alter table public.encheck_planning_titres_cartes
  add constraint encheck_planning_titres_cartes_titre_valide check (
    char_length(titre) between 1 and 60
    and titre = btrim(titre, ' ' || chr(9) || chr(10) || chr(13) || chr(12))
    and position(chr(10) in titre) = 0
    and position(chr(13) in titre) = 0
  );

create or replace function public.encheck_planning_titre_carte_enregistrer(
  p_enterprise uuid,
  p_employee uuid,
  p_jour date,
  p_titre text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_admin uuid;
  v_role text;
  v_titre text;
begin
  v_admin := public.current_admin_id();
  select a.role into v_role from public.admins a
    where a.id = v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin', 'super_admin', 'manager')
    or public.encheck_custom_role_id() is not null
    or p_enterprise is null or p_employee is null
    or public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise, 'create') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise, 'update') is not true
    or not exists(select 1 from public.employees e
      where e.id = p_employee and e.enterprise_id = p_enterprise and e.is_active is true) then
    raise exception 'Modification du titre non autorisée.' using errcode = '42501';
  end if;
  if v_role = 'manager' and not (
    exists(select 1 from public.admins a
      where a.id = v_admin and a.role = 'manager' and a.is_active is true and a.user_id = auth.uid())
    and (select count(*) = 1 from public.employees m
      where m.user_id = auth.uid() and m.enterprise_id = p_enterprise and m.is_active is true)
    and exists(select 1 from public.employees m join public.employees cible
      on cible.manager_employee_id = m.id and cible.enterprise_id = m.enterprise_id
      where m.user_id = auth.uid() and m.enterprise_id = p_enterprise and m.is_active is true
        and cible.id = p_employee and cible.is_active is true)
  ) then
    raise exception 'Ce salarié ne relève pas de votre périmètre direct.' using errcode = '42501';
  end if;
  if p_jour is null or not isfinite(p_jour) then
    raise exception 'Date invalide.' using errcode = '22023';
  end if;
  if p_titre is not null and (
    char_length(btrim(p_titre, ' ' || chr(9) || chr(10) || chr(13) || chr(12))) > 60
    or position(chr(10) in p_titre) > 0
    or position(chr(13) in p_titre) > 0
  ) then
    raise exception 'Le titre ne peut pas dépasser 60 caractères et doit tenir sur une ligne.' using errcode = '22023';
  end if;
  v_titre := nullif(btrim(p_titre, ' ' || chr(9) || chr(10) || chr(13) || chr(12)), '');

  -- Un titre n'est qu'une information d'affichage : il reste modifiable sans
  -- ouvrir le parcours de correction des heures et sans toucher aux bulletins.
  perform pg_advisory_xact_lock(hashtextextended(
    'planning-titre-carte:' || p_enterprise::text || ':' || p_employee::text || ':' || p_jour::text, 0));

  if v_titre is null then
    delete from public.encheck_planning_titres_cartes
      where enterprise_id = p_enterprise and employee_id = p_employee and date_travail = p_jour;
  else
    insert into public.encheck_planning_titres_cartes
      (enterprise_id, employee_id, date_travail, titre, modifie_par, modifie_le)
    values (p_enterprise, p_employee, p_jour, v_titre, v_admin, clock_timestamp())
    on conflict (enterprise_id, employee_id, date_travail) do update set
      titre = excluded.titre,
      modifie_par = excluded.modifie_par,
      modifie_le = excluded.modifie_le;
  end if;

  return jsonb_build_object(
    'enregistre', true, 'entreprise_id', p_enterprise,
    'employee_id', p_employee, 'jour', p_jour, 'titre', v_titre
  );
end $$;

notify pgrst, 'reload schema';
commit;
