-- Verrouillage de période Paie, confirmation de Planning invalidable et
-- gardes serveur communes aux horaires, titres, pointages et bulletins.
-- Dépend des migrations Planning déjà présentes dans l'historique Supabase.
-- CANDIDAT : ne pas appliquer en production sans validation explicite.
begin;

create table if not exists public.encheck_planning_paie_periode_verrous (
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  period_start date not null,
  period_end date not null,
  motif text not null check (length(btrim(motif)) between 1 and 1000),
  verrouille_par uuid not null references public.admins(id),
  verrouille_le timestamptz not null default clock_timestamp(),
  primary key (enterprise_id, employee_id, period_start, period_end),
  check (isfinite(period_start) and isfinite(period_end) and period_start <= period_end)
);
create index if not exists encheck_planning_paie_verrous_dates_idx
  on public.encheck_planning_paie_periode_verrous(enterprise_id, employee_id, period_start, period_end);

create table if not exists public.encheck_planning_paie_verrous_historique (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  period_start date not null,
  period_end date not null,
  action text not null check (action in ('verrouiller', 'deverrouiller', 'consomme')),
  acteur uuid references public.admins(id),
  motif text,
  source_type text check (source_type is null or source_type in ('bulletin', 'archive', 'etablissement')),
  cree_le timestamptz not null default clock_timestamp(),
  check (isfinite(period_start) and isfinite(period_end) and period_start <= period_end)
);
create index if not exists encheck_planning_paie_verrous_historique_idx
  on public.encheck_planning_paie_verrous_historique(enterprise_id, employee_id, period_start, period_end, cree_le desc);

create table if not exists public.encheck_planning_confirmations (
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  period_start date not null,
  period_end date not null,
  confirmation_id uuid not null default gen_random_uuid(),
  confirme_par uuid not null references public.admins(id),
  confirme_le timestamptz not null default clock_timestamp(),
  primary key (enterprise_id, employee_id, period_start, period_end),
  check (isfinite(period_start) and isfinite(period_end) and period_start <= period_end)
);
create index if not exists encheck_planning_confirmations_dates_idx
  on public.encheck_planning_confirmations(enterprise_id, employee_id, period_start, period_end);

create table if not exists public.encheck_planning_confirmation_historique (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  period_start date not null,
  period_end date not null,
  confirmation_id uuid not null,
  action text not null check (action in ('confirmer', 'invalider')),
  acteur uuid references public.admins(id),
  motif text,
  cree_le timestamptz not null default clock_timestamp(),
  check (isfinite(period_start) and isfinite(period_end) and period_start <= period_end)
);
create index if not exists encheck_planning_confirmation_historique_dates_idx
  on public.encheck_planning_confirmation_historique(enterprise_id, employee_id, period_start, period_end, cree_le desc);

-- Marqueur transactionnel privé : les gardes d'exception ne laissent passer
-- une écriture couverte par un événement de paie que lorsqu'elle est issue d'une
-- RPC de correction qui a validé motif, confirmation et droits. Il est supprimé
-- dans la même transaction avant le retour de la RPC.
create table if not exists public.encheck_planning_exception_write_context (
  transaction_id bigint not null,
  admin_id uuid not null references public.admins(id),
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  jour date not null,
  motif text,
  confirmation boolean not null,
  cree_le timestamptz not null default clock_timestamp(),
  primary key (transaction_id, enterprise_id, employee_id, jour),
  check (isfinite(jour))
);

alter table public.encheck_planning_exception_write_context enable row level security;
revoke all on public.encheck_planning_exception_write_context from public,anon,authenticated;

alter table public.encheck_planning_paie_periode_verrous enable row level security;
alter table public.encheck_planning_paie_verrous_historique enable row level security;
alter table public.encheck_planning_confirmations enable row level security;
alter table public.encheck_planning_confirmation_historique enable row level security;
revoke all on public.encheck_planning_paie_periode_verrous,
  public.encheck_planning_paie_verrous_historique,
  public.encheck_planning_confirmations,
  public.encheck_planning_confirmation_historique
  from public, anon, authenticated;
revoke all on sequence public.encheck_planning_paie_verrous_historique_id_seq,
  public.encheck_planning_confirmation_historique_id_seq from public, anon, authenticated;

create or replace function public.encheck_planning_protection_historique_immuable()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  raise exception 'Historique de protection immuable.' using errcode='55000';
end $$;
revoke all on function public.encheck_planning_protection_historique_immuable() from public,anon,authenticated;
create trigger encheck_planning_paie_verrous_historique_immuable_trg
  before update or delete on public.encheck_planning_paie_verrous_historique
  for each row execute function public.encheck_planning_protection_historique_immuable();
create trigger encheck_planning_confirmation_historique_immuable_trg
  before update or delete on public.encheck_planning_confirmation_historique
  for each row execute function public.encheck_planning_protection_historique_immuable();

-- Un seul prédicat côté base détermine si une date a une écriture protégée.
create function public.encheck_planning_jour_protege(
  p_enterprise uuid, p_employee uuid, p_jour date
) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select case when p_enterprise is null or p_employee is null or p_jour is null or not isfinite(p_jour) then true else
    exists(select 1 from public.encheck_planning_case_verrous v
      where v.enterprise_id=p_enterprise and v.employee_id=p_employee and v.jour=p_jour)
    or exists(select 1 from public.encheck_planning_paie_periode_verrous l
      where l.enterprise_id=p_enterprise and l.employee_id=p_employee
        and p_jour between l.period_start and l.period_end)
    or exists(select 1 from public.encheck_planning_bulletin_periodes b
      where b.enterprise_id=p_enterprise and b.employee_id=p_employee
        and p_jour between b.period_start and b.period_end)
  end
$$;
revoke all on function public.encheck_planning_jour_protege(uuid,uuid,date) from public,anon,authenticated;

create function public.encheck_planning_plage_protegee(
  p_enterprise uuid, p_employee uuid, p_du date, p_au date
) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select case when p_enterprise is null or p_employee is null or p_du is null or p_au is null or p_du>p_au then true else
    exists(select 1 from public.encheck_planning_case_verrous v
      where v.enterprise_id=p_enterprise and v.employee_id=p_employee and v.jour between p_du and p_au)
    or exists(select 1 from public.encheck_planning_paie_periode_verrous l
      where l.enterprise_id=p_enterprise and l.employee_id=p_employee
        and l.period_start<=p_au and l.period_end>=p_du)
    or exists(select 1 from public.encheck_planning_bulletin_periodes b
      where b.enterprise_id=p_enterprise and b.employee_id=p_employee
        and b.period_start<=p_au and b.period_end>=p_du)
  end
