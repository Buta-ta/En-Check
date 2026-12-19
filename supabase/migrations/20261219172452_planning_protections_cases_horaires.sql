-- Verrouillage à la case (salarié + date), affichage de la paie établie,
-- historique des bascules et garde serveur des corrections d'horaires/pointages.
-- Dépend de 20261219172413_planning_exception_dates_et_protection_bulletins.sql.
-- Candidat de migration : ne pas appliquer au live sans validation explicite.
begin;

create table if not exists public.encheck_planning_case_verrous (
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  jour date not null,
  instantane jsonb not null check (jsonb_typeof(instantane) = 'object'),
  verrouille_par uuid not null references public.admins(id),
  verrouille_le timestamptz not null default clock_timestamp(),
  constraint encheck_planning_case_verrous_pk primary key (enterprise_id, employee_id, jour),
  constraint encheck_planning_case_verrous_date_valide check (isfinite(jour))
);
create index if not exists encheck_planning_case_verrous_lecture_idx
  on public.encheck_planning_case_verrous (enterprise_id, employee_id, jour);

create table if not exists public.encheck_planning_case_verrous_historique (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  jour date not null,
  action text not null check (action in ('verrouiller', 'deverrouiller')),
  acteur uuid not null references public.admins(id),
  motif text,
  instantane jsonb,
  cree_le timestamptz not null default clock_timestamp(),
  constraint encheck_planning_case_verrous_historique_date_valide check (isfinite(jour))
);
create index if not exists encheck_planning_case_verrous_historique_lecture_idx
  on public.encheck_planning_case_verrous_historique (enterprise_id, employee_id, jour, cree_le desc);

alter table public.encheck_planning_case_verrous enable row level security;
alter table public.encheck_planning_case_verrous_historique enable row level security;
revoke all on public.encheck_planning_case_verrous, public.encheck_planning_case_verrous_historique
  from public, anon, authenticated;
revoke all on sequence public.encheck_planning_case_verrous_historique_id_seq
  from public, anon, authenticated;

-- Le statut rouge n'est créé que par un événement d'établissement explicite.
-- Un bulletin uniquement envoyé/archivé reste protégé par précaution et porte
-- le libellé « Historique à vérifier » tant qu'aucun établissement n'est tracé.
create function public.encheck_planning_protections_lire(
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
      when v.jour is not null then 'verrouillee'
      else 'libre'
    end,
    'niveau',case
      when coalesce(b.etabli,false) then 'rouge'
      when coalesce(b.historique,false) then 'gris'
      when v.jour is not null then 'vert'
      else 'bleu'
    end,
    'libelle',case
      when coalesce(b.etabli,false) then 'Paie établie'
      when coalesce(b.historique,false) then 'Historique à vérifier'
      when v.jour is not null then 'Verrouillée pour la paie'
      else ''
    end,
    'peut_verrouiller',v_peut_ecrire and not coalesce(b.protege,false) and v.jour is null,
    'peut_deverrouiller',v_peut_ecrire and not coalesce(b.protege,false) and v.jour is not null,
    'instantane',case when v.jour is not null and not coalesce(b.protege,false) then v.instantane else null end,
    'modifie_le',case when v.jour is not null then v.verrouille_le else null end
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
  ) b on true;

  return jsonb_build_object('complet',true,'protection_active',true,
    'entreprise_id',p_enterprise,'employee_id',p_employee,'du',p_du,'au',p_au,'jours',v_jours);
end $$;

