-- Planning daté exploitable : réglage rétroactif, exception à une date,
-- historique métier et verrou salarié/période partagé avec les écritures paie.
-- Aucun recalcul de bulletin établi n'est déclenché par ces fonctions.
begin;

create table if not exists public.encheck_planning_regles (
  enterprise_id uuid primary key references public.enterprises(id) on delete cascade,
  delai_jours integer not null check (delai_jours in (7,30)),
  revision integer not null check (revision > 0),
  modifie_par uuid not null references public.admins(id),
  modifie_le timestamptz not null default clock_timestamp()
);
create table if not exists public.encheck_planning_regles_historique (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id),
  acteur uuid not null references public.admins(id),
  delai_avant integer not null check (delai_avant in (7,30)),
  delai_apres integer not null check (delai_apres in (7,30)),
  revision integer not null,
  modifie_le timestamptz not null default clock_timestamp()
);
create table if not exists public.encheck_planning_exception_historique (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  jour date not null,
  acteur uuid not null references public.admins(id),
  motif text,
  avant jsonb,
  apres jsonb not null,
  bulletin_protege boolean not null default false,
  modifie_le timestamptz not null default clock_timestamp()
);
create index if not exists encheck_planning_exception_historique_date_idx
  on public.encheck_planning_exception_historique(enterprise_id,employee_id,jour,modifie_le desc);

create table if not exists public.encheck_planning_bulletin_periodes (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null,
  employee_id uuid not null,
  period_start date not null,
  period_end date not null,
  source_type text not null check (source_type in ('bulletin','archive','etablissement')),
  source_id text not null,
  protege_le timestamptz not null default clock_timestamp(),
  constraint encheck_planning_bulletin_periodes_valides check (
    isfinite(period_start) and isfinite(period_end) and period_start <= period_end
  ),
  constraint encheck_planning_bulletin_periodes_unique unique
    (enterprise_id,employee_id,period_start,period_end,source_type,source_id)
);
create index if not exists encheck_planning_bulletin_periodes_date_idx
  on public.encheck_planning_bulletin_periodes(enterprise_id,employee_id,period_start,period_end);

-- L'établissement est un événement distinct de l'aperçu local et de la remise
-- au salarié. Sa photographie est conservée sans mutation; la remise, si elle
-- survient, est un événement append-only séparé. Aucune lecture directe n'est
-- accordée aux clients : les RPC Paie vérifient l'identité et l'entreprise.
create table if not exists public.encheck_paie_bulletins_etablis (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  period_start date not null,
  period_end date not null,
  photographie jsonb not null check (jsonb_typeof(photographie) = 'object'),
  etabli_par uuid not null references public.admins(id),
  etabli_le timestamptz not null default clock_timestamp(),
  constraint encheck_paie_bulletins_etablis_periode_valide check (
    isfinite(period_start) and isfinite(period_end) and period_start <= period_end
  ),
  constraint encheck_paie_bulletins_etablis_periode_unique
    unique (enterprise_id,employee_id,period_start,period_end)
);
create index if not exists encheck_paie_bulletins_etablis_periode_idx
  on public.encheck_paie_bulletins_etablis(enterprise_id,period_start,period_end);

create table if not exists public.encheck_paie_bulletins_remis (
  etablissement_id uuid primary key
    references public.encheck_paie_bulletins_etablis(id),
  payslip_id uuid not null unique references public.employee_payslips(id),
  remis_par uuid not null references public.admins(id),
  remis_le timestamptz not null default clock_timestamp()
);

alter table public.encheck_paie_bulletins_etablis enable row level security;
alter table public.encheck_paie_bulletins_remis enable row level security;
revoke all on public.encheck_paie_bulletins_etablis, public.encheck_paie_bulletins_remis
  from public,anon,authenticated;

create or replace function public.encheck_paie_evenement_immuable()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  raise exception 'Un événement de paie durable ne peut être modifié ni supprimé.' using errcode='55000';
end $$;
revoke all on function public.encheck_paie_evenement_immuable() from public,anon,authenticated;
drop trigger if exists encheck_paie_bulletin_etabli_immuable_trg on public.encheck_paie_bulletins_etablis;
create trigger encheck_paie_bulletin_etabli_immuable_trg
  before update or delete on public.encheck_paie_bulletins_etablis
  for each row execute function public.encheck_paie_evenement_immuable();
drop trigger if exists encheck_paie_bulletin_remis_immuable_trg on public.encheck_paie_bulletins_remis;
create trigger encheck_paie_bulletin_remis_immuable_trg
  before update or delete on public.encheck_paie_bulletins_remis
  for each row execute function public.encheck_paie_evenement_immuable();

alter table public.encheck_planning_regles enable row level security;
alter table public.encheck_planning_regles_historique enable row level security;
alter table public.encheck_planning_exception_historique enable row level security;
alter table public.encheck_planning_bulletin_periodes enable row level security;
revoke all on public.encheck_planning_regles, public.encheck_planning_regles_historique,
  public.encheck_planning_exception_historique, public.encheck_planning_bulletin_periodes
  from public,anon,authenticated;
revoke all on sequence public.encheck_planning_regles_historique_id_seq,
  public.encheck_planning_exception_historique_id_seq,
  public.encheck_planning_bulletin_periodes_id_seq from public,anon,authenticated;

-- Une ligne de paie ou son archive pose un verrou permanent sur la période.
-- Le petit registre ne contient que l'identité et les bornes de dates : aucun
-- montant salarial n'est lu par le Planning. Les lignes ne sont jamais retirées.
create function public.encheck_planning_periode_bulletin_proteger(
  p_entreprise uuid,p_employe uuid,p_debut date,p_fin date,p_source text,p_id text
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if p_entreprise is null or p_employe is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or p_source is null or p_source not in ('bulletin','archive','etablissement') or p_id is null then
    raise exception 'Période de bulletin illisible : écriture bloquée.' using errcode='55000';
  end if;
  insert into public.encheck_planning_bulletin_periodes
    (enterprise_id,employee_id,period_start,period_end,source_type,source_id)
  values(p_entreprise,p_employe,p_debut,p_fin,p_source,p_id)
  on conflict do nothing;
end $$;
revoke all on function public.encheck_planning_periode_bulletin_proteger(uuid,uuid,date,date,text,text)
  from public,anon,authenticated;

-- Un responsable n'est déduit que d'une identité Auth reliée sans ambiguïté
-- à un profil salarié actif, puis du lien hiérarchique principal direct.
create function public.encheck_planning_manager_cible_autorise(p_entreprise uuid,p_employe uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select exists(select 1 from public.admins a
    where a.id=public.current_admin_id() and a.role='manager' and a.is_active is true and a.user_id=auth.uid())
    and (select count(*)=1 from public.employees m
      where m.user_id=auth.uid() and m.enterprise_id=p_entreprise and m.is_active is true)
    and exists(select 1 from public.employees m join public.employees cible
      on cible.manager_employee_id=m.id and cible.enterprise_id=m.enterprise_id
      where m.user_id=auth.uid() and m.enterprise_id=p_entreprise and m.is_active is true
        and cible.id=p_employe and cible.is_active is true);
$$;
revoke all on function public.encheck_planning_manager_cible_autorise(uuid,uuid)
  from public,anon,authenticated;

create function public.encheck_planning_paie_verrou_avant()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_cle text;
begin
  if tg_op='INSERT' then
    if new.enterprise_id is null or new.employee_id is null or new.period_start is null or new.period_end is null
      or not isfinite(new.period_start) or not isfinite(new.period_end) or new.period_start>new.period_end then
      raise exception 'Période de bulletin illisible : écriture bloquée.' using errcode='55000';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||new.enterprise_id::text||':'||new.employee_id::text,0));
    return new;
  elsif tg_op='DELETE' then
    if old.enterprise_id is null or old.employee_id is null or old.period_start is null or old.period_end is null
      or not isfinite(old.period_start) or not isfinite(old.period_end) or old.period_start>old.period_end then
      raise exception 'Période de bulletin illisible : écriture bloquée.' using errcode='55000';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||old.enterprise_id::text||':'||old.employee_id::text,0));
    return old;
  else
    if new.enterprise_id is null or new.employee_id is null or new.period_start is null or new.period_end is null
      or old.enterprise_id is null or old.employee_id is null or old.period_start is null or old.period_end is null
      or not isfinite(new.period_start) or not isfinite(new.period_end) or new.period_start>new.period_end
      or not isfinite(old.period_start) or not isfinite(old.period_end) or old.period_start>old.period_end then
      raise exception 'Période de bulletin illisible : écriture bloquée.' using errcode='55000';
    end if;
    for v_cle in select distinct cle from (values
      (old.enterprise_id::text||':'||old.employee_id::text),
      (new.enterprise_id::text||':'||new.employee_id::text)
    ) as cles(cle) order by cle loop
      perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||v_cle,0));
    end loop;
    return new;
  end if;