$$;
revoke all on function public.encheck_planning_plage_protegee(uuid,uuid,date,date) from public,anon,authenticated;

-- Une date métier peut contenir la sortie d'une garde commencée la veille.
create function public.encheck_planning_pointage_protege(
  p_enterprise uuid, p_employee uuid, p_jour date
) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select case when p_jour is null or not isfinite(p_jour) then true else
    public.encheck_planning_jour_protege(p_enterprise,p_employee,p_jour)
    or public.encheck_planning_jour_protege(p_enterprise,p_employee,p_jour-1)
  end
$$;
revoke all on function public.encheck_planning_pointage_protege(uuid,uuid,date) from public,anon,authenticated;

-- Lecture complète par date. La confirmation reste bleue et non bloquante;
-- les verrous Paie et de case sont verts; établissement et historique gardent
-- leurs états rouge et gris respectifs.
create or replace function public.encheck_planning_protections_lire(
  p_enterprise uuid, p_employee uuid, p_du date, p_au date
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_jours jsonb;
  v_peut_ecrire boolean;
begin
  v_admin := public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin','super_admin','manager')
    or public.encheck_custom_role_id() is not null
    or p_enterprise is null or p_employee is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or (v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true)
    or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise) then
    raise exception 'Lecture des protections Planning indisponible.' using errcode='42501';
  end if;
  if p_du is null or p_au is null or not isfinite(p_du) or not isfinite(p_au)
    or p_au<p_du or p_au-p_du>365 then
    raise exception 'Plage de dates invalide (maximum 366 jours).' using errcode='22023';
  end if;

  v_peut_ecrire := public.encheck_custom_role_id() is null
    and public.encheck_fiche_planning_autorise(p_enterprise,'create') is true
    and public.encheck_fiche_planning_autorise(p_enterprise,'update') is true
    and (v_role in ('admin','super_admin') or
      (v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is true));

  select coalesce(jsonb_agg(jsonb_build_object(
    'date',d.jour::date,
    'etat',case
      when coalesce(b.etabli,false) then 'etablie'
      when coalesce(b.historique,false) then 'historique_a_verifier'
      when coalesce(l.verrouille,false) or v.jour is not null then 'verrouillee'
      when coalesce(c.confirmee,false) then 'confirmee'
      else 'libre'
    end,
    'niveau',case
      when coalesce(b.etabli,false) then 'rouge'
      when coalesce(b.historique,false) then 'gris'
      when coalesce(l.verrouille,false) or v.jour is not null then 'vert'
      else 'bleu'
    end,
    'libelle',case
      when coalesce(b.etabli,false) then 'Paie établie'
      when coalesce(b.historique,false) then 'Historique à vérifier'
      when coalesce(l.verrouille,false) or v.jour is not null then 'Verrouillée pour la paie'
      when coalesce(c.confirmee,false) then 'Planning confirmé'
      else ''
    end,
    'peut_verrouiller',v_peut_ecrire and not coalesce(b.protege,false)
      and v.jour is null and not coalesce(l.verrouille,false),
    'peut_deverrouiller',v_peut_ecrire and not coalesce(b.protege,false)
      and v.jour is not null and not coalesce(l.verrouille,false),
    'instantane',case when v.jour is not null and not coalesce(b.protege,false)
      then v.instantane else null end,
    'modifie_le',case when v.jour is not null then v.verrouille_le else null end,
    'verrous_periode',coalesce(l.periodes,'[]'::jsonb)
  ) order by d.jour),'[]'::jsonb)
  into v_jours
  from generate_series(p_du,p_au,interval '1 day') d(jour)
  left join public.encheck_planning_case_verrous v
    on v.enterprise_id=p_enterprise and v.employee_id=p_employee and v.jour=d.jour::date
  left join lateral (
    select
      coalesce(bool_or(x.source_type='etablissement'),false) as etabli,
      coalesce(bool_or(x.source_type in ('bulletin','archive')),false) as historique,
      coalesce(bool_or(x.source_type in ('bulletin','archive','etablissement')),false) as protege
    from public.encheck_planning_bulletin_periodes x
    where x.enterprise_id=p_enterprise and x.employee_id=p_employee
      and d.jour::date between x.period_start and x.period_end
  ) b on true
  left join lateral (
    select coalesce(bool_or(x.period_start<=d.jour::date and x.period_end>=d.jour::date),false) as verrouille,
      coalesce(jsonb_agg(distinct jsonb_build_object('du',x.period_start,'au',x.period_end))
        filter(where x.enterprise_id is not null),'[]'::jsonb) as periodes
    from public.encheck_planning_paie_periode_verrous x
    where x.enterprise_id=p_enterprise and x.employee_id=p_employee
      and d.jour::date between x.period_start and x.period_end
  ) l on true
  left join lateral (
    select exists(select 1 from public.encheck_planning_confirmations x
      where x.enterprise_id=p_enterprise and x.employee_id=p_employee
        and d.jour::date between x.period_start and x.period_end) as confirmee
  ) c on true;

  return jsonb_build_object('complet',true,'protection_active',true,
    'verrous_periode_supportes',true,
    'entreprise_id',p_enterprise,'employee_id',p_employee,'du',p_du,'au',p_au,'jours',v_jours);
end $$;

