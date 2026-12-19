-- Le titre est un libellé d'affichage propre à une carte (employé + date).
-- Il ne modifie ni le modèle d'horaire, ni l'affectation récurrente, ni les heures.
begin;

create table if not exists public.encheck_planning_titres_cartes (
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  date_travail date not null,
  titre text not null,
  modifie_par uuid not null references public.admins(id),
  modifie_le timestamptz not null default clock_timestamp(),
  primary key (enterprise_id, employee_id, date_travail),
  constraint encheck_planning_titres_cartes_titre_valide check (
    char_length(titre) between 1 and 60
    and titre = btrim(titre, E' \t\n\r\f')
    and titre !~ E'[\r\n]'
  )
);

comment on table public.encheck_planning_titres_cartes is
  'Libellé visible propre à une carte Planning, sans effet sur les horaires ni les calculs.';
comment on column public.encheck_planning_titres_cartes.titre is
  'Titre personnalisé de la carte pour cet employé et cette date (1 à 60 caractères).';
create index if not exists encheck_planning_titres_cartes_lecture_idx
  on public.encheck_planning_titres_cartes(enterprise_id, date_travail, employee_id);

alter table public.encheck_planning_titres_cartes enable row level security;
revoke all on public.encheck_planning_titres_cartes from public, anon, authenticated;

create function public.encheck_planning_titres_cartes_lire(
  p_enterprise uuid,
  p_employees uuid[],
  p_du date,
  p_au date
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_employees uuid[];
  v_nombre_distinct integer;
  v_titres jsonb;
begin
  if p_enterprise is null or p_employees is null or cardinality(p_employees) < 1
    or cardinality(p_employees) > 500 or public.current_admin_id() is null
    or public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true then
    raise exception 'Titres des cartes indisponibles.' using errcode = '42501';
  end if;
  if coalesce(array_ndims(p_employees), 1) <> 1 or array_position(p_employees, null) is not null then
    raise exception 'Liste de collaborateurs invalide.' using errcode = '22023';
  end if;
  if p_du is null or p_au is null or not isfinite(p_du) or not isfinite(p_au)
    or p_au < p_du or p_au - p_du > 365 then
    raise exception 'Plage de dates invalide (maximum 366 jours).' using errcode = '22023';
  end if;
  if exists(select 1 from unnest(p_employees) as entree(id) where id is null) then
    raise exception 'Liste de collaborateurs invalide.' using errcode = '22023';
  end if;
  select count(distinct id)::integer into v_nombre_distinct
    from unnest(p_employees) as entree(id);
  if v_nombre_distinct <> cardinality(p_employees) then
    raise exception 'Un collaborateur ne peut apparaître qu’une fois.' using errcode = '22023';
  end if;
  select array_agg(id order by id) into v_employees
    from unnest(p_employees) as entree(id);
  if exists(
    select 1 from unnest(v_employees) as entree(id)
    left join public.employees e on e.id = entree.id
      and e.enterprise_id = p_enterprise and e.is_active is true
    where e.id is null
  ) then
    raise exception 'Un collaborateur n’appartient pas à cette entreprise ou n’est plus actif.'
      using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'employee_id', t.employee_id, 'date', t.date_travail, 'titre', t.titre
  ) order by t.employee_id, t.date_travail), '[]'::jsonb)
  into v_titres
  from public.encheck_planning_titres_cartes t
  where t.enterprise_id = p_enterprise
    and t.employee_id = any(v_employees)
    and t.date_travail between p_du and p_au;

  return jsonb_build_object(
    'entreprise_id', p_enterprise, 'employees', to_jsonb(v_employees),
    'du', p_du, 'au', p_au, 'complet', true, 'titres', v_titres
  );
end $$;

create function public.encheck_planning_titre_carte_enregistrer(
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
    char_length(btrim(p_titre, E' \t\n\r\f')) > 60
    or p_titre ~ E'[\r\n]'
  ) then
    raise exception 'Le titre ne peut pas dépasser 60 caractères et doit tenir sur une ligne.' using errcode = '22023';
  end if;
  v_titre := nullif(btrim(p_titre, E' \t\n\r\f'), '');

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

revoke all on function public.encheck_planning_titres_cartes_lire(uuid, uuid[], date, date)
  from public, anon, authenticated;
revoke all on function public.encheck_planning_titre_carte_enregistrer(uuid, uuid, date, text)
  from public, anon, authenticated;
grant execute on function public.encheck_planning_titres_cartes_lire(uuid, uuid[], date, date)
  to authenticated;
grant execute on function public.encheck_planning_titre_carte_enregistrer(uuid, uuid, date, text)
  to authenticated;
notify pgrst, 'reload schema';
commit;