end $$;
revoke all on function public.encheck_planning_paie_verrou_avant() from public,anon,authenticated;

create function public.encheck_planning_paie_verrou_apres()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if tg_op in ('UPDATE','DELETE') then
    perform public.encheck_planning_periode_bulletin_proteger(
      old.enterprise_id,old.employee_id,old.period_start,old.period_end,'bulletin',old.id::text);
  end if;
  if tg_op in ('INSERT','UPDATE') then
    perform public.encheck_planning_periode_bulletin_proteger(
      new.enterprise_id,new.employee_id,new.period_start,new.period_end,'bulletin',new.id::text);
    return new;
  end if;
  return old;
end $$;
revoke all on function public.encheck_planning_paie_verrou_apres() from public,anon,authenticated;

create function public.encheck_planning_archive_verrou_avant()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ent uuid; v_emp uuid; v_du date; v_au date;
begin
  if jsonb_typeof(new.ligne) is distinct from 'object' then
    raise exception 'Archive bulletin illisible : écriture bloquée.' using errcode='55000';
  end if;
  begin
    v_ent:=(new.ligne->>'enterprise_id')::uuid;
    v_emp:=(new.ligne->>'employee_id')::uuid;
    v_du:=(new.ligne->>'period_start')::date;
    v_au:=(new.ligne->>'period_end')::date;
  exception when others then
    raise exception 'Archive bulletin illisible : écriture bloquée.' using errcode='55000';
  end;
  if v_ent is null or v_emp is null or v_du is null or v_au is null
    or not isfinite(v_du) or not isfinite(v_au) or v_du>v_au then
    raise exception 'Archive bulletin illisible : écriture bloquée.' using errcode='55000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||v_ent::text||':'||v_emp::text,0));
  return new;
end $$;
revoke all on function public.encheck_planning_archive_verrou_avant() from public,anon,authenticated;

create function public.encheck_planning_archive_verrou_apres()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform public.encheck_planning_periode_bulletin_proteger(
    (new.ligne->>'enterprise_id')::uuid,(new.ligne->>'employee_id')::uuid,
    (new.ligne->>'period_start')::date,(new.ligne->>'period_end')::date,'archive',new.id::text);
  return new;
end $$;
revoke all on function public.encheck_planning_archive_verrou_apres() from public,anon,authenticated;

-- Geler brièvement les deux sources durant le backfill et la pose des triggers :
-- aucune ligne ne peut se glisser entre l'inventaire et l'activation du verrou.
lock table public.employee_payslips in share row exclusive mode;
lock table public.employee_payslips_archive in share row exclusive mode;
-- Le registre est initialisé depuis chaque ligne existante et chaque archive;
-- une valeur incohérente annule la migration au lieu d'ouvrir l'historique.
insert into public.encheck_planning_bulletin_periodes
  (enterprise_id,employee_id,period_start,period_end,source_type,source_id)
select enterprise_id,employee_id,period_start,period_end,'bulletin',id::text
from public.employee_payslips;
insert into public.encheck_planning_bulletin_periodes
  (enterprise_id,employee_id,period_start,period_end,source_type,source_id)
select (ligne->>'enterprise_id')::uuid,(ligne->>'employee_id')::uuid,
  (ligne->>'period_start')::date,(ligne->>'period_end')::date,'archive',id::text
from public.employee_payslips_archive;

-- Le préfixe 00 place le verrou avant encheck_archiver_bulletin_trg :
-- les triggers BEFORE d'un même événement sont exécutés par nom alphabétique.
create trigger encheck_00_planning_paie_verrou_avant_trg
  before insert or update or delete on public.employee_payslips
  for each row execute function public.encheck_planning_paie_verrou_avant();
create trigger encheck_planning_paie_verrou_apres_trg
  after insert or update or delete on public.employee_payslips
  for each row execute function public.encheck_planning_paie_verrou_apres();
create trigger encheck_planning_archive_verrou_avant_trg
  before insert on public.employee_payslips_archive
  for each row execute function public.encheck_planning_archive_verrou_avant();
create trigger encheck_planning_archive_verrou_apres_trg
  after insert on public.employee_payslips_archive
  for each row execute function public.encheck_planning_archive_verrou_apres();

-- L'ancienne politique de l'archive était permissive pour tout authenticated.
-- Ne conserver que SELECT pour authenticated : TRUNCATE, TRIGGER et REFERENCES
-- ne sont pas filtrés par RLS et peuvent contourner la protection par ligne.
-- La politique restrictive limite la lecture aux admins Paie autorisés, avec
-- canal admin et MFA, jamais aux managers. L'archive peut être absente du balayage
-- MFA global si elle a été créée après celui-ci; le Planning ne lit que le registre.
alter table public.employee_payslips_archive enable row level security;
revoke all privileges on table public.employee_payslips_archive from public,anon,authenticated;
grant select on table public.employee_payslips_archive to authenticated;
drop policy if exists employee_payslips_archive_admin_only on public.employee_payslips_archive;
create policy employee_payslips_archive_admin_only
  on public.employee_payslips_archive as restrictive for select to authenticated
  using (
    case when coalesce(ligne->>'enterprise_id','') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      public.current_admin_id() is not null
      and exists(select 1 from public.admins a where a.id=public.current_admin_id()
        and a.is_active is true and a.role in ('admin','super_admin'))
      and public.admin_has_access_to_enterprise((ligne->>'enterprise_id')::uuid) is true
      and public.encheck_custom_role_id() is null
      and public.encheck_admin_channel_allowed() is true
      and public.encheck_mfa_access_allowed() is true
    else false end
  );