create function public.encheck_planning_paie_verrouiller_v1(
  p_enterprise uuid, p_employee uuid, p_du date, p_au date,
  p_verrouiller boolean, p_motif text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_existant public.encheck_planning_paie_periode_verrous%rowtype;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or p_enterprise is null or public.admin_has_access_to_enterprise(p_enterprise) is not true
    or p_employee is null
    or not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
    raise exception 'Commande de protection Paie indisponible.' using errcode='42501';
  end if;
  if p_du is null or p_au is null or not isfinite(p_du) or not isfinite(p_au)
    or p_au<p_du or p_au-p_du>365 or p_verrouiller is null
    or p_motif is null or btrim(p_motif)='' or length(p_motif)>1000 then
    raise exception 'Période ou motif invalide.' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  if exists(select 1 from public.encheck_planning_bulletin_periodes b
    where b.enterprise_id=p_enterprise and b.employee_id=p_employee
      and p_du<=b.period_end and p_au>=b.period_start) then
    raise exception 'Bulletin, archive ou établissement déjà présent : le verrouillage Paie ne peut pas remplacer son état.' using errcode='55000';
  end if;

  select * into v_existant from public.encheck_planning_paie_periode_verrous l
    where l.enterprise_id=p_enterprise and l.employee_id=p_employee
      and l.period_start=p_du and l.period_end=p_au for update;
  if p_verrouiller then
    if found then
      return jsonb_build_object('enregistre',true,'complet',true,'deja_verrouillee',true,
        'entreprise_id',p_enterprise,'employee_id',p_employee,'du',p_du,'au',p_au,'etat','verrouillee');
    end if;
    if exists(select 1 from public.encheck_planning_paie_periode_verrous l
      where l.enterprise_id=p_enterprise and l.employee_id=p_employee
        and p_du<=l.period_end and p_au>=l.period_start) then
      raise exception 'Une autre période Paie chevauche cette plage.' using errcode='23505';
    end if;
    insert into public.encheck_planning_paie_periode_verrous
      (enterprise_id,employee_id,period_start,period_end,motif,verrouille_par)
    values(p_enterprise,p_employee,p_du,p_au,btrim(p_motif),v_admin);
    insert into public.encheck_planning_paie_verrous_historique
      (enterprise_id,employee_id,period_start,period_end,action,acteur,motif)
    values(p_enterprise,p_employee,p_du,p_au,'verrouiller',v_admin,btrim(p_motif));
    return jsonb_build_object('enregistre',true,'complet',true,
      'entreprise_id',p_enterprise,'employee_id',p_employee,'du',p_du,'au',p_au,'etat','verrouillee');
  end if;

  if not found then
    return jsonb_build_object('enregistre',true,'complet',true,'deja_deverrouillee',true,
      'entreprise_id',p_enterprise,'employee_id',p_employee,'du',p_du,'au',p_au,'etat','libre');
  end if;
  delete from public.encheck_planning_paie_periode_verrous
    where enterprise_id=p_enterprise and employee_id=p_employee
      and period_start=p_du and period_end=p_au;
  insert into public.encheck_planning_paie_verrous_historique
    (enterprise_id,employee_id,period_start,period_end,action,acteur,motif)
  values(p_enterprise,p_employee,p_du,p_au,'deverrouiller',v_admin,btrim(p_motif));
  return jsonb_build_object('enregistre',true,'complet',true,
    'entreprise_id',p_enterprise,'employee_id',p_employee,'du',p_du,'au',p_au,'etat','libre');
end $$;

create function public.encheck_planning_confirmer_v1(
  p_enterprise uuid, p_employee uuid, p_du date, p_au date
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_confirmation uuid;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin','super_admin','manager')
    or public.encheck_custom_role_id() is not null
    or p_enterprise is null or p_employee is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true
    or not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id
      where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true and ent.module_planning is true) then
    raise exception 'Confirmation Planning indisponible.' using errcode='42501';
  end if;
  if v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true then
    raise exception 'Ce salarié ne relève pas de votre périmètre direct.' using errcode='42501';
  end if;
  if p_du is null or p_au is null or not isfinite(p_du) or not isfinite(p_au)
    or p_au<p_du or p_au-p_du>365 then
    raise exception 'Période invalide.' using errcode='22023';
  end if;
  -- Prendre le verrou avant de lire les sources d'horaire : leurs triggers
  -- d'écriture prennent la même clé. Ainsi, aucune modification concurrente
  -- ne peut se glisser entre la vérification de la grille et l'insertion de la
  -- confirmation (qui serait sinon immédiatement périmée sans invalidation).
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  if not exists(select 1 from public.employee_schedules es
      where es.employee_id=p_employee and coalesce(es.is_active,true))
    and not exists(select 1 from public.work_schedules ws
      where ws.enterprise_id=p_enterprise and coalesce(ws.is_active,true) and coalesce(ws.is_default,false)
        and (ws.valide_du is null or ws.valide_du<=p_au)
        and (ws.valide_au is null or ws.valide_au>=p_du)) then
    raise exception 'Aucune affectation ni grille générale active à confirmer.' using errcode='55000';
  end if;

  if public.encheck_planning_plage_protegee(p_enterprise,p_employee,p_du,p_au) then
    raise exception 'La période contient une date protégée ou un historique de paie.' using errcode='55000';
  end if;
  insert into public.encheck_planning_confirmations
    (enterprise_id,employee_id,period_start,period_end,confirmation_id,confirme_par,confirme_le)
  values(p_enterprise,p_employee,p_du,p_au,gen_random_uuid(),v_admin,clock_timestamp())
  on conflict(enterprise_id,employee_id,period_start,period_end) do update set
    confirmation_id=excluded.confirmation_id,confirme_par=excluded.confirme_par,confirme_le=excluded.confirme_le
  returning confirmation_id into v_confirmation;
  insert into public.encheck_planning_confirmation_historique
    (enterprise_id,employee_id,period_start,period_end,confirmation_id,action,acteur)
  values(p_enterprise,p_employee,p_du,p_au,v_confirmation,'confirmer',v_admin);
  return jsonb_build_object('enregistre',true,'complet',true,
    'entreprise_id',p_enterprise,'employee_id',p_employee,'du',p_du,'au',p_au,
    'confirmation_id',v_confirmation,'etat','confirmee');
end $$;

-- Toute modification de la source d'horaire rend caduque la confirmation active.
create function public.encheck_planning_confirmation_invalider(
  p_enterprise uuid,p_employee uuid,p_du date,p_au date,p_motif text
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ligne record;
begin
  if p_enterprise is null or p_employee is null then return; end if;
  -- Sérialiser l'invalidation avec la confirmation : une confirmation en cours
  -- ne peut pas survivre à une modification concurrente de sa source horaire.
  perform pg_advisory_xact_lock(hashtextextended(
    'horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  for v_ligne in select c.* from public.encheck_planning_confirmations c
    where c.enterprise_id=p_enterprise and c.employee_id=p_employee
      and (p_du is null or c.period_end>=p_du) and (p_au is null or c.period_start<=p_au)
    order by c.period_start,c.period_end for update loop
    delete from public.encheck_planning_confirmations c
      where c.enterprise_id=v_ligne.enterprise_id and c.employee_id=v_ligne.employee_id
        and c.period_start=v_ligne.period_start and c.period_end=v_ligne.period_end;
    insert into public.encheck_planning_confirmation_historique
      (enterprise_id,employee_id,period_start,period_end,confirmation_id,action,acteur,motif)
    values(v_ligne.enterprise_id,v_ligne.employee_id,v_ligne.period_start,v_ligne.period_end,
      v_ligne.confirmation_id,'invalider',public.current_admin_id(),p_motif);
  end loop;
end $$;
revoke all on function public.encheck_planning_confirmation_invalider(uuid,uuid,date,date,text) from public,anon,authenticated;

create function public.encheck_planning_confirmation_invalider_trigger()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_emp uuid;
  v_ent uuid;
  v_schedule uuid;
  v_default boolean;
  v_raison text;
  v_ligne record;
begin
  if tg_table_name='encheck_horaire_exception_datee' then
    if tg_op<>'INSERT' then perform public.encheck_planning_confirmation_invalider(old.enterprise_id,old.employee_id,old.date_travail,old.date_travail,'Exception horaire modifiée'); end if;
    if tg_op<>'DELETE' then perform public.encheck_planning_confirmation_invalider(new.enterprise_id,new.employee_id,new.date_travail,new.date_travail,'Exception horaire modifiée'); end if;
  elsif tg_table_name='employee_schedules' then
    if tg_op<>'INSERT' and old.employee_id is not null then
      select e.enterprise_id into v_ent from public.employees e where e.id=old.employee_id;
      perform public.encheck_planning_confirmation_invalider(v_ent,old.employee_id,null,null,'Affectation horaire modifiée');
    end if;
    if tg_op<>'DELETE' and new.employee_id is not null then
      select e.enterprise_id into v_ent from public.employees e where e.id=new.employee_id;
      perform public.encheck_planning_confirmation_invalider(v_ent,new.employee_id,null,null,'Affectation horaire modifiée');
    end if;
  elsif tg_table_name='work_schedules' then
    if tg_op<>'INSERT' then
      v_schedule:=old.id; v_ent:=old.enterprise_id; v_default:=coalesce(old.is_default,false);
      v_raison:='Modèle horaire modifié';
      for v_ligne in select distinct c.employee_id from public.encheck_planning_confirmations c
        where c.enterprise_id=v_ent and (v_default or exists(select 1 from public.employee_schedules es
          where es.employee_id=c.employee_id and es.schedule_id=v_schedule and coalesce(es.is_active,true)))
        order by c.employee_id loop
        perform public.encheck_planning_confirmation_invalider(v_ent,v_ligne.employee_id,null,null,v_raison);
      end loop;
    end if;
    if tg_op<>'DELETE' then
      v_schedule:=new.id; v_ent:=new.enterprise_id; v_default:=coalesce(new.is_default,false);
      v_raison:='Modèle horaire modifié';
      for v_ligne in select distinct c.employee_id from public.encheck_planning_confirmations c
        where c.enterprise_id=v_ent and (v_default or exists(select 1 from public.employee_schedules es
          where es.employee_id=c.employee_id and es.schedule_id=v_schedule and coalesce(es.is_active,true)))
        order by c.employee_id loop
        perform public.encheck_planning_confirmation_invalider(v_ent,v_ligne.employee_id,null,null,v_raison);
      end loop;
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function public.encheck_planning_confirmation_invalider_trigger() from public,anon,authenticated;
create trigger encheck_planning_confirmation_exception_invalider_trg
  after insert or update or delete on public.encheck_horaire_exception_datee
  for each row execute function public.encheck_planning_confirmation_invalider_trigger();
create trigger encheck_planning_confirmation_affectation_invalider_trg
  after insert or update or delete on public.employee_schedules
  for each row execute function public.encheck_planning_confirmation_invalider_trigger();
create trigger encheck_planning_confirmation_modele_invalider_trg
  after insert or update or delete on public.work_schedules
  for each row execute function public.encheck_planning_confirmation_invalider_trigger();

-- Les verrous de période, les bulletins, les archives et le verrou case-level
-- sont tous vérifiés par le même prédicat de plage.
create function public.encheck_planning_horaires_protection_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_old_ent uuid;
  v_new_ent uuid;
  v_debut date;
  v_fin date;
  v_cle text;
begin
  if tg_table_name='employee_schedules' then
    if tg_op<>'INSERT' and coalesce(old.is_active,true) and old.employee_id is not null then
      select e.enterprise_id into v_old_ent from public.employees e where e.id=old.employee_id;
    end if;
    if tg_op<>'DELETE' and coalesce(new.is_active,true) and new.employee_id is not null then
      select e.enterprise_id into v_new_ent from public.employees e where e.id=new.employee_id;
    end if;

    -- Sérialiser chaque source d'horaire avec les commandes qui posent un
    -- verrou Paie ou un événement de bulletin, dans un ordre stable sur UPDATE.
    if tg_op='UPDATE' then
      for v_cle in
        select distinct c.cle from (values
          (case when v_old_ent is not null then v_old_ent::text||':'||old.employee_id::text end),
          (case when v_new_ent is not null then v_new_ent::text||':'||new.employee_id::text end)
        ) as c(cle) where c.cle is not null order by c.cle
      loop
        perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||v_cle,0));
      end loop;
    elsif tg_op='DELETE' and v_old_ent is not null then
      perform pg_advisory_xact_lock(hashtextextended(
        'horaire-exception:'||v_old_ent::text||':'||old.employee_id::text,0));
    elsif tg_op='INSERT' and v_new_ent is not null then
      perform pg_advisory_xact_lock(hashtextextended(
        'horaire-exception:'||v_new_ent::text||':'||new.employee_id::text,0));
    end if;

    if tg_op<>'INSERT' and v_old_ent is not null then
      -- employee_schedules n'a pas de dates d'effet en production : toute
      -- modification peut changer l'horaire affiché sur n'importe quelle date.
      v_debut:='-infinity'::date; v_fin:='infinity'::date;
      if public.encheck_planning_plage_protegee(v_old_ent,old.employee_id,v_debut,v_fin) then
        raise exception 'Affectation horaire protégée par la paie : écriture bloquée.' using errcode='55000';
      end if;
    end if;
    if tg_op<>'DELETE' and v_new_ent is not null then
      v_debut:='-infinity'::date; v_fin:='infinity'::date;
      if public.encheck_planning_plage_protegee(v_new_ent,new.employee_id,v_debut,v_fin) then
        raise exception 'Affectation horaire protégée par la paie : écriture bloquée.' using errcode='55000';
      end if;
    end if;
  elsif tg_table_name='work_schedules' then
    if tg_op<>'INSERT' then
      if coalesce(old.is_active,true) then
        perform public.encheck_planning_verifier_modele_protege(old.id,old.enterprise_id,old.valide_du,old.valide_au,old.is_default);
      end if;
    end if;
    if tg_op<>'DELETE' then
      if coalesce(new.is_active,true) then
        perform public.encheck_planning_verifier_modele_protege(new.id,new.enterprise_id,new.valide_du,new.valide_au,new.is_default);
      end if;
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;

create function public.encheck_planning_verifier_modele_protege(
  p_schedule uuid,p_enterprise uuid,p_debut date,p_fin date,p_default boolean
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ligne record; v_debut date; v_fin date;
begin
  if p_schedule is null or p_enterprise is null then
    raise exception 'Modèle horaire illisible : écriture bloquée.' using errcode='55000';
  end if;
  for v_ligne in select es.employee_id,
      coalesce(p_debut,'-infinity'::date) as du,
      coalesce(p_fin,'infinity'::date) as au
    from public.employee_schedules es join public.employees e on e.id=es.employee_id
    where es.schedule_id=p_schedule and coalesce(es.is_active,true) and e.enterprise_id=p_enterprise
    order by es.employee_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(
      'horaire-exception:'||p_enterprise::text||':'||v_ligne.employee_id::text,0));
    if v_ligne.du<=v_ligne.au and public.encheck_planning_plage_protegee(p_enterprise,v_ligne.employee_id,v_ligne.du,v_ligne.au) then
      raise exception 'Modèle horaire affecté à une période protégée par la paie.' using errcode='55000';
    end if;
  end loop;
  if coalesce(p_default,false) then
    for v_ligne in select e.id as employee_id from public.employees e
      where e.enterprise_id=p_enterprise and coalesce(e.is_active,true)
        and not exists(select 1 from public.employee_schedules es
          where es.employee_id=e.id and coalesce(es.is_active,true))
      order by e.id
    loop
      perform pg_advisory_xact_lock(hashtextextended(
        'horaire-exception:'||p_enterprise::text||':'||v_ligne.employee_id::text,0));
      v_debut:=coalesce(p_debut,'-infinity'::date); v_fin:=coalesce(p_fin,'infinity'::date);
      if public.encheck_planning_plage_protegee(p_enterprise,v_ligne.employee_id,v_debut,v_fin) then
        raise exception 'Modèle par défaut applicable à une période protégée par la paie.' using errcode='55000';
      end if;
    end loop;
  end if;
end $$;
revoke all on function public.encheck_planning_verifier_modele_protege(uuid,uuid,date,date,boolean) from public,anon,authenticated;
revoke all on function public.encheck_planning_horaires_protection_guard() from public,anon,authenticated;
create trigger encheck_planning_horaires_protection_guard_trg
  before insert or update or delete on public.employee_schedules
  for each row execute function public.encheck_planning_horaires_protection_guard();
create trigger encheck_planning_modeles_protection_guard_trg
  before insert or update or delete on public.work_schedules
  for each row execute function public.encheck_planning_horaires_protection_guard();

create function public.encheck_planning_horaires_truncate_guard()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  raise exception 'TRUNCATE interdit sur les sources horaires protégées.' using errcode='55000';
end $$;
revoke all on function public.encheck_planning_horaires_truncate_guard() from public,anon,authenticated;
create trigger encheck_planning_employee_schedules_truncate_guard_trg
  before truncate on public.employee_schedules for each statement
  execute function public.encheck_planning_horaires_truncate_guard();
create trigger encheck_planning_work_schedules_truncate_guard_trg
  before truncate on public.work_schedules for each statement
  execute function public.encheck_planning_horaires_truncate_guard();

-- Le titre et la couleur sont des métadonnées de la même case protégée :
-- leur contrôle côté client ne remplace jamais cette garde de table/RPC.
create function public.encheck_planning_titre_protection_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_cle text;
begin
  -- Un titre écrit en même temps qu'un verrou doit être ordonné avec lui.
  if tg_op='UPDATE' then
    for v_cle in
      select distinct c.cle from (values
        (case when old.enterprise_id is not null and old.employee_id is not null
          then old.enterprise_id::text||':'||old.employee_id::text end),
        (case when new.enterprise_id is not null and new.employee_id is not null
          then new.enterprise_id::text||':'||new.employee_id::text end)
      ) as c(cle) where c.cle is not null order by c.cle
    loop
      perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||v_cle,0));
    end loop;
  elsif tg_op='INSERT' and new.enterprise_id is not null and new.employee_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(
      'horaire-exception:'||new.enterprise_id::text||':'||new.employee_id::text,0));
  elsif tg_op='DELETE' and old.enterprise_id is not null and old.employee_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(
      'horaire-exception:'||old.enterprise_id::text||':'||old.employee_id::text,0));
  end if;

  if tg_op='INSERT' then
    if public.encheck_planning_jour_protege(new.enterprise_id,new.employee_id,new.date_travail) then
      raise exception 'Case protégée par la paie : le titre ne peut pas être modifié.' using errcode='55000';
    end if;
  elsif tg_op='DELETE' then
    if public.encheck_planning_jour_protege(old.enterprise_id,old.employee_id,old.date_travail) then
      raise exception 'Case protégée par la paie : le titre ne peut pas être modifié.' using errcode='55000';
    end if;
  else
    if public.encheck_planning_jour_protege(old.enterprise_id,old.employee_id,old.date_travail) then
      raise exception 'Case protégée par la paie : le titre ne peut pas être modifié.' using errcode='55000';
    end if;
    if public.encheck_planning_jour_protege(new.enterprise_id,new.employee_id,new.date_travail) then
      raise exception 'Case protégée par la paie : le titre ne peut pas être modifié.' using errcode='55000';
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function public.encheck_planning_titre_protection_guard() from public,anon,authenticated;
create trigger encheck_planning_titre_protection_guard_trg
  before insert or update or delete on public.encheck_planning_titres_cartes
  for each row execute function public.encheck_planning_titre_protection_guard();