create function public.encheck_planning_verrou_case_ecrire(
  p_enterprise uuid, p_employee uuid, p_jour date, p_verrouille boolean,
  p_instantane jsonb, p_motif text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
  v_fuseau text;
  v_protege boolean;
  v_etablie boolean;
  v_historique boolean;
  v_existant public.encheck_planning_case_verrous%rowtype;
  v_debut time;
  v_fin time;
  v_pause_debut time;
  v_pause_fin time;
  v_duree integer;
  v_avant_pause integer;
  v_duree_pause integer;
begin
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin','super_admin','manager')
    or public.encheck_custom_role_id() is not null
    or p_enterprise is null or p_employee is null or p_jour is null or not isfinite(p_jour)
    or p_verrouille is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true
    or not exists(select 1 from public.employees e
      where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
    raise exception 'Verrouillage de case indisponible.' using errcode='42501';
  end if;
  if v_role='manager' and public.encheck_planning_manager_cible_autorise(p_enterprise,p_employee) is not true then
    raise exception 'Ce salarié ne relève pas de votre périmètre direct.' using errcode='42501';
  end if;
  if p_motif is not null and length(p_motif)>1000 then
    raise exception 'Motif trop long.' using errcode='22023';
  end if;
  if not p_verrouille and (p_motif is null or btrim(p_motif)='') then
    raise exception 'Un motif est obligatoire pour déverrouiller cette date.' using errcode='22023';
  end if;

  select e.timezone into v_fuseau from public.enterprises e
    where e.id=p_enterprise and e.module_planning is true;
  if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then
    raise exception 'Fuseau horaire ou module Planning indisponible.' using errcode='55000';
  end if;

  -- Même verrou salarié que l'établissement, la remise et les corrections.
  perform pg_advisory_xact_lock(hashtextextended(
    'horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));

  select coalesce(bool_or(b.source_type='etablissement'),false),
         coalesce(bool_or(b.source_type in ('bulletin','archive')),false),
         coalesce(bool_or(b.source_type in ('bulletin','archive','etablissement')),false)
    into v_etablie,v_historique,v_protege
    from public.encheck_planning_bulletin_periodes b
    where b.enterprise_id=p_enterprise and b.employee_id=p_employee
      and p_jour between b.period_start and b.period_end;

  if v_etablie then
    raise exception 'Paie établie : utilisez le parcours autorisé de correction, pas un simple déverrouillage.' using errcode='55000';
  end if;
  if v_historique then
    raise exception 'Statut historique à vérifier : le déverrouillage direct est bloqué.' using errcode='55000';
  end if;

  select * into v_existant from public.encheck_planning_case_verrous
    where enterprise_id=p_enterprise and employee_id=p_employee and jour=p_jour for update;

  if p_verrouille then
    if v_protege then raise exception 'Cette période est déjà protégée par la paie.' using errcode='55000'; end if;
    if found then
      return jsonb_build_object('enregistre',true,'deja_verrouille',true,
        'date',p_jour,'etat','verrouillee','niveau','vert','instantane',v_existant.instantane);
    end if;
    if jsonb_typeof(p_instantane) is distinct from 'object'
      or coalesce(p_instantane->>'etat','') not in ('travail','repos') then
      raise exception 'Un horaire affiché et lisible est requis pour verrouiller cette case.' using errcode='22023';
    end if;
    if p_instantane->>'etat'='travail' then
      if coalesce(p_instantane->>'debut','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(p_instantane->>'fin','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or jsonb_typeof(p_instantane->'pause') is distinct from 'boolean' then
        raise exception 'L’instantané de l’horaire est invalide.' using errcode='22023';
      end if;
      v_debut:=(p_instantane->>'debut')::time;
      v_fin:=(p_instantane->>'fin')::time;
      v_duree:=mod(extract(epoch from v_fin-v_debut)::integer+86400,86400);
      if v_duree=0 then raise exception 'Début et fin doivent être différents.' using errcode='22023'; end if;
      if (p_instantane->>'pause')::boolean then
        if coalesce(p_instantane->>'pause_debut','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or coalesce(p_instantane->>'pause_fin','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          raise exception 'La pause de l’instantané est incomplète.' using errcode='22023';
        end if;
        v_pause_debut:=(p_instantane->>'pause_debut')::time;
        v_pause_fin:=(p_instantane->>'pause_fin')::time;
        v_avant_pause:=mod(extract(epoch from v_pause_debut-v_debut)::integer+86400,86400);
        v_duree_pause:=mod(extract(epoch from v_pause_fin-v_pause_debut)::integer+86400,86400);
        if v_duree_pause=0 or v_avant_pause+v_duree_pause>v_duree then
          raise exception 'La pause de l’instantané doit rester dans le service.' using errcode='22023';
        end if;
      elsif p_instantane ? 'pause_debut' or p_instantane ? 'pause_fin' then
        raise exception 'Une pause désactivée ne peut contenir d’horaires.' using errcode='22023';
      end if;
    elsif p_instantane ? 'debut' or p_instantane ? 'fin' or p_instantane ? 'pause_debut' or p_instantane ? 'pause_fin' then
      raise exception 'Un repos ne peut contenir des horaires.' using errcode='22023';
    end if;
    if p_instantane->'titre' is not null and p_instantane->'titre'<>'null'::jsonb
      and (jsonb_typeof(p_instantane->'titre') is distinct from 'string'
        or length(p_instantane->>'titre')>60) then
      raise exception 'Titre de case invalide.' using errcode='22023';
    end if;
    if p_instantane->'couleur' is not null and p_instantane->'couleur'<>'null'::jsonb
      and (jsonb_typeof(p_instantane->'couleur') is distinct from 'string'
        or coalesce(p_instantane->>'couleur','') !~ '^#[0-9A-Fa-f]{6}$') then
      raise exception 'Couleur de case invalide.' using errcode='22023';
    end if;
    insert into public.encheck_planning_case_verrous
      (enterprise_id,employee_id,jour,instantane,verrouille_par)
    values(p_enterprise,p_employee,p_jour,p_instantane,v_admin);
    insert into public.encheck_planning_case_verrous_historique
      (enterprise_id,employee_id,jour,action,acteur,instantane)
    values(p_enterprise,p_employee,p_jour,'verrouiller',v_admin,p_instantane);
    return jsonb_build_object('enregistre',true,'date',p_jour,
      'etat','verrouillee','niveau','vert','instantane',p_instantane);
  end if;

  if v_protege then raise exception 'Cette période est protégée par la paie et ne peut pas être déverrouillée ici.' using errcode='55000'; end if;
  if not found then
    return jsonb_build_object('enregistre',true,'deja_deverrouillee',true,
      'date',p_jour,'etat','libre','niveau','bleu');
  end if;
  delete from public.encheck_planning_case_verrous
    where enterprise_id=p_enterprise and employee_id=p_employee and jour=p_jour;
  insert into public.encheck_planning_case_verrous_historique
    (enterprise_id,employee_id,jour,action,acteur,motif,instantane)
  values(p_enterprise,p_employee,p_jour,'deverrouiller',v_admin,nullif(btrim(p_motif),''),v_existant.instantane);
  return jsonb_build_object('enregistre',true,'date',p_jour,'etat','libre','niveau','bleu');
end $$;

create function public.encheck_planning_case_verrou_exception_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_ent uuid;
  v_emp uuid;
  v_jour date;
  v_role text;
  v_protege boolean;
begin
  if tg_op='DELETE' then v_ent:=old.enterprise_id; v_emp:=old.employee_id; v_jour:=old.date_travail;
  else v_ent:=new.enterprise_id; v_emp:=new.employee_id; v_jour:=new.date_travail; end if;
  if exists(select 1 from public.encheck_planning_case_verrous v
    where v.enterprise_id=v_ent and v.employee_id=v_emp and v.jour=v_jour) then
    select a.role into v_role from public.admins a
      where a.id=public.current_admin_id() and a.is_active is true;
    select exists(select 1 from public.encheck_planning_bulletin_periodes b
      where b.enterprise_id=v_ent and b.employee_id=v_emp and v_jour between b.period_start and b.period_end)
      into v_protege;
    -- Un verrou vert se lève d'abord par son toggle. Après établissement ou
    -- archive, seule la RPC de correction admin, qui exige motif/confirmation,
    -- peut traverser ce garde-fou. La table n'est jamais accessible au client.
    if not (v_protege and v_role in ('admin','super_admin')) then
      raise exception 'Case verrouillée pour la paie : déverrouillez-la avec un motif avant la correction.' using errcode='55000';
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;

drop trigger if exists encheck_planning_case_verrou_exception_guard_trg on public.encheck_horaire_exception_datee;
create trigger encheck_planning_case_verrou_exception_guard_trg
  before insert or update or delete on public.encheck_horaire_exception_datee
  for each row execute function public.encheck_planning_case_verrou_exception_guard();

create function public.encheck_planning_case_verrou_attendance_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_ent uuid;
  v_emp uuid;
  v_instant timestamptz;
  v_fuseau text;
  v_jour date;
begin
  if tg_op='UPDATE'
    and new.check_time is not distinct from old.check_time
    and new.check_type is not distinct from old.check_type
    and new.employee_id is not distinct from old.employee_id
    and new.enterprise_id is not distinct from old.enterprise_id then
    return new;
  end if;
  if tg_op='DELETE' then
    v_ent:=old.enterprise_id; v_emp:=old.employee_id; v_instant:=old.check_time;
  else
    v_ent:=new.enterprise_id; v_emp:=new.employee_id; v_instant:=new.check_time;
  end if;
  select e.timezone into v_fuseau from public.enterprises e where e.id=v_ent;
  if v_fuseau is null or not exists(select 1 from pg_timezone_names where name=v_fuseau) then
    raise exception 'Fuseau de pointage indisponible : correction bloquée.' using errcode='55000';
  end if;
  v_jour:=(v_instant at time zone v_fuseau)::date;
  if exists(select 1 from public.encheck_planning_case_verrous v
      where v.enterprise_id=v_ent and v.employee_id=v_emp and v.jour in (v_jour,v_jour-1))
    or exists(select 1 from public.encheck_planning_bulletin_periodes b
      where b.enterprise_id=v_ent and b.employee_id=v_emp
        and (v_jour between b.period_start and b.period_end
          or v_jour-1 between b.period_start and b.period_end)) then
    raise exception 'Période protégée : la correction de pointage est bloquée. Contactez un administrateur autorisé.' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;

drop trigger if exists encheck_planning_case_verrou_attendance_guard_trg on public.attendances;
create trigger encheck_planning_case_verrou_attendance_guard_trg
  before update or delete on public.attendances
  for each row execute function public.encheck_planning_case_verrou_attendance_guard();

create function public.encheck_planning_case_verrous_historique_immuable()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin raise exception 'Historique de verrouillage immuable.' using errcode='55000'; end $$;
revoke all on function public.encheck_planning_case_verrous_historique_immuable() from public,anon,authenticated;
create trigger encheck_planning_case_verrous_historique_immuable_trg
  before update or delete on public.encheck_planning_case_verrous_historique
  for each row execute function public.encheck_planning_case_verrous_historique_immuable();

revoke all on function public.encheck_planning_protections_lire(uuid,uuid,date,date),
  public.encheck_planning_verrou_case_ecrire(uuid,uuid,date,boolean,jsonb,text),
  public.encheck_planning_case_verrou_exception_guard(),
  public.encheck_planning_case_verrou_attendance_guard()
  from public,anon,authenticated;
grant execute on function public.encheck_planning_protections_lire(uuid,uuid,date,date),
  public.encheck_planning_verrou_case_ecrire(uuid,uuid,date,boolean,jsonb,text)
  to authenticated;
notify pgrst,'reload schema';
commit;
