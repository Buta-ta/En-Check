-- Préparation autorisée pour une migration limitée aux exceptions datées.
-- Ne branche pas les lecteurs du planning, les pointages ni les heures supplémentaires.
begin;

create table public.encheck_horaire_exception_datee (
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  date_travail date not null,
  etat text not null check (etat in ('travail', 'repos')),
  horaire jsonb,
  revision integer not null check (revision > 0),
  modifie_par uuid not null references public.admins(id),
  modifie_le timestamptz not null default clock_timestamp(),
  primary key (enterprise_id, employee_id, date_travail),
  check ((etat = 'travail' and jsonb_typeof(horaire) = 'object') or (etat = 'repos' and horaire is null))
);
create index encheck_horaire_exception_datee_lecture_idx
  on public.encheck_horaire_exception_datee (enterprise_id, employee_id, date_travail);
alter table public.encheck_horaire_exception_datee enable row level security;
revoke all on public.encheck_horaire_exception_datee from public, anon, authenticated;

-- Renvoie explicitement chaque date de la plage, y compris les dates sans
-- exception : une réponse complète réussie distingue absence de ligne et erreur.
create function public.encheck_horaire_exception_datee_lire(
  p_enterprise uuid, p_employee uuid, p_du date, p_au date
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_n integer;
begin
  if p_enterprise is null or p_employee is null
    or public.current_admin_id() is null
    or public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true
    or not exists (select 1 from public.employees where id = p_employee and enterprise_id = p_enterprise) then
    raise exception 'Planning indisponible.' using errcode = '42501';
  end if;
  if p_du is null or p_au is null or not isfinite(p_du) or not isfinite(p_au)
    or p_au < p_du or p_au - p_du > 365 then
    raise exception 'Plage de dates invalide (maximum 366 jours).'
      using errcode = '22023';
  end if;

  select count(*) into v_n from public.encheck_horaire_exception_datee
    where enterprise_id = p_enterprise and employee_id = p_employee
      and date_travail between p_du and p_au;
  return jsonb_build_object(
    'du', p_du, 'au', p_au, 'complet', true,
    'jours', coalesce((
      select jsonb_agg(jsonb_build_object(
        'date', d.jour::date,
        'statut', case when e.date_travail is null then 'absent' else 'present' end,
        'revision', coalesce(e.revision, 0),
        'exception', case when e.date_travail is null then null else
          jsonb_build_object('etat', e.etat, 'horaire', e.horaire, 'modifie_le', e.modifie_le)
        end
      ) order by d.jour)
      from generate_series(p_du, p_au, interval '1 day') as d(jour)
      left join public.encheck_horaire_exception_datee e
        on e.enterprise_id = p_enterprise and e.employee_id = p_employee
        and e.date_travail = d.jour::date
    ), '[]'::jsonb),
    'nombre_exceptions', v_n
  );
end $$;

-- Écriture atomique avec contrôle optimiste par date. Chaque élément de
-- p_jours : date (YYYY-MM-DD), revision_attendue, etat (travail/repos), horaire
-- (pour travail : debut, fin, pause, et éventuellement pause_debut/pause_fin).
create function public.encheck_horaire_exception_datee_enregistrer(
  p_enterprise uuid, p_employee uuid, p_jours jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_admin uuid;
  v_fuseau text;
  v_jour jsonb;
  v_date date;
  v_etat text;
  v_horaire jsonb;
  v_revision_attendue integer;
  v_revision_actuelle integer;
  v_revision_nouvelle integer;
  v_debut time;
  v_fin time;
  v_pdebut time;
  v_pfin time;
  v_duree integer;
  v_avant_pause integer;
  v_pause integer;
  v_compte integer;
  v_resultat jsonb := '[]'::jsonb;
begin
  v_admin := public.current_admin_id();
  if p_enterprise is null or p_employee is null or v_admin is null
    or public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise, 'create') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise, 'update') is not true
    or not exists (select 1 from public.employees where id = p_employee and enterprise_id = p_enterprise and is_active is true) then
    raise exception 'Planning indisponible.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_jours) is distinct from 'array' then
    raise exception 'Sélection invalide : une liste de dates est requise.' using errcode = '22023';
  end if;
  v_compte := jsonb_array_length(p_jours);
  if v_compte < 1 or v_compte > 366 then
    raise exception 'Sélection invalide (1 à 366 dates requises).' using errcode = '22023';
  end if;
  select timezone into v_fuseau from public.enterprises
    where id = p_enterprise and module_planning is true;
  if v_fuseau is null or not exists (select 1 from pg_timezone_names where name = v_fuseau) then
    raise exception 'Fuseau ou module Planning indisponible.' using errcode = '22023';
  end if;

  -- Validation complète avant toute écriture ; la fonction est transactionnelle.
  for v_jour in select value from jsonb_array_elements(p_jours) loop
    if jsonb_typeof(v_jour) is distinct from 'object'
      or coalesce(v_jour->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
      or coalesce(v_jour->>'revision_attendue', '') !~ '^\d+$'
      or (v_jour->>'etat') not in ('travail', 'repos') then
      raise exception 'Exception datée invalide.' using errcode = '22023';
    end if;
    v_date := (v_jour->>'date')::date;
    v_etat := v_jour->>'etat';
    v_revision_attendue := (v_jour->>'revision_attendue')::integer;
    if v_revision_attendue < 0 or v_date <= (clock_timestamp() at time zone v_fuseau)::date then
      raise exception 'Les exceptions ne peuvent viser que des dates futures.' using errcode = '22023';
    end if;
    if v_etat = 'repos' then
      if v_jour->'horaire' is not null and v_jour->'horaire' <> 'null'::jsonb then
        raise exception 'Un repos ne peut contenir un horaire.' using errcode = '22023';
      end if;
    else
      v_horaire := v_jour->'horaire';
      if jsonb_typeof(v_horaire) is distinct from 'object'
        or coalesce(v_horaire->>'debut', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(v_horaire->>'fin', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or jsonb_typeof(v_horaire->'pause') is distinct from 'boolean' then
        raise exception 'Horaire incomplet.' using errcode = '22023';
      end if;
      v_debut := (v_horaire->>'debut')::time;
      v_fin := (v_horaire->>'fin')::time;
      v_duree := mod((extract(epoch from v_fin - v_debut)::integer + 86400), 86400);
      if v_duree = 0 then raise exception 'Début et fin doivent être différents.' using errcode = '22023'; end if;
      if (v_horaire->>'pause')::boolean then
        if coalesce(v_horaire->>'pause_debut', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or coalesce(v_horaire->>'pause_fin', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          raise exception 'Pause incomplète.' using errcode = '22023';
        end if;
        v_pdebut := (v_horaire->>'pause_debut')::time;
        v_pfin := (v_horaire->>'pause_fin')::time;
        v_avant_pause := mod((extract(epoch from v_pdebut - v_debut)::integer + 86400), 86400);
        v_pause := mod((extract(epoch from v_pfin - v_pdebut)::integer + 86400), 86400);
        if v_pause = 0 or v_avant_pause + v_pause > v_duree then
          raise exception 'La pause doit être comprise dans le service.' using errcode = '22023';
        end if;
      elsif v_horaire ? 'pause_debut' or v_horaire ? 'pause_fin' then
        raise exception 'Une pause désactivée ne doit pas contenir d’horaires.' using errcode = '22023';
      end if;
    end if;
  end loop;

  if (select count(distinct (value->>'date')) from jsonb_array_elements(p_jours)) <> jsonb_array_length(p_jours) then
    raise exception 'Une date ne peut apparaître qu’une fois.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:' || p_enterprise::text || ':' || p_employee::text, 0));

  -- Comparer chaque révision après verrouillage, avant de toucher la première ligne.
  for v_jour in select value from jsonb_array_elements(p_jours) loop
    v_date := (v_jour->>'date')::date;
    v_revision_attendue := (v_jour->>'revision_attendue')::integer;
    select revision into v_revision_actuelle from public.encheck_horaire_exception_datee
      where enterprise_id = p_enterprise and employee_id = p_employee and date_travail = v_date for update;
    if not found then v_revision_actuelle := 0; end if;
    if v_revision_actuelle <> v_revision_attendue then
      raise exception 'Une exception a changé ailleurs. Rechargez la période avant de réessayer.'
        using errcode = '40001';
    end if;
  end loop;

  for v_jour in select value from jsonb_array_elements(p_jours) order by value->>'date' loop
    v_date := (v_jour->>'date')::date;
    v_etat := v_jour->>'etat';
    v_horaire := case when v_etat = 'travail' then v_jour->'horaire' else null end;
    v_revision_attendue := (v_jour->>'revision_attendue')::integer;
    v_revision_nouvelle := v_revision_attendue + 1;
    insert into public.encheck_horaire_exception_datee
      (enterprise_id, employee_id, date_travail, etat, horaire, revision, modifie_par)
    values (p_enterprise, p_employee, v_date, v_etat, v_horaire, v_revision_nouvelle, v_admin)
    on conflict (enterprise_id, employee_id, date_travail) do update set
      etat = excluded.etat, horaire = excluded.horaire,
      revision = excluded.revision, modifie_par = excluded.modifie_par,
      modifie_le = clock_timestamp();
    v_resultat := v_resultat || jsonb_build_array(jsonb_build_object('date', v_date, 'revision', v_revision_nouvelle));
  end loop;
  return jsonb_build_object('enregistre', true, 'jours', v_resultat);
end $$;

revoke all on function public.encheck_horaire_exception_datee_lire(uuid, uuid, date, date) from public, anon;
revoke all on function public.encheck_horaire_exception_datee_enregistrer(uuid, uuid, jsonb) from public, anon;
grant execute on function public.encheck_horaire_exception_datee_lire(uuid, uuid, date, date) to authenticated;
grant execute on function public.encheck_horaire_exception_datee_enregistrer(uuid, uuid, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