-- La table de registre reçoit aussi les bulletins remis/archivés. Une période
-- verrouillée exactement est consommée dans l'audit au premier événement durable.
create function public.encheck_planning_paie_verrou_consomme_apres_registre()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_lock record;
begin
  if new.source_type not in ('bulletin','archive','etablissement') then return new; end if;
  if new.enterprise_id is null or new.employee_id is null then
    raise exception 'Événement de paie illisible : verrouillage bloqué.' using errcode='55000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    'horaire-exception:'||new.enterprise_id::text||':'||new.employee_id::text,0));
  if exists(select 1 from public.encheck_planning_paie_periode_verrous l
    where l.enterprise_id=new.enterprise_id and l.employee_id=new.employee_id
      and l.period_start<=new.period_end and l.period_end>=new.period_start
      and (l.period_start<>new.period_start or l.period_end<>new.period_end)) then
    raise exception 'Un événement durable de paie doit correspondre exactement au verrou de période.' using errcode='55000';
  end if;
  for v_lock in select l.* from public.encheck_planning_paie_periode_verrous l
    where l.enterprise_id=new.enterprise_id and l.employee_id=new.employee_id
      and l.period_start=new.period_start and l.period_end=new.period_end for update loop
    delete from public.encheck_planning_paie_periode_verrous l
      where l.enterprise_id=v_lock.enterprise_id and l.employee_id=v_lock.employee_id
        and l.period_start=v_lock.period_start and l.period_end=v_lock.period_end;
    insert into public.encheck_planning_paie_verrous_historique
      (enterprise_id,employee_id,period_start,period_end,action,acteur,motif,source_type)
    values(v_lock.enterprise_id,v_lock.employee_id,v_lock.period_start,v_lock.period_end,
      'consomme',public.current_admin_id(),'Période couverte par un événement durable de paie.',new.source_type);
  end loop;
  return new;
