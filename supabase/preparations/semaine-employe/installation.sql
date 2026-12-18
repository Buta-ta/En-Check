-- Installation manuelle séparée : accord explicite requis avant production.
-- Brouillons isolés, sans incidence sur le planning ni les calculs existants.
begin;

create table public.encheck_semaine_employe_brouillon (
  employee_id uuid primary key references public.employees(id),
  enterprise_id uuid not null references public.enterprises(id),
  jours jsonb not null,
  revision integer not null default 1 check (revision > 0),
  modifie_le timestamptz not null default now()
);
alter table public.encheck_semaine_employe_brouillon enable row level security;
revoke all on public.encheck_semaine_employe_brouillon from public, anon, authenticated;

create function public.encheck_semaine_employe_lire(p_enterprise uuid, p_employee uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_ligne public.encheck_semaine_employe_brouillon%rowtype;
begin
  if public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true
    or not exists (select 1 from public.employees where id = p_employee and enterprise_id = p_enterprise) then
    raise exception 'Semaine employé indisponible.' using errcode = '42501';
  end if;
  select * into v_ligne from public.encheck_semaine_employe_brouillon where employee_id = p_employee;
  if not found then return jsonb_build_object('jours', null, 'revision', 0); end if;
  if v_ligne.enterprise_id <> p_enterprise then
    raise exception 'La configuration de cet employé appartient à une autre entreprise.' using errcode = '42501';
  end if;
  return jsonb_build_object('jours', v_ligne.jours, 'revision', v_ligne.revision);
end $$;

create function public.encheck_semaine_employe_enregistrer(p_enterprise uuid, p_employee uuid, p_jours jsonb, p_revision integer)
returns integer language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_ligne public.encheck_semaine_employe_brouillon%rowtype;
  v_jour jsonb; v_i integer; v_debut time; v_fin time; v_pdebut time; v_pfin time;
  v_duree integer; v_avant_pause integer; v_pause integer; v_existe boolean;
begin
  if public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true
    or not exists (select 1 from public.employees where id = p_employee and enterprise_id = p_enterprise) then
    raise exception 'Semaine employé indisponible.' using errcode = '42501';
  end if;
  if p_revision is null or p_revision < 0 or jsonb_typeof(p_jours) is distinct from 'array' then
    raise exception 'Semaine invalide.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_jours) <> 7 then raise exception 'Sept jours sont nécessaires.' using errcode = '22023'; end if;
  for v_i in 0..6 loop
    v_jour := p_jours->v_i;
    if jsonb_typeof(v_jour) is distinct from 'object'
      or (v_jour->>'jour') is distinct from (v_i + 1)::text
      or (v_jour->>'etat') not in ('indefini', 'entreprise', 'repos', 'travail')
      or v_jour->>'etat' is null then
      raise exception 'Jour invalide.' using errcode = '22023';
    end if;
    if v_jour->>'etat' = 'travail' then
      if coalesce(v_jour->>'debut', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(v_jour->>'fin', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or jsonb_typeof(v_jour->'pause') is distinct from 'boolean' then
        raise exception 'Horaire incomplet.' using errcode = '22023';
      end if;
      v_debut := (v_jour->>'debut')::time; v_fin := (v_jour->>'fin')::time;
      v_duree := mod((extract(epoch from v_fin - v_debut)::integer + 86400), 86400);
      if v_duree = 0 then raise exception 'Début et fin doivent être différents.' using errcode = '22023'; end if;
      if (v_jour->>'pause')::boolean then
        if coalesce(v_jour->>'pause_debut', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or coalesce(v_jour->>'pause_fin', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          raise exception 'Pause incomplète.' using errcode = '22023';
        end if;
        v_pdebut := (v_jour->>'pause_debut')::time; v_pfin := (v_jour->>'pause_fin')::time;
        v_avant_pause := mod((extract(epoch from v_pdebut - v_debut)::integer + 86400), 86400);
        v_pause := mod((extract(epoch from v_pfin - v_pdebut)::integer + 86400), 86400);
        if v_pause = 0 or v_avant_pause + v_pause > v_duree then
          raise exception 'La pause doit être comprise dans le service.' using errcode = '22023';
        end if;
      end if;
    end if;
  end loop;
  perform pg_advisory_xact_lock(hashtextextended('semaine-employe:' || p_employee::text, 0));
  -- Un transfert éventuel ne doit pas permettre de sauvegarder dans la mauvaise entreprise.
  perform 1 from public.employees where id = p_employee and enterprise_id = p_enterprise for share;
  if not found then raise exception 'Semaine employé indisponible.' using errcode = '42501'; end if;
  select * into v_ligne from public.encheck_semaine_employe_brouillon where employee_id = p_employee for update;
  v_existe := found;
  if v_existe and v_ligne.enterprise_id <> p_enterprise then
    raise exception 'La configuration de cet employé appartient à une autre entreprise.' using errcode = '42501';
  end if;
  if public.encheck_fiche_planning_autorise(p_enterprise, case when v_existe then 'update' else 'create' end) is not true then
    raise exception 'Modification non autorisée.' using errcode = '42501';
  end if;
  if (case when v_existe then v_ligne.revision else 0 end) <> p_revision then
    raise exception 'Cette semaine a été modifiée ailleurs. Fermez puis rouvrez le formulaire.' using errcode = '40001';
  end if;
  insert into public.encheck_semaine_employe_brouillon(employee_id, enterprise_id, jours, revision)
    values (p_employee, p_enterprise, p_jours, 1)
    on conflict (employee_id) do update set jours = excluded.jours,
      revision = public.encheck_semaine_employe_brouillon.revision + 1, modifie_le = now()
    returning revision into v_i;
  return v_i;
end $$;

revoke all on function public.encheck_semaine_employe_lire(uuid,uuid) from public, anon;
revoke all on function public.encheck_semaine_employe_enregistrer(uuid,uuid,jsonb,integer) from public, anon;
grant execute on function public.encheck_semaine_employe_lire(uuid,uuid) to authenticated;
grant execute on function public.encheck_semaine_employe_enregistrer(uuid,uuid,jsonb,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
