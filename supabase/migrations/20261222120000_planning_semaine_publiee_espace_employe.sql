-- Publication hebdomadaire du calendrier vers l'espace « Mes horaires ».
-- Le snapshot conserve les horaires affichés jour par jour, sans réduire une
-- semaine à un modèle récurrent et sans enregistrer l'identité d'un modèle.
begin;

do $$
begin
  if to_regclass('public.encheck_planning_confirmations') is null
    or to_regclass('public.encheck_planning_confirmation_historique') is null
    or to_regprocedure('public.encheck_planning_confirmation_invalider(uuid,uuid,date,date,text)') is null
    or to_regprocedure('public.encheck_planning_plage_protegee(uuid,uuid,date,date)') is null
    or to_regprocedure('public.get_current_employee()') is null then
    raise exception 'Les primitives de confirmation/protection Planning et d’identité employé doivent être installées avant la publication hebdomadaire.';
  end if;
end $$;

create table if not exists public.encheck_planning_semaine_publiee (
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  period_start date not null,
  period_end date not null,
  revision integer not null check (revision > 0),
  jours jsonb not null check (jsonb_typeof(jours) = 'array' and jsonb_array_length(jours) = 7),
  publie_par uuid not null references public.admins(id),
  publie_le timestamptz not null default clock_timestamp(),
  primary key (enterprise_id, employee_id, period_start, period_end),
  check (isfinite(period_start) and isfinite(period_end)
    and extract(isodow from period_start) = 1 and period_end = period_start + 6)
);
create index if not exists encheck_planning_semaine_publiee_lecture_idx
  on public.encheck_planning_semaine_publiee (enterprise_id, employee_id, period_start, period_end);

-- Historique append-only : une republication remplace l'instantané courant,
-- mais conserve ce qui avait été envoyé auparavant.
create table if not exists public.encheck_planning_semaine_publiee_historique (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  period_start date not null,
  period_end date not null,
  revision integer not null check (revision > 0),
  jours jsonb not null check (jsonb_typeof(jours) = 'array' and jsonb_array_length(jours) = 7),
  publie_par uuid not null references public.admins(id),
  publie_le timestamptz not null default clock_timestamp(),
  unique (enterprise_id, employee_id, period_start, period_end, revision),
  check (isfinite(period_start) and isfinite(period_end)
    and extract(isodow from period_start) = 1 and period_end = period_start + 6)
);

alter table public.encheck_planning_semaine_publiee enable row level security;
alter table public.encheck_planning_semaine_publiee_historique enable row level security;
revoke all on public.encheck_planning_semaine_publiee,
  public.encheck_planning_semaine_publiee_historique from public, anon, authenticated;
revoke all on sequence public.encheck_planning_semaine_publiee_historique_id_seq from public, anon, authenticated;

create or replace function public.encheck_planning_semaine_publiee_historique_immuable()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  raise exception 'L’historique des publications Planning est immuable.' using errcode = '55000';
end $$;
revoke all on function public.encheck_planning_semaine_publiee_historique_immuable() from public, anon, authenticated;
drop trigger if exists encheck_planning_semaine_publiee_historique_immuable_trg
  on public.encheck_planning_semaine_publiee_historique;
create trigger encheck_planning_semaine_publiee_historique_immuable_trg
  before update or delete on public.encheck_planning_semaine_publiee_historique
  for each row execute function public.encheck_planning_semaine_publiee_historique_immuable();