end $$;
revoke all on function public.encheck_planning_paie_verrou_consomme_apres_registre() from public,anon,authenticated;
create trigger encheck_planning_paie_verrou_consomme_apres_registre_trg
  after insert on public.encheck_planning_bulletin_periodes
  for each row execute function public.encheck_planning_paie_verrou_consomme_apres_registre();

-- Le code historique des deux RPC d'exception conserve ses validations de
-- droits, de version, de fenêtre de correction, de motif et de confirmation.
-- On le rend privé, puis on l'appelle via une enveloppe transactionnelle : le
-- marqueur ne peut exister que pendant l'appel de ces chemins validés.
alter function public.encheck_planning_exceptions_datees_v1_enregistrer(uuid,uuid,jsonb,text,boolean)
  rename to encheck_planning_exceptions_datees_v1_enregistrer_interne;
alter function public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean)
  rename to encheck_planning_exception_corriger_v1_interne;
revoke all on function public.encheck_planning_exceptions_datees_v1_enregistrer_interne(uuid,uuid,jsonb,text,boolean),
  public.encheck_planning_exception_corriger_v1_interne(uuid,uuid,date,integer,text,jsonb,text,boolean)
  from public,anon,authenticated;

create function public.encheck_planning_exceptions_datees_v1_enregistrer(
  p_enterprise uuid,p_employee uuid,p_jours jsonb,p_motif text,p_confirmation boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid:=public.current_admin_id();
  v_item jsonb;
  v_jour date;
  v_reponse jsonb;
begin
  if v_admin is not null and p_enterprise is not null and p_employee is not null
    and jsonb_typeof(p_jours)='array' then
    for v_item in select value from jsonb_array_elements(p_jours) loop
      if jsonb_typeof(v_item)='object'
        and coalesce(v_item->>'date','') ~ '^\d{4}-\d{2}-\d{2}$' then
        v_jour:=(v_item->>'date')::date;
        if isfinite(v_jour) then
          insert into public.encheck_planning_exception_write_context
            (transaction_id,admin_id,enterprise_id,employee_id,jour,motif,confirmation)
          values(txid_current(),v_admin,p_enterprise,p_employee,v_jour,p_motif,coalesce(p_confirmation,false))
          on conflict(transaction_id,enterprise_id,employee_id,jour) do update set
            admin_id=excluded.admin_id,motif=excluded.motif,confirmation=excluded.confirmation,
            cree_le=clock_timestamp();
        end if;
      end if;
    end loop;
  end if;
  v_reponse:=public.encheck_planning_exceptions_datees_v1_enregistrer_interne(
    p_enterprise,p_employee,p_jours,p_motif,p_confirmation);
  delete from public.encheck_planning_exception_write_context
    where transaction_id=txid_current() and admin_id=v_admin
      and enterprise_id=p_enterprise and employee_id=p_employee;
  return v_reponse;
end $$;

create function public.encheck_planning_exception_corriger_v1(
  p_enterprise uuid,p_employee uuid,p_jour date,p_revision integer,
  p_etat text,p_horaire jsonb,p_motif text,p_confirmation boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid:=public.current_admin_id();
  v_reponse jsonb;
begin
  if v_admin is not null and p_enterprise is not null and p_employee is not null
    and p_jour is not null and isfinite(p_jour) then
    insert into public.encheck_planning_exception_write_context
      (transaction_id,admin_id,enterprise_id,employee_id,jour,motif,confirmation)
    values(txid_current(),v_admin,p_enterprise,p_employee,p_jour,p_motif,coalesce(p_confirmation,false))
    on conflict(transaction_id,enterprise_id,employee_id,jour) do update set
      admin_id=excluded.admin_id,motif=excluded.motif,confirmation=excluded.confirmation,
      cree_le=clock_timestamp();
  end if;
  v_reponse:=public.encheck_planning_exception_corriger_v1_interne(
    p_enterprise,p_employee,p_jour,p_revision,p_etat,p_horaire,p_motif,p_confirmation);
  delete from public.encheck_planning_exception_write_context
    where transaction_id=txid_current() and admin_id=v_admin
      and enterprise_id=p_enterprise and employee_id=p_employee and jour=p_jour;
  return v_reponse;
end $$;

-- Une case horaire et un pointage ordinaire ne traversent jamais un verrou Paie,
-- une ligne de bulletin/archive, ni un établissement durable. La correction
-- rétroactive d'une exception reste uniquement dans sa RPC dédiée, avec motif
-- et confirmation; les écritures directes restent refusées.
create function public.encheck_planning_exception_correction_autorisee(
  p_enterprise uuid,p_employee uuid,p_jour date
) returns boolean language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid:=public.current_admin_id();
  v_role text;
begin
  if p_enterprise is null or p_employee is null or p_jour is null or not isfinite(p_jour)
    or v_admin is null or public.encheck_custom_role_id() is not null then
    return false;
  end if;
  select a.role into v_role from public.admins a
    where a.id=v_admin and a.is_active is true;
  if v_role not in ('admin','super_admin') then return false; end if;
  -- Un verrou de case ou de période, sans événement paie, se lève par sa
  -- commande dédiée. Seul un bulletin/archivage/établissement autorise la RPC
  -- de correction, qui doit apporter motif et confirmation dans ce txid.
  if not exists(select 1 from public.encheck_planning_bulletin_periodes b
      where b.enterprise_id=p_enterprise and b.employee_id=p_employee
        and p_jour between b.period_start and b.period_end) then
    return false;
  end if;
  return exists(select 1 from public.encheck_planning_exception_write_context c
    where c.transaction_id=txid_current() and c.admin_id=v_admin
      and c.enterprise_id=p_enterprise and c.employee_id=p_employee and c.jour=p_jour
      and c.confirmation is true and nullif(btrim(c.motif),'') is not null);
end $$;
revoke all on function public.encheck_planning_exception_correction_autorisee(uuid,uuid,date)
  from public,anon,authenticated;

create or replace function public.encheck_planning_case_verrou_exception_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_cle text;
begin
  -- Le verrou de salarié est partagé avec les commandes Paie et les corrections
  -- RPC. L'ordre lexical évite un deadlock lorsqu'une ligne change de cible.
  if tg_op='UPDATE' then
    for v_cle in
      select distinct c.cle from (values
        (case when old.enterprise_id is not null and old.employee_id is not null
          then old.enterprise_id::text||':'||old.employee_id::text end),
        (case when new.enterprise_id is not null and new.employee_id is not null
          then new.enterprise_id::text||':'||new.employee_id::text end)
      ) as c(cle) where c.cle is not null order by c.cle
    loop
      perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||v_cle,0));
    end loop;
  elsif tg_op='INSERT' and new.enterprise_id is not null and new.employee_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(
      'horaire-exception:'||new.enterprise_id::text||':'||new.employee_id::text,0));
  elsif tg_op='DELETE' and old.enterprise_id is not null and old.employee_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(
      'horaire-exception:'||old.enterprise_id::text||':'||old.employee_id::text,0));
  end if;

  if tg_op='INSERT' then
    if public.encheck_planning_jour_protege(new.enterprise_id,new.employee_id,new.date_travail)
      and public.encheck_planning_exception_correction_autorisee(new.enterprise_id,new.employee_id,new.date_travail) is not true then
      raise exception 'Case ou période protégée : seule la correction autorisée avec motif et confirmation peut la modifier.' using errcode='55000';
    end if;
  elsif tg_op='DELETE' then
    if public.encheck_planning_jour_protege(old.enterprise_id,old.employee_id,old.date_travail)
      and public.encheck_planning_exception_correction_autorisee(old.enterprise_id,old.employee_id,old.date_travail) is not true then
      raise exception 'Case ou période protégée : seule la correction autorisée avec motif et confirmation peut la modifier.' using errcode='55000';
    end if;
  else
    if public.encheck_planning_jour_protege(old.enterprise_id,old.employee_id,old.date_travail)
      and public.encheck_planning_exception_correction_autorisee(old.enterprise_id,old.employee_id,old.date_travail) is not true then
      raise exception 'Case ou période protégée : seule la correction autorisée avec motif et confirmation peut la modifier.' using errcode='55000';
    end if;
    if public.encheck_planning_jour_protege(new.enterprise_id,new.employee_id,new.date_travail)
      and public.encheck_planning_exception_correction_autorisee(new.enterprise_id,new.employee_id,new.date_travail) is not true then
      raise exception 'Case ou période protégée : seule la correction autorisée avec motif et confirmation peut la modifier.' using errcode='55000';
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;