create table if not exists public.encheck_horaire_exception_datee (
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
create index if not exists encheck_horaire_exception_datee_lecture_idx
  on public.encheck_horaire_exception_datee (enterprise_id, employee_id, date_travail);
alter table public.encheck_horaire_exception_datee enable row level security;
revoke all on public.encheck_horaire_exception_datee from public, anon, authenticated;

-- Renvoie explicitement chaque date de la plage, y compris les dates sans
-- exception : une réponse complète réussie distingue absence de ligne et erreur.
create or replace function public.encheck_horaire_exception_datee_lire(
  p_enterprise uuid, p_employee uuid, p_du date, p_au date
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_n integer;
  v_admin uuid;
  v_role text;
begin
  v_admin := public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin','super_admin','manager')
    or p_enterprise is null or p_employee is null
    or public.encheck_fiche_planning_autorise(p_enterprise, 'read') is not true
    or (v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true)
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



alter table public.encheck_horaire_exception_datee
  drop constraint encheck_horaire_exception_datee_etat_check,
  drop constraint encheck_horaire_exception_datee_check;
alter table public.encheck_horaire_exception_datee
  add constraint encheck_horaire_exception_datee_etat_check
    check (etat in ('travail', 'repos', 'entreprise')),
  add constraint encheck_horaire_exception_datee_check
    check (
      (etat = 'travail' and jsonb_typeof(horaire) = 'object')
      or (etat in ('repos', 'entreprise') and horaire is null)
    );

create or replace function public.encheck_horaire_exception_datee_enregistrer(
  p_enterprise uuid, p_employee uuid, p_jours jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_admin uuid;
  v_role text;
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
  v_ancienne public.encheck_horaire_exception_datee%rowtype;
  v_avant jsonb;
  v_apres jsonb;
begin
  v_admin := public.current_admin_id();
  select role into v_role from public.admins where id=v_admin and is_active is true;
  if v_role is null or v_role not in ('admin','super_admin','manager') or public.encheck_custom_role_id() is not null then
    raise exception 'Accès Planning non autorisé.' using errcode='42501';
  end if;
  if v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true then
    raise exception 'Ce salarié ne relève pas de votre périmètre direct.' using errcode='42501';
  end if;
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

  -- Tout valider avant toute écriture : aucun remplacement partiel.
  for v_jour in select value from jsonb_array_elements(p_jours) loop
    if jsonb_typeof(v_jour) is distinct from 'object'
      or coalesce(v_jour->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
      or coalesce(v_jour->>'revision_attendue', '') !~ '^\d+$'
      or coalesce(v_jour->>'etat', '') not in ('travail', 'repos', 'entreprise') then
      raise exception 'Exception datée invalide.' using errcode = '22023';
    end if;
    v_date := (v_jour->>'date')::date;
    v_etat := v_jour->>'etat';
    v_revision_attendue := (v_jour->>'revision_attendue')::integer;
    if v_revision_attendue < 0 then
      raise exception 'Révision attendue invalide.' using errcode = '22023';
    end if;
    if v_date < (clock_timestamp() at time zone v_fuseau)::date then
      raise exception 'Une date passée ne peut pas être enregistrée comme exception.' using errcode = '22023';
    end if;
    if v_etat in ('repos', 'entreprise') then
      if v_jour->'horaire' is not null and v_jour->'horaire' <> 'null'::jsonb then
        raise exception 'Repos et suivi entreprise ne peuvent contenir un horaire copié.' using errcode = '22023';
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

  if (select count(distinct (value->>'date')) from jsonb_array_elements(p_jours)) <> v_compte then
    raise exception 'Une date ne peut apparaître qu’une fois.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:' || p_enterprise::text || ':' || p_employee::text, 0));
  -- La date peut basculer pendant l’attente du verrou : revalider avec
  -- l’horloge et le fuseau de l’entreprise avant tout effet durable.
  if exists(select 1 from jsonb_array_elements(p_jours) j
    where (j.value->>'date')::date < (clock_timestamp() at time zone v_fuseau)::date) then
    raise exception 'Une date passée ne peut pas être enregistrée comme exception.' using errcode = '22023';
  end if;
  if exists(
    select 1 from jsonb_array_elements(p_jours) j
    join public.encheck_planning_bulletin_periodes b
      on b.enterprise_id=p_enterprise and b.employee_id=p_employee
     and (j.value->>'date')::date between b.period_start and b.period_end
  ) then
    raise exception 'Période protégée par un bulletin établi.' using errcode='23505';
  end if;

  -- Vérifier chaque révision après verrouillage, avant toute écriture.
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
    select * into v_ancienne from public.encheck_horaire_exception_datee
      where enterprise_id=p_enterprise and employee_id=p_employee and date_travail=v_date for update;
    v_avant:=case when found then jsonb_build_object('etat',v_ancienne.etat,'horaire',v_ancienne.horaire,'revision',v_ancienne.revision) else null end;
    v_apres:=jsonb_build_object('etat',v_etat,'horaire',v_horaire,'revision',v_revision_nouvelle);
    insert into public.encheck_horaire_exception_datee
      (enterprise_id, employee_id, date_travail, etat, horaire, revision, modifie_par)
    values (p_enterprise, p_employee, v_date, v_etat, v_horaire, v_revision_nouvelle, v_admin)
    on conflict (enterprise_id, employee_id, date_travail) do update set
      etat = excluded.etat, horaire = excluded.horaire,
      revision = excluded.revision, modifie_par = excluded.modifie_par,
      modifie_le = clock_timestamp();
    insert into public.encheck_planning_exception_historique
      (enterprise_id,employee_id,jour,acteur,motif,avant,apres,bulletin_protege)
    values(p_enterprise,p_employee,v_date,v_admin,null,v_avant,v_apres,false);
    v_resultat := v_resultat || jsonb_build_array(jsonb_build_object('date', v_date, 'revision', v_revision_nouvelle));
  end loop;
  return jsonb_build_object('enregistre', true, 'jours', v_resultat);
end $$;


create function public.encheck_planning_regles_v1_lire(p_enterprise uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_jours integer; v_revision integer; v_role text; v_peut boolean; v_admin uuid;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if p_enterprise is null or v_admin is null or v_role is null
    or v_role not in ('admin','super_admin','manager')
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true then
    raise exception 'Réglages indisponibles.' using errcode='42501';
  end if;
  select delai_jours,revision into v_jours,v_revision from public.encheck_planning_regles where enterprise_id=p_enterprise;
  v_peut:=v_role in ('admin','super_admin') and public.encheck_custom_role_id() is null
    and public.encheck_fiche_planning_autorise(p_enterprise,'update') is true;
  return jsonb_build_object('entreprise_id',p_enterprise,'delai_jours',coalesce(v_jours,7),
    'revision',coalesce(v_revision,0),'peut_modifier',coalesce(v_peut,false),'protection_active',true);
end $$;

create function public.encheck_planning_regles_v1_enregistrer(
  p_enterprise uuid,p_delai_jours integer,p_revision integer
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_admin uuid; v_role text; v_revision integer; v_precedent integer;
begin
  v_admin:=public.current_admin_id();
  select role into v_role from public.admins where id=v_admin and is_active is true;
  if p_enterprise is null or v_admin is null or v_role is null or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true then
    raise exception 'Réglages indisponibles.' using errcode='42501';
  end if;
  if p_delai_jours is null or p_delai_jours not in (7,30) or p_revision is null or p_revision<0 then
    raise exception 'Réglage invalide.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('planning-regles:'||p_enterprise::text,0));
  select delai_jours,revision into v_precedent,v_revision from public.encheck_planning_regles
    where enterprise_id=p_enterprise for update;
  if not found then v_precedent:=7; v_revision:=0; end if;
  if v_revision<>p_revision then raise exception 'Réglage modifié ailleurs.' using errcode='40001'; end if;
  insert into public.encheck_planning_regles(enterprise_id,delai_jours,revision,modifie_par)
  values(p_enterprise,p_delai_jours,p_revision+1,v_admin)
  on conflict(enterprise_id) do update set delai_jours=excluded.delai_jours,
    revision=excluded.revision,modifie_par=excluded.modifie_par,modifie_le=clock_timestamp();
  insert into public.encheck_planning_regles_historique(enterprise_id,acteur,delai_avant,delai_apres,revision)
  values(p_enterprise,v_admin,v_precedent,p_delai_jours,p_revision+1);
  return jsonb_build_object('entreprise_id',p_enterprise,'delai_jours',p_delai_jours,
    'revision',p_revision+1,'peut_modifier',true,'protection_active',true);
end $$;


create function public.encheck_planning_correction_v1_preparer(
  p_enterprise uuid,p_employee uuid,p_jour date
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_role text; v_fuseau text; v_today date; v_limite integer; v_protege boolean; v_autorise boolean;
begin
  if p_enterprise is null or p_employee is null or p_jour is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
    raise exception 'Planning indisponible.' using errcode='42501';
  end if;
  select timezone into v_fuseau from public.enterprises where id=p_enterprise and module_planning is true;
  if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then
    raise exception 'Fuseau indisponible.' using errcode='55000';
  end if;
  v_today:=(clock_timestamp() at time zone v_fuseau)::date;
  if p_jour>v_today or not isfinite(p_jour) then raise exception 'Date invalide.' using errcode='22023'; end if;
  select coalesce(r.delai_jours,7) into v_limite from (select 1) x
    left join public.encheck_planning_regles r on r.enterprise_id=p_enterprise;
  if v_limite not in (7,30) then raise exception 'Réglage indisponible.' using errcode='55000'; end if;
  select a.role into v_role from public.admins a where a.id=public.current_admin_id() and a.is_active is true;
  if v_role is null or v_role not in ('admin','super_admin','manager') or public.encheck_custom_role_id() is not null
    or (v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true) then
    raise exception 'Planning indisponible.' using errcode='42501';
  end if;
  select exists(select 1 from public.encheck_planning_bulletin_periodes b
    where b.enterprise_id=p_enterprise and b.employee_id=p_employee and p_jour between b.period_start and b.period_end)
    into v_protege;
  v_autorise:=public.encheck_custom_role_id() is null
    and public.encheck_fiche_planning_autorise(p_enterprise,'create') is true
    and public.encheck_fiche_planning_autorise(p_enterprise,'update') is true
    and (p_jour=v_today or v_today-p_jour<=v_limite)
    and (v_role in ('admin','super_admin') or (v_role='manager'
      and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is true and not v_protege));
  return jsonb_build_object('entreprise_id',p_enterprise,'employee_id',p_employee,'jour',p_jour,
    'protection_active',true,'autorise',coalesce(v_autorise,false),
    'motif_requis',(p_jour<v_today or v_protege),'bulletin_protege',v_protege,
    'delai_jours',v_limite);
end $$;

-- Prélecture commune aux portées date unique et dates multiples. Elle ne
-- constitue jamais une autorisation d'écriture : la RPC d'enregistrement
-- reprend toutes les règles après acquisition des verrous.
create function public.encheck_planning_exceptions_datees_v1_preparer(
  p_enterprise uuid,p_employee uuid,p_dates jsonb
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_fuseau text;
  v_today date;
  v_limite integer;
  v_item jsonb;
  v_date date;
  v_dates date[] := '{}'::date[];
  v_compte integer;
  v_protege boolean;
  v_droits boolean;
  v_perimetre boolean;
  v_autorise boolean;
  v_raison text;
  v_lignes jsonb := '[]'::jsonb;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin','super_admin','manager')
    or public.encheck_custom_role_id() is not null
    or p_enterprise is null or p_employee is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or not exists(select 1 from public.employees e
      where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
    raise exception 'Planning indisponible.' using errcode='42501';
  end if;
  if v_role='manager'
    and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true then
    raise exception 'Planning indisponible.' using errcode='42501';
  end if;
  if jsonb_typeof(p_dates) is distinct from 'array' then
    raise exception 'Sélection invalide : une liste de dates est requise.' using errcode='22023';
  end if;
  v_compte:=jsonb_array_length(p_dates);
  if v_compte<1 or v_compte>31 then
    raise exception 'Sélection invalide (1 à 31 dates requises).' using errcode='22023';
  end if;
  select e.timezone into v_fuseau from public.enterprises e
    where e.id=p_enterprise and e.module_planning is true;
  if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then
    raise exception 'Fuseau horaire indisponible.' using errcode='55000';
  end if;
  v_today:=(clock_timestamp() at time zone v_fuseau)::date;
  select coalesce(r.delai_jours,7) into v_limite from (select 1) x
    left join public.encheck_planning_regles r on r.enterprise_id=p_enterprise;
  if v_limite not in (7,30) then raise exception 'Réglage indisponible.' using errcode='55000'; end if;
  v_droits:=public.encheck_fiche_planning_autorise(p_enterprise,'create') is true
    and public.encheck_fiche_planning_autorise(p_enterprise,'update') is true;
  v_perimetre:=v_role in ('admin','super_admin') or
    (v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is true);

  for v_item in select value from jsonb_array_elements(p_dates) loop
    if jsonb_typeof(v_item) is distinct from 'string'
      or coalesce(v_item #>> '{}','') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Date invalide.' using errcode='22023';
    end if;
    v_date:=(v_item #>> '{}')::date;
    if not isfinite(v_date) or v_date=any(v_dates) then
      raise exception 'Date invalide ou répétée.' using errcode='22023';
    end if;
    v_dates:=array_append(v_dates,v_date);
    select exists(select 1 from public.encheck_planning_bulletin_periodes b
      where b.enterprise_id=p_enterprise and b.employee_id=p_employee
        and v_date between b.period_start and b.period_end) into v_protege;
    v_autorise:=v_date>=v_today-v_limite and v_droits and v_perimetre
      and (not v_protege or v_role in ('admin','super_admin'));
    v_raison:=case
      when v_date<v_today-v_limite then 'hors_limite'
      when v_protege and v_role='manager' then 'bulletin_protege'
      when not v_droits then 'droits'
      when not v_perimetre then 'perimetre'
      else null end;
    v_lignes:=v_lignes||jsonb_build_array(jsonb_build_object(
      'date',v_date,'autorise',v_autorise,
      'motif_requis',(v_date<v_today or v_protege),
      'bulletin_protege',v_protege,'raison',v_raison));
  end loop;
  return jsonb_build_object('entreprise_id',p_enterprise,'employee_id',p_employee,
    'aujourdhui',v_today,'delai_jours',v_limite,'protection_active',true,
    'complet',true,'jours',v_lignes);
end $$;

-- Écriture commune et atomique, utilisée par les modales date unique et dates
-- multiples. Les clients ne peuvent écrire directement dans la table.
create function public.encheck_planning_exceptions_datees_v1_enregistrer(
  p_enterprise uuid,p_employee uuid,p_jours jsonb,p_motif text,p_confirmation boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_fuseau text;
  v_limite integer;
  v_today date;
  v_jour jsonb;
  v_item jsonb;
  v_dates jsonb := '[]'::jsonb;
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
  v_preparation jsonb;
  v_ligne_preparation jsonb;
  v_ancienne public.encheck_horaire_exception_datee%rowtype;
  v_avant jsonb;
  v_apres jsonb;
  v_resultat jsonb := '[]'::jsonb;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin','super_admin','manager')
    or public.encheck_custom_role_id() is not null
    or p_enterprise is null or p_employee is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true
    or not exists(select 1 from public.employees e
      where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
    raise exception 'Planning indisponible.' using errcode='42501';
  end if;
  if v_role='manager'
    and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true then
    raise exception 'Planning indisponible.' using errcode='42501';
  end if;
  if p_motif is not null and length(p_motif)>1000 then
    raise exception 'Motif trop long.' using errcode='22023';
  end if;
  if p_confirmation is null then raise exception 'Confirmation invalide.' using errcode='22023'; end if;
  if jsonb_typeof(p_jours) is distinct from 'array' then
    raise exception 'Sélection invalide : une liste de dates est requise.' using errcode='22023';
  end if;
  v_compte:=jsonb_array_length(p_jours);
  if v_compte<1 or v_compte>31 then
    raise exception 'Sélection invalide (1 à 31 dates requises).' using errcode='22023';
  end if;
  select e.timezone into v_fuseau from public.enterprises e
    where e.id=p_enterprise and e.module_planning is true;
  if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then
    raise exception 'Fuseau horaire indisponible.' using errcode='55000';
  end if;

  -- Les changements de réglage acquièrent le même verrou avant celui du salarié.
  perform pg_advisory_xact_lock(hashtextextended('planning-regles:'||p_enterprise::text,0));
  select r.delai_jours into v_limite from public.encheck_planning_regles r
    where r.enterprise_id=p_enterprise;
  v_limite:=coalesce(v_limite,7);
  if v_limite not in (7,30) then raise exception 'Réglage indisponible.' using errcode='55000'; end if;
  -- Même verrou salarié que les bulletins, archives et établissement : le registre
  -- de protection reste cohérent pendant toute la transaction.
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  v_today:=(clock_timestamp() at time zone v_fuseau)::date;

  -- Validation complète avant toute écriture : aucune application partielle.
  for v_jour in select value from jsonb_array_elements(p_jours) loop
    if jsonb_typeof(v_jour) is distinct from 'object'
      or coalesce(v_jour->>'date','') !~ '^\d{4}-\d{2}-\d{2}$'
      or coalesce(v_jour->>'revision_attendue','') !~ '^\d+$'
      or coalesce(v_jour->>'etat','') not in ('travail','repos','entreprise') then
      raise exception 'Exception datée invalide.' using errcode='22023';
    end if;
    v_date:=(v_jour->>'date')::date;
    if not isfinite(v_date) then raise exception 'Date invalide.' using errcode='22023'; end if;
    v_revision_attendue:=(v_jour->>'revision_attendue')::integer;
    if v_revision_attendue<0 then raise exception 'Révision attendue invalide.' using errcode='22023'; end if;
    v_etat:=v_jour->>'etat';
    v_dates:=v_dates||jsonb_build_array(to_char(v_date,'YYYY-MM-DD'));
    if v_etat in ('repos','entreprise') then
      if v_jour->'horaire' is not null and v_jour->'horaire'<>'null'::jsonb then
        raise exception 'Repos et suivi entreprise ne peuvent contenir un horaire.' using errcode='22023';
      end if;
    else
      v_horaire:=v_jour->'horaire';
      if jsonb_typeof(v_horaire) is distinct from 'object'
        or coalesce(v_horaire->>'debut','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(v_horaire->>'fin','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or jsonb_typeof(v_horaire->'pause') is distinct from 'boolean' then
        raise exception 'Horaire incomplet.' using errcode='22023';
      end if;
      v_debut:=(v_horaire->>'debut')::time;
      v_fin:=(v_horaire->>'fin')::time;
      v_duree:=mod((extract(epoch from v_fin-v_debut)::integer+86400),86400);
      if v_duree=0 then raise exception 'Début et fin doivent être différents.' using errcode='22023'; end if;
      if (v_horaire->>'pause')::boolean then
        if coalesce(v_horaire->>'pause_debut','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or coalesce(v_horaire->>'pause_fin','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          raise exception 'Pause incomplète.' using errcode='22023';
        end if;
        v_pdebut:=(v_horaire->>'pause_debut')::time;
        v_pfin:=(v_horaire->>'pause_fin')::time;
        v_avant_pause:=mod((extract(epoch from v_pdebut-v_debut)::integer+86400),86400);
        v_pause:=mod((extract(epoch from v_pfin-v_pdebut)::integer+86400),86400);
        if v_pause=0 or v_avant_pause+v_pause>v_duree then
          raise exception 'La pause doit être comprise dans le service.' using errcode='22023';
        end if;
      elsif v_horaire ? 'pause_debut' or v_horaire ? 'pause_fin' then
        raise exception 'Une pause désactivée ne doit pas contenir d’horaires.' using errcode='22023';
      end if;
    end if;
  end loop;
  if (select count(distinct value) from jsonb_array_elements_text(v_dates))<>v_compte then
    raise exception 'Une date ne peut apparaître qu’une fois.' using errcode='22023';
  end if;

  -- La prélecture privée est réexécutée sous les verrous ; elle inclut la date
  -- locale effective, la fenêtre 7/30, le périmètre manager et les périodes paie.
  v_preparation:=public.encheck_planning_exceptions_datees_v1_preparer(
    p_enterprise,p_employee,v_dates);
  if v_preparation->>'protection_active' is distinct from 'true'
    or (v_preparation->>'delai_jours')::integer is distinct from v_limite then
    raise exception 'Protections Planning indisponibles.' using errcode='55000';
  end if;
  for v_ligne_preparation in select value from jsonb_array_elements(v_preparation->'jours') loop
    if v_ligne_preparation->>'autorise' is distinct from 'true' then
      if v_ligne_preparation->>'raison'='hors_limite' then
        raise exception 'Date hors limite.' using errcode='22023';
      elsif v_ligne_preparation->>'raison'='bulletin_protege' then
        raise exception 'Administrateur requis pour cette période protégée.' using errcode='42501';
      else
        raise exception 'Modification Planning non autorisée pour cette date.' using errcode='42501';
      end if;
    end if;
    if v_ligne_preparation->>'motif_requis'='true'
      and (p_motif is null or btrim(p_motif)='') then
      raise exception 'Motif requis.' using errcode='22023';
    end if;
    if v_ligne_preparation->>'bulletin_protege'='true'
      and (p_motif is null or btrim(p_motif)='' or p_confirmation is distinct from true) then
      raise exception 'Motif et confirmation requis.' using errcode='22023';
    end if;
  end loop;

  -- Comparer chaque révision après les verrous, avant de toucher une ligne.
  for v_jour in select value from jsonb_array_elements(p_jours) loop
    v_date:=(v_jour->>'date')::date;
    v_revision_attendue:=(v_jour->>'revision_attendue')::integer;
    select revision into v_revision_actuelle from public.encheck_horaire_exception_datee
      where enterprise_id=p_enterprise and employee_id=p_employee and date_travail=v_date for update;
    if not found then v_revision_actuelle:=0; end if;
    if v_revision_actuelle<>v_revision_attendue then
      raise exception 'Une exception a changé ailleurs. Rechargez la période avant de réessayer.' using errcode='40001';
    end if;
  end loop;

  -- Réévaluer le jour local au dernier instant avant toute écriture : si une
  -- sélection a basculé vers le passé pendant l'attente, la transaction entière
  -- est refusée sans motif et/ou hors fenêtre, jamais partiellement appliquée.
  v_today:=(clock_timestamp() at time zone v_fuseau)::date;
  if exists(select 1 from jsonb_array_elements_text(v_dates) d
    where d.value::date < v_today-v_limite) then
    raise exception 'Date hors limite.' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements_text(v_dates) d
    where d.value::date < v_today) and (p_motif is null or btrim(p_motif)='') then
    raise exception 'Motif requis.' using errcode='22023';
  end if;

  for v_jour in select value from jsonb_array_elements(p_jours) order by value->>'date' loop
    v_date:=(v_jour->>'date')::date;
    v_etat:=v_jour->>'etat';
    v_horaire:=case when v_etat='travail' then v_jour->'horaire' else null end;
    v_revision_attendue:=(v_jour->>'revision_attendue')::integer;
    v_revision_nouvelle:=v_revision_attendue+1;
    select * into v_ancienne from public.encheck_horaire_exception_datee
      where enterprise_id=p_enterprise and employee_id=p_employee and date_travail=v_date for update;
    v_avant:=case when found then jsonb_build_object('etat',v_ancienne.etat,
      'horaire',v_ancienne.horaire,'revision',v_ancienne.revision) else null end;
    v_apres:=jsonb_build_object('etat',v_etat,'horaire',v_horaire,'revision',v_revision_nouvelle);
    insert into public.encheck_horaire_exception_datee
      (enterprise_id,employee_id,date_travail,etat,horaire,revision,modifie_par)
    values(p_enterprise,p_employee,v_date,v_etat,v_horaire,v_revision_nouvelle,v_admin)
    on conflict(enterprise_id,employee_id,date_travail) do update set
      etat=excluded.etat,horaire=excluded.horaire,revision=excluded.revision,
      modifie_par=excluded.modifie_par,modifie_le=clock_timestamp();
    insert into public.encheck_planning_exception_historique
      (enterprise_id,employee_id,jour,acteur,motif,avant,apres,bulletin_protege)
    values(p_enterprise,p_employee,v_date,v_admin,nullif(btrim(p_motif),''),v_avant,v_apres,
      exists(select 1 from public.encheck_planning_bulletin_periodes b
        where b.enterprise_id=p_enterprise and b.employee_id=p_employee
          and v_date between b.period_start and b.period_end));
    v_resultat:=v_resultat||jsonb_build_array(jsonb_build_object('date',v_date,'revision',v_revision_nouvelle));
  end loop;
  return jsonb_build_object('enregistre',true,'jours',v_resultat);
end $$;

create function public.encheck_planning_exception_corriger_v1(
 p_enterprise uuid, p_employee uuid, p_jour date, p_revision integer,
 p_etat text, p_horaire jsonb, p_motif text, p_confirmation boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 v_admin uuid; v_role text; v_fuseau text; v_today date; v_limite integer;
 v_old public.encheck_horaire_exception_datee%rowtype; v_protege boolean;
 v_debut time; v_fin time; v_pd time; v_pf time; v_span integer;
 v_avant jsonb; v_apres jsonb;
begin
 v_admin:=public.current_admin_id();
 select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
 if v_admin is null or v_role is null or v_role not in ('admin','super_admin','manager')
    or p_enterprise is null or p_employee is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true
    or public.encheck_custom_role_id() is not null
    or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
   raise exception 'Planning indisponible.' using errcode='42501';
 end if;
 if p_jour is null or p_revision is null or p_revision<0 or p_etat is null or p_etat not in ('travail','repos','entreprise') then
   raise exception 'Exception invalide.' using errcode='22023';
 end if;
 if p_motif is not null and length(p_motif)>1000 then raise exception 'Motif trop long.' using errcode='22023'; end if;
 if p_etat in ('repos','entreprise') then
   if p_horaire is not null and p_horaire <> 'null'::jsonb then raise exception 'Horaire inattendu.' using errcode='22023'; end if;
   p_horaire:=null;
 else
   if jsonb_typeof(p_horaire) is distinct from 'object'
      or coalesce(p_horaire->>'debut','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(p_horaire->>'fin','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or jsonb_typeof(p_horaire->'pause') is distinct from 'boolean' then raise exception 'Horaire incomplet.' using errcode='22023'; end if;
   v_debut:=(p_horaire->>'debut')::time; v_fin:=(p_horaire->>'fin')::time;
   v_span:=mod(extract(epoch from v_fin-v_debut)::integer+86400,86400);
   if v_span=0 then raise exception 'Début et fin identiques.' using errcode='22023'; end if;
   if (p_horaire->>'pause')::boolean then
     if coalesce(p_horaire->>'pause_debut','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(p_horaire->>'pause_fin','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Pause incomplète.' using errcode='22023'; end if;
     v_pd:=(p_horaire->>'pause_debut')::time; v_pf:=(p_horaire->>'pause_fin')::time;
     if v_pd=v_pf or mod(extract(epoch from v_pd-v_debut)::integer+86400,86400)+mod(extract(epoch from v_pf-v_pd)::integer+86400,86400)>v_span then
       raise exception 'Pause hors service.' using errcode='22023';
     end if;
   elsif p_horaire ? 'pause_debut' or p_horaire ? 'pause_fin' then raise exception 'Pause désactivée incompatible.' using errcode='22023';
   end if;
 end if;
 -- Le manager n'agit que sur ses subordonnés directs reliés sans ambiguïté
 -- par l'identité Auth. Une période avec bulletin reste réservée à l'admin.
 if v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true then raise exception 'Ce salarié ne relève pas de votre périmètre direct.' using errcode='42501'; end if;
 select e.timezone into v_fuseau from public.enterprises e where e.id=p_enterprise and e.module_planning is true;
 if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then raise exception 'Fuseau indisponible.' using errcode='22023'; end if;
 -- Verrous en ordre constant : paramètres entreprise, puis salarié/période.
 -- Les écritures et archives de paie acquièrent le même verrou salarié.
 perform pg_advisory_xact_lock(hashtextextended('planning-regles:'||p_enterprise::text,0));
 select r.delai_jours into v_limite from public.encheck_planning_regles r where r.enterprise_id=p_enterprise;
 v_limite:=coalesce(v_limite,7);
 perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
 -- Une attente de verrou peut franchir minuit dans le fuseau de l’entreprise.
 v_today:=(clock_timestamp() at time zone v_fuseau)::date;
 if v_limite not in (7,30) or p_jour>v_today or v_today-p_jour>v_limite then raise exception 'Date hors limite.' using errcode='22023'; end if;
 if p_jour<v_today and (p_motif is null or btrim(p_motif)='') then raise exception 'Motif requis.' using errcode='22023'; end if;
 select exists(select 1 from public.encheck_planning_bulletin_periodes b
   where b.enterprise_id=p_enterprise and b.employee_id=p_employee and p_jour between b.period_start and b.period_end)
   into v_protege;
 if v_protege and (v_role not in ('admin','super_admin') or public.encheck_custom_role_id() is not null) then raise exception 'Administrateur requis.' using errcode='42501'; end if;
 if v_protege and (p_motif is null or btrim(p_motif)='' or p_confirmation is distinct from true) then raise exception 'Motif et confirmation requis.' using errcode='22023'; end if;
 select * into v_old from public.encheck_horaire_exception_datee where enterprise_id=p_enterprise and employee_id=p_employee and date_travail=p_jour for update;
 if coalesce(v_old.revision,0) <> p_revision then raise exception 'Exception modifiée ailleurs.' using errcode='40001'; end if;
 v_avant:=case when v_old.revision is null then null else jsonb_build_object('etat',v_old.etat,'horaire',v_old.horaire,'revision',v_old.revision) end;
 v_apres:=jsonb_build_object('etat',p_etat,'horaire',p_horaire,'revision',p_revision+1);
 insert into public.encheck_horaire_exception_datee(enterprise_id,employee_id,date_travail,etat,horaire,revision,modifie_par)
 values(p_enterprise,p_employee,p_jour,p_etat,p_horaire,p_revision+1,v_admin)
 on conflict(enterprise_id,employee_id,date_travail) do update set etat=excluded.etat,horaire=excluded.horaire,revision=excluded.revision,modifie_par=excluded.modifie_par,modifie_le=clock_timestamp();
 insert into public.encheck_planning_exception_historique(enterprise_id,employee_id,jour,acteur,motif,avant,apres,bulletin_protege)
 values(p_enterprise,p_employee,p_jour,v_admin,nullif(btrim(p_motif),''),v_avant,v_apres,v_protege);
 return jsonb_build_object('date',p_jour,'revision',p_revision+1,'enregistre',true);
end $$;

create function public.encheck_planning_exception_historique_lire(
  p_enterprise uuid,p_employee uuid,p_du date,p_au date
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_lignes jsonb; v_role text;
begin
  if p_enterprise is null or p_employee is null or p_du is null or p_au is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise) then
    raise exception 'Historique indisponible.' using errcode='42501';
  end if;
  select a.role into v_role from public.admins a where a.id=public.current_admin_id() and a.is_active is true;
  if v_role is null or v_role not in ('admin','super_admin','manager') or public.encheck_custom_role_id() is not null
    or (v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true) then
    raise exception 'Historique indisponible.' using errcode='42501';
  end if;
  if not isfinite(p_du) or not isfinite(p_au) or p_au<p_du or p_au-p_du>365 then
    raise exception 'Plage historique invalide.' using errcode='22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('date',h.jour,'motif',h.motif,'avant',h.avant,
    'apres',h.apres,'bulletin_protege',h.bulletin_protege,'modifie_le',h.modifie_le,
    'acteur',h.acteur) order by h.modifie_le desc),'[]'::jsonb)
  into v_lignes from public.encheck_planning_exception_historique h
  where h.enterprise_id=p_enterprise and h.employee_id=p_employee and h.jour between p_du and p_au;
  return jsonb_build_object('complet',true,'du',p_du,'au',p_au,'historique',v_lignes);
end $$;

-- Établissement durable du bulletin, depuis l'aperçu explicitement confirmé.
-- Une ligne par salarié et période; la photographie n'est jamais recalculée
-- ni modifiée. Le registre Planning et cet événement sont écrits dans la même
-- transaction sous le verrou salarié partagé avec toute exception et remise.
create function public.encheck_paie_bulletin_etablir_v1(
  p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,p_photographie jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_snapshot jsonb;
  v_ent uuid;
  v_emp uuid;
  v_du date;
  v_au date;
  v_clef text;
  v_nombre numeric;
  v_id uuid;
  v_etabli_le timestamptz;
  v_impot_a_verifier boolean;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or p_enterprise is null or v_role is null
    or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'Établissement indisponible.' using errcode='42501';
  end if;
  if p_employee is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or jsonb_typeof(p_photographie) is distinct from 'object'
    or octet_length(p_photographie::text)>5242880
    or jsonb_typeof(p_photographie->'details') is distinct from 'object'
    or nullif(btrim(p_photographie->>'currency'),'') is null then
    raise exception 'Photographie du bulletin invalide.' using errcode='22023';
  end if;
  begin
    v_ent:=(p_photographie->>'enterprise_id')::uuid;
    v_emp:=(p_photographie->>'employee_id')::uuid;
    v_du:=(p_photographie->>'period_start')::date;
    v_au:=(p_photographie->>'period_end')::date;
  exception when others then
    raise exception 'Identité ou période de la photographie illisible.' using errcode='22023';
  end;
  if v_ent is distinct from p_enterprise or v_emp is distinct from p_employee
    or v_du is distinct from p_debut or v_au is distinct from p_fin
    or not exists(select 1 from public.employees e
      where e.id=p_employee and e.enterprise_id=p_enterprise) then
    raise exception 'La photographie ne correspond pas au salarié ou à la période.' using errcode='22023';
  end if;

  -- Les montants sont une photographie calculée côté Paie, jamais une preuve
  -- d'aperçu. Les valeurs absentes, textuelles ou non finies refusent l'acte.
  foreach v_clef in array array[
    'gross_salary','net_salary','total_earnings','total_deductions','worked_days',
    'worked_hours','overtime_hours','overtime_amount','absence_days','taxable_income',
    'income_tax','employee_contributions','employer_contributions','bonuses_total','deductions_total'
  ] loop
    if p_photographie->v_clef is null or p_photographie->v_clef='null'::jsonb then
      if v_clef in ('gross_salary','net_salary') then
        raise exception 'Brut ou net inconnu : établissement bloqué.' using errcode='22023';
      end if;
    else
      if jsonb_typeof(p_photographie->v_clef) is distinct from 'number' then
        raise exception 'Montant invalide dans la photographie.' using errcode='22023';
      end if;
      begin
        v_nombre:=(p_photographie->>v_clef)::numeric;
      exception when others then
        raise exception 'Montant illisible dans la photographie.' using errcode='22023';
      end;
      if v_nombre::text in ('NaN','Infinity','-Infinity') then
        raise exception 'Montant non fini : établissement bloqué.' using errcode='22023';
      end if;
    end if;
  end loop;

  v_impot_a_verifier :=
    coalesce(p_photographie#>>'{details,impot_a_verifier}'='true',false)
    or coalesce(p_photographie#>>'{details,taxation,impot_a_verifier}'='true',false);
  if v_impot_a_verifier and not (
    p_photographie#>>'{details,tax_delivery_override,acknowledged}'='true'
    and p_photographie#>>'{details,tax_delivery_override,confirmed_by}'=v_admin::text
    and nullif(p_photographie#>>'{details,tax_delivery_override,confirmed_at}','') is not null
  ) then
    raise exception 'Règles fiscales à vérifier : une confirmation explicite est requise.' using errcode='42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    'horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  if exists(select 1 from public.encheck_planning_bulletin_periodes b
    where b.enterprise_id=p_enterprise and b.employee_id=p_employee
      and p_debut<=b.period_end and p_fin>=b.period_start) then
    raise exception 'Période déjà couverte par un bulletin ou un établissement.' using errcode='23505';
  end if;

  -- Ne conserver que les champs que l'insertion d'un bulletin peut utiliser;
  -- le statut d'envoi et ses dates ne naissent qu'à l'étape séparée de remise.
  v_snapshot:=jsonb_build_object(
    'enterprise_id',p_enterprise,'employee_id',p_employee,
    'period_start',p_debut,'period_end',p_fin,
    'currency',p_photographie->>'currency',
    'gross_salary',(p_photographie->>'gross_salary')::numeric,
    'net_salary',(p_photographie->>'net_salary')::numeric,
    'total_earnings',nullif(p_photographie->>'total_earnings','')::numeric,
    'total_deductions',nullif(p_photographie->>'total_deductions','')::numeric,
    'worked_days',nullif(p_photographie->>'worked_days','')::numeric,
    'worked_hours',nullif(p_photographie->>'worked_hours','')::numeric,
    'overtime_hours',nullif(p_photographie->>'overtime_hours','')::numeric,
    'overtime_amount',nullif(p_photographie->>'overtime_amount','')::numeric,
    'absence_days',nullif(p_photographie->>'absence_days','')::numeric,
    'taxable_income',nullif(p_photographie->>'taxable_income','')::numeric,
    'income_tax',nullif(p_photographie->>'income_tax','')::numeric,
    'employee_contributions',nullif(p_photographie->>'employee_contributions','')::numeric,
    'employer_contributions',nullif(p_photographie->>'employer_contributions','')::numeric,
    'bonuses_total',nullif(p_photographie->>'bonuses_total','')::numeric,
    'deductions_total',nullif(p_photographie->>'deductions_total','')::numeric,
    'details',p_photographie->'details'
  );
  insert into public.encheck_paie_bulletins_etablis
    (enterprise_id,employee_id,period_start,period_end,photographie,etabli_par)
  values(p_enterprise,p_employee,p_debut,p_fin,v_snapshot,v_admin)
  returning id,etabli_le into v_id,v_etabli_le;
  perform public.encheck_planning_periode_bulletin_proteger(
    p_enterprise,p_employee,p_debut,p_fin,'etablissement',v_id::text);
  return jsonb_build_object('id',v_id,'employee_id',p_employee,
    'period_start',p_debut,'period_end',p_fin,'etabli',true,'etabli_le',v_etabli_le);
end $$;

-- Lecture limitée aux administrateurs Paie autorisés; la photographie contient
-- des salaires et n'est jamais exposée au Planning ni aux managers.
create function public.encheck_paie_etablissements_lire_v1(
  p_enterprise uuid,p_debut date,p_fin date
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_admin uuid; v_role text;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or p_enterprise is null or v_role is null or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'Lecture des bulletins établis indisponible.' using errcode='42501';
  end if;
  if p_debut is null or p_fin is null or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin then
    raise exception 'Période invalide.' using errcode='22023';
  end if;
  return jsonb_build_object('etablissements',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',e.id,'employee_id',e.employee_id,'period_start',e.period_start,
      'period_end',e.period_end,'photographie',e.photographie,'etabli_par',e.etabli_par,
      'etabli_le',e.etabli_le,'payslip_id',r.payslip_id,'remis_par',r.remis_par,'remis_le',r.remis_le
    ) order by e.employee_id)
    from public.encheck_paie_bulletins_etablis e
    left join public.encheck_paie_bulletins_remis r on r.etablissement_id=e.id
    where e.enterprise_id=p_enterprise and e.period_start=p_debut and e.period_end=p_fin
  ),'[]'::jsonb));
end $$;

-- Remise exclusivement depuis la photographie immuable. La RPC est idempotente
-- après une réponse réseau ambiguë et partage le verrou salarié avec Planning;
-- aucune fiche déjà établie n'est recalculée ni remplacée ici.
create function public.encheck_paie_etablissement_remettre_v1(
  p_enterprise uuid,p_etablissement uuid
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_etabli public.encheck_paie_bulletins_etablis%rowtype;
  v_remise public.encheck_paie_bulletins_remis%rowtype;
  v_snapshot jsonb;
  v_payslip uuid;
  v_remis_le timestamptz;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or p_enterprise is null or p_etablissement is null or v_role is null
    or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'Remise du bulletin établi indisponible.' using errcode='42501';
  end if;
  select * into v_etabli from public.encheck_paie_bulletins_etablis e
    where e.id=p_etablissement and e.enterprise_id=p_enterprise;
  if not found then raise exception 'Bulletin établi introuvable.' using errcode='42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended(
    'horaire-exception:'||v_etabli.enterprise_id::text||':'||v_etabli.employee_id::text,0));
  select * into v_remise from public.encheck_paie_bulletins_remis r
    where r.etablissement_id=p_etablissement;
  if found then
    return jsonb_build_object('remis',true,'deja_remis',true,
      'etablissement_id',p_etablissement,'employee_id',v_etabli.employee_id,
      'payslip_id',v_remise.payslip_id,'remis_le',v_remise.remis_le);
  end if;

  v_snapshot:=v_etabli.photographie;
  if jsonb_typeof(v_snapshot) is distinct from 'object'
    or v_snapshot->>'enterprise_id' is distinct from v_etabli.enterprise_id::text
    or v_snapshot->>'employee_id' is distinct from v_etabli.employee_id::text
    or v_snapshot->>'period_start' is distinct from v_etabli.period_start::text
    or v_snapshot->>'period_end' is distinct from v_etabli.period_end::text
    or nullif(btrim(v_snapshot->>'currency'),'') is null
    or jsonb_typeof(v_snapshot->'details') is distinct from 'object'
    or nullif(v_snapshot->>'gross_salary','') is null
    or nullif(v_snapshot->>'net_salary','') is null then
    raise exception 'Photographie du bulletin établi illisible.' using errcode='55000';
  end if;
  if exists(select 1 from public.encheck_planning_bulletin_periodes b
    where b.enterprise_id=v_etabli.enterprise_id and b.employee_id=v_etabli.employee_id
      and v_etabli.period_start<=b.period_end and v_etabli.period_end>=b.period_start
      and not (b.source_type='etablissement' and b.source_id=p_etablissement::text)) then
    raise exception 'Période couverte par un autre bulletin; remise bloquée.' using errcode='23505';
  end if;

  v_remis_le:=clock_timestamp();
  insert into public.employee_payslips (
    enterprise_id,employee_id,period_start,period_end,currency,gross_salary,net_salary,
    total_earnings,total_deductions,worked_days,worked_hours,overtime_hours,overtime_amount,
    absence_days,taxable_income,income_tax,employee_contributions,employer_contributions,
    bonuses_total,deductions_total,details,is_deleted,deleted_at,deleted_by,sent_by,status,sent_at
  ) values (
    v_etabli.enterprise_id,v_etabli.employee_id,v_etabli.period_start,v_etabli.period_end,
    v_snapshot->>'currency',(v_snapshot->>'gross_salary')::numeric,(v_snapshot->>'net_salary')::numeric,
    nullif(v_snapshot->>'total_earnings','')::numeric,nullif(v_snapshot->>'total_deductions','')::numeric,
    nullif(v_snapshot->>'worked_days','')::numeric,nullif(v_snapshot->>'worked_hours','')::numeric,
    nullif(v_snapshot->>'overtime_hours','')::numeric,nullif(v_snapshot->>'overtime_amount','')::numeric,
    nullif(v_snapshot->>'absence_days','')::numeric,nullif(v_snapshot->>'taxable_income','')::numeric,
    nullif(v_snapshot->>'income_tax','')::numeric,nullif(v_snapshot->>'employee_contributions','')::numeric,
    nullif(v_snapshot->>'employer_contributions','')::numeric,nullif(v_snapshot->>'bonuses_total','')::numeric,
    nullif(v_snapshot->>'deductions_total','')::numeric,v_snapshot->'details',false,null,null,
    v_admin,'sent',v_remis_le
  ) returning id into v_payslip;
  insert into public.encheck_paie_bulletins_remis(etablissement_id,payslip_id,remis_par,remis_le)
  values(p_etablissement,v_payslip,v_admin,v_remis_le);
  return jsonb_build_object('remis',true,'deja_remis',false,
    'etablissement_id',p_etablissement,'employee_id',v_etabli.employee_id,
    'payslip_id',v_payslip,'remis_le',v_remis_le);
end $$;

create function public.encheck_planning_historique_immuable()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin raise exception 'Historique immuable.' using errcode='55000'; end $$;
create trigger encheck_planning_regles_historique_immuable_trg
  before update or delete on public.encheck_planning_regles_historique
  for each row execute function public.encheck_planning_historique_immuable();
create trigger encheck_planning_exception_historique_immuable_trg
  before update or delete on public.encheck_planning_exception_historique
  for each row execute function public.encheck_planning_historique_immuable();
revoke all on function public.encheck_planning_historique_immuable() from public,anon,authenticated;


revoke all on function public.encheck_planning_regles_v1_lire(uuid),
  public.encheck_planning_regles_v1_enregistrer(uuid,integer,integer),
  public.encheck_horaire_exception_datee_lire(uuid,uuid,date,date),
  public.encheck_horaire_exception_datee_enregistrer(uuid,uuid,jsonb),
  public.encheck_planning_correction_v1_preparer(uuid,uuid,date),
  public.encheck_planning_exceptions_datees_v1_preparer(uuid,uuid,jsonb),
  public.encheck_planning_exceptions_datees_v1_enregistrer(uuid,uuid,jsonb,text,boolean),
  public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean),
  public.encheck_planning_exception_historique_lire(uuid,uuid,date,date),
  public.encheck_paie_bulletin_etablir_v1(uuid,uuid,date,date,jsonb),
  public.encheck_paie_etablissements_lire_v1(uuid,date,date),
  public.encheck_paie_etablissement_remettre_v1(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.encheck_planning_regles_v1_lire(uuid),
  public.encheck_planning_regles_v1_enregistrer(uuid,integer,integer),
  public.encheck_horaire_exception_datee_lire(uuid,uuid,date,date),
  public.encheck_horaire_exception_datee_enregistrer(uuid,uuid,jsonb),
  public.encheck_planning_correction_v1_preparer(uuid,uuid,date),
  public.encheck_planning_exceptions_datees_v1_preparer(uuid,uuid,jsonb),
  public.encheck_planning_exceptions_datees_v1_enregistrer(uuid,uuid,jsonb,text,boolean),
  public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean),
  public.encheck_planning_exception_historique_lire(uuid,uuid,date,date),
  public.encheck_paie_bulletin_etablir_v1(uuid,uuid,date,date,jsonb),
  public.encheck_paie_etablissements_lire_v1(uuid,date,date),
  public.encheck_paie_etablissement_remettre_v1(uuid,uuid)
  to authenticated;
notify pgrst,'reload schema';
commit;