create or replace function public.encheck_planning_semaine_publier_v1(
  p_du date, p_au date, p_plannings jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_admin uuid;
  v_role text;
  v_plan jsonb;
  v_jour jsonb;
  v_ent uuid;
  v_emp uuid;
  v_dates jsonb;
  v_date date;
  v_etat text;
  v_debut time;
  v_fin time;
  v_pause_debut time;
  v_pause_fin time;
  v_pause boolean;
  v_duree integer;
  v_avant_pause integer;
  v_duree_pause integer;
  v_total integer;
  v_revision integer;
  v_publie_le timestamptz;
  v_confirmation uuid;
  v_publications jsonb := '[]'::jsonb;
begin
  v_admin := public.current_admin_id();
  select a.role into v_role from public.admins a where a.id = v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin', 'super_admin', 'manager')
    or public.encheck_custom_role_id() is not null then
    raise exception 'Accès Planning non autorisé.' using errcode = '42501';
  end if;
  if p_du is null or p_au is null or not isfinite(p_du) or not isfinite(p_au)
    or extract(isodow from p_du) <> 1 or p_au <> p_du + 6 then
    raise exception 'La publication doit porter sur une semaine complète du lundi au dimanche.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_plannings) is distinct from 'array' then
    raise exception 'La publication doit contenir la liste des collaborateurs et de leurs journées.' using errcode = '22023';
  end if;
  v_total := jsonb_array_length(p_plannings);
  if v_total < 1 or v_total > 2000 then
    raise exception 'La publication doit contenir de 1 à 2000 collaborateurs.' using errcode = '22023';
  end if;
  if (select count(distinct (x.value->>'enterprise_id') || ':' || (x.value->>'employee_id'))
      from jsonb_array_elements(p_plannings) x(value)) <> v_total then
    raise exception 'Un collaborateur ne peut apparaître qu’une fois dans la publication.' using errcode = '22023';
  end if;

  -- Première passe : périmètre, permissions et contenu complet. Aucune écriture
  -- n'a lieu avant la fin de cette validation pour tous les collaborateurs.
  for v_plan in select value from jsonb_array_elements(p_plannings) loop
    if jsonb_typeof(v_plan) is distinct from 'object'
      or coalesce(v_plan->>'enterprise_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(v_plan->>'employee_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Collaborateur invalide dans la publication.' using errcode = '22023';
    end if;
    if jsonb_typeof(v_plan->'jours') is distinct from 'array' then
      raise exception 'Publication incomplète : la liste des journées est invalide.' using errcode = '22023';
    end if;
    if jsonb_array_length(v_plan->'jours') <> 7 then
      raise exception 'Publication incomplète : sept journées sont requises.' using errcode = '22023';
    end if;
    v_ent := (v_plan->>'enterprise_id')::uuid;
    v_emp := (v_plan->>'employee_id')::uuid;
    if public.encheck_fiche_planning_autorise(v_ent, 'read') is not true
      or public.encheck_fiche_planning_autorise(v_ent, 'create') is not true
      or public.encheck_fiche_planning_autorise(v_ent, 'update') is not true
      or (v_role = 'manager' and public.encheck_planning_manager_cible_autorise(v_ent, v_emp) is not true)
      or not exists (
        select 1 from public.employees e
        join public.enterprises ent on ent.id = e.enterprise_id
        where e.id = v_emp and e.enterprise_id = v_ent and e.is_active is true
          and ent.module_planning is true
      ) then
      raise exception 'Publication Planning indisponible pour un collaborateur du périmètre.' using errcode = '42501';
    end if;

    v_dates := v_plan->'jours';
    if (select count(distinct x.value->>'date') from jsonb_array_elements(v_dates) x(value)) <> 7
      or exists (
        select 1 from generate_series(0, 6) n(i)
        where not exists (
          select 1 from jsonb_array_elements(v_dates) x(value)
          where x.value->>'date' = (p_du + n.i)::text
        )
      ) then
      raise exception 'La publication doit contenir exactement les sept dates de la semaine.' using errcode = '22023';
    end if;

    for v_jour in select value from jsonb_array_elements(v_dates) loop
      if jsonb_typeof(v_jour) is distinct from 'object'
        or coalesce(v_jour->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
        or coalesce(v_jour->>'etat', '') not in ('travail', 'repos', 'absence', 'conge', 'ferie', 'pause', 'sans_horaire') then
        raise exception 'Une journée de la publication est invalide.' using errcode = '22023';
      end if;
      v_date := (v_jour->>'date')::date;
      if v_date < p_du or v_date > p_au then
        raise exception 'Une journée est hors de la semaine publiée.' using errcode = '22023';
      end if;
      v_etat := v_jour->>'etat';
      if v_etat in ('travail', 'pause') then
        if coalesce(v_jour->>'debut', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or coalesce(v_jour->>'fin', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          raise exception 'Une journée contient des heures invalides.' using errcode = '22023';
        end if;
        v_debut := (v_jour->>'debut')::time;
        v_fin := (v_jour->>'fin')::time;
        v_duree := mod((extract(epoch from v_fin - v_debut)::integer + 86400), 86400);
        if v_duree = 0 then raise exception 'Le début et la fin doivent être différents.' using errcode = '22023'; end if;
        if v_etat = 'travail' then
          if jsonb_typeof(v_jour->'pause') is distinct from 'boolean' then
            raise exception 'L’état de la pause est incomplet.' using errcode = '22023';
          end if;
          v_pause := (v_jour->>'pause')::boolean;
          if v_pause then
            if coalesce(v_jour->>'pause_debut', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
              or coalesce(v_jour->>'pause_fin', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
              raise exception 'Une pause est incomplète.' using errcode = '22023';
            end if;
            v_pause_debut := (v_jour->>'pause_debut')::time;
            v_pause_fin := (v_jour->>'pause_fin')::time;
            v_avant_pause := mod((extract(epoch from v_pause_debut - v_debut)::integer + 86400), 86400);
            v_duree_pause := mod((extract(epoch from v_pause_fin - v_pause_debut)::integer + 86400), 86400);
            if v_duree_pause = 0 or v_avant_pause + v_duree_pause > v_duree then
              raise exception 'La pause doit être comprise dans le service.' using errcode = '22023';
            end if;
          elsif (v_jour ? 'pause_debut' and v_jour->'pause_debut' <> 'null'::jsonb)
            or (v_jour ? 'pause_fin' and v_jour->'pause_fin' <> 'null'::jsonb) then
            raise exception 'Une pause désactivée ne doit pas contenir d’horaires.' using errcode = '22023';
          end if;
        elsif (v_jour ? 'pause' and v_jour->'pause' <> 'null'::jsonb)
          or (v_jour ? 'pause_debut' and v_jour->'pause_debut' <> 'null'::jsonb)
          or (v_jour ? 'pause_fin' and v_jour->'pause_fin' <> 'null'::jsonb) then
          raise exception 'Une case Pause ne peut pas contenir une seconde pause.' using errcode = '22023';
        end if;
      elsif (v_jour ? 'debut' and v_jour->'debut' <> 'null'::jsonb)
        or (v_jour ? 'fin' and v_jour->'fin' <> 'null'::jsonb)
        or (v_jour ? 'pause' and v_jour->'pause' <> 'null'::jsonb)
        or (v_jour ? 'pause_debut' and v_jour->'pause_debut' <> 'null'::jsonb)
        or (v_jour ? 'pause_fin' and v_jour->'pause_fin' <> 'null'::jsonb) then
        raise exception 'Une journée sans service ne doit pas contenir d’heures.' using errcode = '22023';
      end if;
      if (v_jour ? 'titre' and jsonb_typeof(v_jour->'titre') not in ('string', 'null'))
        or length(coalesce(v_jour->>'titre', '')) > 80
        or (v_jour ? 'ferie' and jsonb_typeof(v_jour->'ferie') not in ('string', 'null'))
        or length(coalesce(v_jour->>'ferie', '')) > 80 then
        raise exception 'Le libellé de la journée est invalide.' using errcode = '22023';
      end if;
    end loop;
  end loop;

  -- Les écritures concurrentes d'horaires et les protections Paie prennent les
  -- mêmes verrous. L'ordre stable évite les interblocages entre publications.
  for v_plan in
    select value from jsonb_array_elements(p_plannings)
    order by value->>'enterprise_id', value->>'employee_id'
  loop
    v_ent := (v_plan->>'enterprise_id')::uuid;
    v_emp := (v_plan->>'employee_id')::uuid;
    perform pg_advisory_xact_lock(hashtextextended('horaire-exception:' || v_ent::text || ':' || v_emp::text, 0));
  end loop;
  for v_plan in select value from jsonb_array_elements(p_plannings) loop
    v_ent := (v_plan->>'enterprise_id')::uuid;
    v_emp := (v_plan->>'employee_id')::uuid;
    if public.encheck_planning_plage_protegee(v_ent, v_emp, p_du, p_au) then
      raise exception 'La semaine d’un collaborateur est protégée par la Paie. Aucune publication n’a été effectuée.' using errcode = '55000';
    end if;
  end loop;

  -- Transaction unique pour tous les employés et entreprises de l'écran : si
  -- une ligne échoue, aucun espace employé ne reçoit une publication partielle.
  for v_plan in
    select value from jsonb_array_elements(p_plannings)
    order by value->>'enterprise_id', value->>'employee_id'
  loop
    v_ent := (v_plan->>'enterprise_id')::uuid;
    v_emp := (v_plan->>'employee_id')::uuid;
    perform public.encheck_planning_confirmation_invalider(v_ent, v_emp, p_du, p_au, 'Planning republié');

    insert into public.encheck_planning_semaine_publiee
      (enterprise_id, employee_id, period_start, period_end, revision, jours, publie_par, publie_le)
    values (v_ent, v_emp, p_du, p_au, 1, v_plan->'jours', v_admin, clock_timestamp())
    on conflict (enterprise_id, employee_id, period_start, period_end) do update set
      revision = public.encheck_planning_semaine_publiee.revision + 1,
      jours = excluded.jours,
      publie_par = excluded.publie_par,
      publie_le = excluded.publie_le
    returning revision, publie_le into v_revision, v_publie_le;

    insert into public.encheck_planning_semaine_publiee_historique
      (enterprise_id, employee_id, period_start, period_end, revision, jours, publie_par, publie_le)
    values (v_ent, v_emp, p_du, p_au, v_revision, v_plan->'jours', v_admin, v_publie_le);

    v_confirmation := gen_random_uuid();
    insert into public.encheck_planning_confirmations
      (enterprise_id, employee_id, period_start, period_end, confirmation_id, confirme_par, confirme_le)
    values (v_ent, v_emp, p_du, p_au, v_confirmation, v_admin, v_publie_le)
    on conflict (enterprise_id, employee_id, period_start, period_end) do update set
      confirmation_id = excluded.confirmation_id,
      confirme_par = excluded.confirme_par,
      confirme_le = excluded.confirme_le;
    insert into public.encheck_planning_confirmation_historique
      (enterprise_id, employee_id, period_start, period_end, confirmation_id, action, acteur)
    values (v_ent, v_emp, p_du, p_au, v_confirmation, 'confirmer', v_admin);

    v_publications := v_publications || jsonb_build_array(jsonb_build_object(
      'enterprise_id', v_ent, 'employee_id', v_emp, 'revision', v_revision, 'publie_le', v_publie_le
    ));
  end loop;

  return jsonb_build_object('enregistre', true, 'complet', true, 'du', p_du, 'au', p_au,
    'nombre_employes', v_total, 'publications', v_publications);
end $$;

-- Le salarié ne fournit aucun employee_id : get_current_employee() déduit son
-- identité du jeton Supabase et impose le périmètre de son compte.
create or replace function public.encheck_employee_planning_publications_lire(
  p_du date, p_au date
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_emp uuid;
  v_ent uuid;
  v_jours jsonb;
begin
  select e.employee_id, e.enterprise_id into v_emp, v_ent
  from public.get_current_employee() e limit 1;
  if v_emp is null or v_ent is null then
    raise exception 'Espace employé indisponible.' using errcode = '42501';
  end if;
  if p_du is null or p_au is null or not isfinite(p_du) or not isfinite(p_au)
    or p_au < p_du or p_au - p_du > 62 then
    raise exception 'Plage de lecture invalide (maximum 63 jours).' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'date', (j.value->>'date')::date,
    'etat', j.value->>'etat',
    'debut', j.value->'debut',
    'fin', j.value->'fin',
    'pause', j.value->'pause',
    'pause_debut', j.value->'pause_debut',
    'pause_fin', j.value->'pause_fin',
    'titre', j.value->'titre',
    'ferie', j.value->'ferie',
    'revision', p.revision,
    'publie_le', p.publie_le
  ) order by (j.value->>'date')::date), '[]'::jsonb)
  into v_jours
  -- Le snapshot reste le dernier planning publié même si une affectation
  -- récurrente est ensuite modifiée et invalide la confirmation de source.
  from public.encheck_planning_semaine_publiee p
  cross join lateral jsonb_array_elements(p.jours) j(value)
  where p.enterprise_id = v_ent and p.employee_id = v_emp
    and p.period_start <= p_au and p.period_end >= p_du
    and (j.value->>'date')::date between p_du and p_au;

  return jsonb_build_object('complet', true, 'du', p_du, 'au', p_au, 'jours', v_jours);
end $$;

revoke all on function public.encheck_planning_semaine_publier_v1(date, date, jsonb),
  public.encheck_employee_planning_publications_lire(date, date) from public, anon, authenticated;
grant execute on function public.encheck_planning_semaine_publier_v1(date, date, jsonb),
  public.encheck_employee_planning_publications_lire(date, date) to authenticated;
notify pgrst, 'reload schema';
commit;