create or replace function public.encheck_planning_case_verrou_attendance_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_fuseau text;
  v_jour date;
  v_cle text;
begin
  if tg_op='UPDATE' then
    if to_jsonb(new) is not distinct from to_jsonb(old) then return new; end if;
    for v_cle in
      select distinct c.cle from (values
        (case when old.enterprise_id is not null and old.employee_id is not null
          then old.enterprise_id::text||':'||old.employee_id::text end),
        (case when new.enterprise_id is not null and new.employee_id is not null
          then new.enterprise_id::text||':'||new.employee_id::text end)
      ) as c(cle) where c.cle is not null order by c.cle
    loop
      perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||v_cle,0));
    end loop;
  elsif tg_op='INSERT' and new.enterprise_id is not null and new.employee_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(
      'horaire-exception:'||new.enterprise_id::text||':'||new.employee_id::text,0));
  elsif tg_op='DELETE' and old.enterprise_id is not null and old.employee_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(
      'horaire-exception:'||old.enterprise_id::text||':'||old.employee_id::text,0));
  end if;

  if tg_op='INSERT' then
    select e.timezone into v_fuseau from public.enterprises e where e.id=new.enterprise_id;
    if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then
      raise exception 'Fuseau de pointage indisponible : écriture bloquée.' using errcode='55000';
    end if;
    if new.employee_id is null or new.check_time is null then
      raise exception 'Pointage illisible : écriture bloquée.' using errcode='55000';
    end if;
    v_jour:=(new.check_time at time zone v_fuseau)::date;
    if public.encheck_planning_pointage_protege(new.enterprise_id,new.employee_id,v_jour) then
      raise exception 'Période protégée : écriture de pointage bloquée côté serveur.' using errcode='55000';
    end if;
  elsif tg_op='DELETE' then
    select e.timezone into v_fuseau from public.enterprises e where e.id=old.enterprise_id;
    if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then
      raise exception 'Fuseau de pointage indisponible : correction bloquée.' using errcode='55000';
    end if;
    if old.employee_id is null or old.check_time is null then
      raise exception 'Pointage illisible : correction bloquée.' using errcode='55000';
    end if;
    v_jour:=(old.check_time at time zone v_fuseau)::date;
    if public.encheck_planning_pointage_protege(old.enterprise_id,old.employee_id,v_jour) then
      raise exception 'Période protégée : écriture de pointage bloquée côté serveur.' using errcode='55000';
    end if;
  else
    select e.timezone into v_fuseau from public.enterprises e where e.id=old.enterprise_id;
    if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then
      raise exception 'Fuseau de pointage indisponible : correction bloquée.' using errcode='55000';
    end if;
    if old.employee_id is null or old.check_time is null then
      raise exception 'Pointage illisible : correction bloquée.' using errcode='55000';
    end if;
    v_jour:=(old.check_time at time zone v_fuseau)::date;
    if public.encheck_planning_pointage_protege(old.enterprise_id,old.employee_id,v_jour) then
      raise exception 'Période protégée : écriture de pointage bloquée côté serveur.' using errcode='55000';
    end if;

    select e.timezone into v_fuseau from public.enterprises e where e.id=new.enterprise_id;
    if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then
      raise exception 'Fuseau de pointage indisponible : écriture bloquée.' using errcode='55000';
    end if;
    if new.employee_id is null or new.check_time is null then
      raise exception 'Pointage illisible : écriture bloquée.' using errcode='55000';
    end if;
    v_jour:=(new.check_time at time zone v_fuseau)::date;
    if public.encheck_planning_pointage_protege(new.enterprise_id,new.employee_id,v_jour) then
      raise exception 'Période protégée : écriture de pointage bloquée côté serveur.' using errcode='55000';
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;

drop trigger if exists encheck_planning_case_verrou_exception_guard_trg on public.encheck_horaire_exception_datee;
create trigger encheck_planning_case_verrou_exception_guard_trg
  before insert or update or delete on public.encheck_horaire_exception_datee
  for each row execute function public.encheck_planning_case_verrou_exception_guard();
drop trigger if exists encheck_planning_case_verrou_attendance_guard_trg on public.attendances;
create trigger encheck_planning_case_verrou_attendance_guard_trg
  before insert or update or delete on public.attendances
  for each row execute function public.encheck_planning_case_verrou_attendance_guard();

create function public.encheck_planning_attendances_truncate_guard()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  raise exception 'TRUNCATE interdit sur les pointages protégés.' using errcode='55000';
end $$;
revoke all on function public.encheck_planning_attendances_truncate_guard() from public,anon,authenticated;
create trigger encheck_planning_attendances_truncate_guard_trg
  before truncate on public.attendances for each statement
  execute function public.encheck_planning_attendances_truncate_guard();

-- L'établissement durable reçoit lui aussi une confirmation explicite côté RPC.
-- L'ancien endpoint 5 paramètres est retiré aux clients pour éviter tout bypass.
revoke all on function public.encheck_paie_bulletin_etablir_v1(uuid,uuid,date,date,jsonb)
  from public,anon,authenticated;
create function public.encheck_paie_bulletin_etablir_v2(
  p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,
  p_photographie jsonb,p_confirmation_explicit boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
begin
  if p_confirmation_explicit is distinct from true then
    raise exception 'La confirmation explicite de l’aperçu est obligatoire avant l’établissement.' using errcode='22023';
  end if;
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or p_enterprise is null or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'Établissement indisponible.' using errcode='42501';
  end if;
  if p_employee is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or not exists(select 1 from public.employees e
      where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
    raise exception 'Périmètre ou période du bulletin invalide.' using errcode='22023';
  end if;

  -- Même verrou salarié que les RPC de confirmation, de verrouillage et les
  -- événements Paie. Un verrou de case ou une autre plage verrouillée ne peut
  -- pas être contourné par l'appel direct de cette RPC.
  perform pg_advisory_xact_lock(hashtextextended(
    'horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  if exists(select 1 from public.encheck_planning_case_verrous v
    where v.enterprise_id=p_enterprise and v.employee_id=p_employee
      and v.jour between p_debut and p_fin) then
    raise exception 'Une date est verrouillée au Planning : déverrouillez-la explicitement avant l’établissement.' using errcode='55000';
  end if;
  if exists(select 1 from public.encheck_planning_paie_periode_verrous l
    where l.enterprise_id=p_enterprise and l.employee_id=p_employee
      and l.period_start<=p_fin and l.period_end>=p_debut
      and (l.period_start<>p_debut or l.period_end<>p_fin)) then
    raise exception 'Un verrou Paie chevauche la période sans lui correspondre exactement.' using errcode='55000';
  end if;
  return public.encheck_paie_bulletin_etablir_v1(p_enterprise,p_employee,p_debut,p_fin,p_photographie);
end $$;

-- Seule la nouvelle RPC peut établir; la photographie, les droits/MFA, le
-- verrou salarié, l'absence de conflit de période et les montants restent contrôlés.
revoke all on function public.encheck_planning_protections_lire(uuid,uuid,date,date),
  public.encheck_planning_paie_verrouiller_v1(uuid,uuid,date,date,boolean,text),
  public.encheck_planning_confirmer_v1(uuid,uuid,date,date),
  public.encheck_planning_exceptions_datees_v1_enregistrer(uuid,uuid,jsonb,text,boolean),
  public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean),
  public.encheck_planning_jour_protege(uuid,uuid,date),
  public.encheck_planning_plage_protegee(uuid,uuid,date,date),
  public.encheck_planning_pointage_protege(uuid,uuid,date),
  public.encheck_planning_case_verrou_exception_guard(),
  public.encheck_planning_exception_correction_autorisee(uuid,uuid,date),
  public.encheck_planning_case_verrou_attendance_guard(),
  public.encheck_planning_paie_verrou_consomme_apres_registre(),
  public.encheck_paie_bulletin_etablir_v2(uuid,uuid,date,date,jsonb,boolean)
  from public,anon,authenticated;
grant execute on function public.encheck_planning_protections_lire(uuid,uuid,date,date),
  public.encheck_planning_paie_verrouiller_v1(uuid,uuid,date,date,boolean,text),
  public.encheck_planning_confirmer_v1(uuid,uuid,date,date),
  public.encheck_planning_exceptions_datees_v1_enregistrer(uuid,uuid,jsonb,text,boolean),
  public.encheck_planning_exception_corriger_v1(uuid,uuid,date,integer,text,jsonb,text,boolean),
  public.encheck_paie_bulletin_etablir_v2(uuid,uuid,date,date,jsonb,boolean)
  to authenticated;

-- La version enregistrée en production sous un identifiant historique ne
-- borne pas la lecture des exceptions d'un manager à ses collaborateurs directs.
-- Réconcilier cette RPC ici afin que le correctif soit appliqué avec les verrous.
create or replace function public.encheck_horaire_exception_datee_lire(
  p_enterprise uuid, p_employee uuid, p_du date, p_au date
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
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
notify pgrst,'reload schema';
commit;
