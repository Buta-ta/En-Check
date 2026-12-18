-- RECETTE PRIVÉE sur le planning existant, sans transition versionnée.
-- Ne pas déployer : lecteurs Pointage, paie et anciens écrivains restent à raccorder.
-- Aucun droit client accordé ; les tests ne valident pas les autorisations réelles.
begin;
create table public.encheck_planning_cases (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid references public.employees(id),
  jour date not null check (isfinite(jour)),
  actif boolean not null,
  reprise_general boolean not null default false,
  debut time,
  fin time,
  pause boolean not null,
  pause_debut time,
  pause_fin time,
  couleur text check (couleur is null or couleur ~ '^#[0-9a-fA-F]{6}$'),
  revision bigint not null default 1 check (revision > 0),
  auteur_id uuid not null,
  motif_correction text check (motif_correction is null or (length(btrim(motif_correction)) between 1 and 500)),
  modifie_le timestamptz not null default clock_timestamp(),
  -- Chaque décision est conservée ; une révision ne remplace jamais l'autre.
  unique nulls not distinct (enterprise_id, employee_id, jour, revision),
  check (not reprise_general or (employee_id is not null and not actif)),
  check ((actif and debut is not null and fin is not null and debut<>fin)
      or (not actif and debut is null and fin is null and not pause)),
  check ((pause and actif and pause_debut is not null and pause_fin is not null and pause_debut<>pause_fin)
      or (not pause and pause_debut is null and pause_fin is null))
);
alter table public.encheck_planning_cases enable row level security;
revoke all on public.encheck_planning_cases from public,anon,authenticated;
revoke all on sequence public.encheck_planning_cases_id_seq from public,anon,authenticated;
create function public.encheck_planning_cases_immuable() returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'Version immuable' using errcode='55000'; end $$;
revoke all on function public.encheck_planning_cases_immuable() from public,anon,authenticated;
create trigger encheck_planning_cases_immutable before update or delete or truncate on public.encheck_planning_cases
  for each statement execute function public.encheck_planning_cases_immuable();

-- Même protection que les anciennes versions : la date reste future au
-- commit et l'option ainsi que le salarié ne peuvent pas être révoqués entre
-- la vérification et l'écriture. Les permissions applicatives restent aussi
-- vérifiées dans la RPC ; ces gardes ne sont pas une autorisation client.
create function public.encheck_planning_cases_garde_insert() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_tz text;
begin
  select e.timezone into v_tz from public.enterprises e
    where e.id=new.enterprise_id and e.module_planning is true and e.is_active is true for share;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) then
    raise exception 'Fuseau et Planning actif requis' using errcode='22023';
  end if;
  if new.jour <= (clock_timestamp() at time zone v_tz)::date and nullif(btrim(new.motif_correction),'') is null then
    raise exception 'Motif de correction requis pour aujourd’hui ou une date passée' using errcode='22023';
  end if;
  if new.employee_id is not null then
    perform 1 from public.employees e where e.id=new.employee_id and e.enterprise_id=new.enterprise_id and e.is_active is true for share;
    if not found then raise exception 'Personne indisponible' using errcode='42501'; end if;
  end if;
  return new;
end $$;
revoke all on function public.encheck_planning_cases_garde_insert() from public,anon,authenticated;
create trigger encheck_planning_cases_garde before insert on public.encheck_planning_cases
  for each row execute function public.encheck_planning_cases_garde_insert();
create constraint trigger encheck_planning_cases_garde_differee after insert on public.encheck_planning_cases
  deferrable initially deferred for each row execute function public.encheck_planning_cases_garde_insert();

-- Les lignes sont bornées à une entreprise et aux employés explicitement
-- demandés. La ligne générale (employee_id null) est également renvoyée.
create function public.encheck_planning_cases_lire(
  p_enterprise uuid,p_employees uuid[],p_debut date,p_fin date
) returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public set row_security=off as $$
declare v_lignes jsonb; v_tz text; v_minimum date;
begin
  if p_enterprise is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  select e.timezone into v_tz from public.enterprises e
    where e.id=p_enterprise and e.is_active is true and e.module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  v_minimum:=(statement_timestamp() at time zone v_tz)::date+1;
  if p_employees is null or coalesce(array_ndims(p_employees),1)<>1
     or cardinality(p_employees)>500 or array_position(p_employees,null) is not null
     or (select count(distinct x) from unnest(p_employees) x)<>cardinality(p_employees)
     or p_debut is null or p_fin is null or not isfinite(p_debut) or not isfinite(p_fin)
     or p_fin<p_debut or p_fin-p_debut>62 then
    raise exception 'Période indisponible' using errcode='22023';
  end if;
  if exists(select 1 from unnest(p_employees) x where not exists(
    select 1 from public.employees e where e.id=x and e.enterprise_id=p_enterprise)) then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('employee_id',c.employee_id,'jour',c.jour,
    'actif',c.actif,'repriseGeneral',c.reprise_general,'debut',to_char(c.debut,'HH24:MI'),'fin',to_char(c.fin,'HH24:MI'),
    'pause',c.pause,'pauseDebut',to_char(c.pause_debut,'HH24:MI'),
    'pauseFin',to_char(c.pause_fin,'HH24:MI'),'revision',c.revision::text)
    || case when c.couleur is null then '{}'::jsonb else jsonb_build_object('couleur',c.couleur) end
    order by c.jour,c.employee_id nulls first),'[]'::jsonb)
    into v_lignes from (
      select distinct on (c0.employee_id,c0.jour) c0.*
      from public.encheck_planning_cases c0
      where c0.enterprise_id=p_enterprise and c0.jour between p_debut and p_fin
        and (c0.employee_id is null or c0.employee_id=any(p_employees))
      order by c0.employee_id,c0.jour,c0.revision desc
    ) c;
  return jsonb_build_object('enterprise_id',p_enterprise,'date_minimale',v_minimum,'lignes',v_lignes);
end $$;

-- Les jours sont enregistrés dans une seule transaction. Chaque ligne porte la
-- révision lue par l'utilisateur (null si aucune ligne) : une écriture
-- concurrente refuse tout le lot au lieu d'écraser une autre décision.
create function public.encheck_planning_cases_ecrire(
  p_enterprise uuid,p_employee uuid,p_jours jsonb,p_motif text default null
) returns integer language plpgsql volatile security definer
set search_path=pg_catalog,public set row_security=off as $$
declare v_acteur uuid; v_tz text; v_item jsonb; v_date date; v_debut time; v_fin time;
  v_pd time; v_pf time; v_pause boolean; v_actif boolean; v_general boolean; v_revision bigint;
  v_attendu bigint; v_nb integer:=0; v_duree integer; v_position integer; v_pause_duree integer;
  v_motif text:=nullif(btrim(p_motif),''); v_couleur text; v_couleur_precedente text;
begin
  v_acteur:=public.current_admin_id();
  if p_enterprise is null or v_acteur is null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true
    or (p_employee is not null and not exists(select 1 from public.employees e
      where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true)) then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  select e.timezone into v_tz from public.enterprises e where e.id=p_enterprise and e.is_active is true and e.module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) then
    raise exception 'Fuseau indisponible' using errcode='22023';
  end if;
  if length(v_motif)>500 then raise exception 'Motif trop long' using errcode='22023'; end if;
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Transaction incompatible' using errcode='55000';
  end if;
  if jsonb_typeof(p_jours) is distinct from 'array' or jsonb_array_length(p_jours) not between 1 and 31 then
    raise exception 'Choisissez entre 1 et 31 jours' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_jours) x
    group by x->>'jour' having count(*)>1) then raise exception 'Jour répété' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('planning-cases:'||p_enterprise::text,0));
  for v_item in select x from jsonb_array_elements(p_jours) x order by x->>'jour' loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or v_item-array['jour','actif','debut','fin','pause','pauseDebut','pauseFin','repriseGeneral','revision','couleur']<>'{}'::jsonb
      or not (v_item ?& array['jour','actif','debut','fin','pause','pauseDebut','pauseFin','repriseGeneral','revision'])
      or jsonb_typeof(v_item->'jour') is distinct from 'string'
      or v_item->>'jour' !~ '^\d{4}-\d{2}-\d{2}$'
      or jsonb_typeof(v_item->'actif') is distinct from 'boolean'
      or jsonb_typeof(v_item->'pause') is distinct from 'boolean'
      or jsonb_typeof(v_item->'repriseGeneral') is distinct from 'boolean' then
      raise exception 'Jour incomplet' using errcode='22023';
    end if;
    begin v_date:=(v_item->>'jour')::date;
    exception when others then raise exception 'Date invalide' using errcode='22023'; end;
    if to_char(v_date,'YYYY-MM-DD')<>v_item->>'jour' then raise exception 'Date invalide' using errcode='22023'; end if;
    -- Une session ou un calcul peut déjà avoir utilisé la configuration :
    -- les corrections d'un jour commencé exigent donc un motif historisé.
    if v_date <= (clock_timestamp() at time zone v_tz)::date and v_motif is null then
      raise exception 'Motif de correction requis pour aujourd’hui ou une date passée' using errcode='22023';
    end if;
    if v_item->'revision'='null'::jsonb then v_attendu:=null;
    elsif jsonb_typeof(v_item->'revision')='string' and v_item->>'revision' ~ '^[1-9][0-9]{0,18}$' then
      begin v_attendu:=(v_item->>'revision')::bigint;
      exception when others then raise exception 'Révision invalide' using errcode='22023'; end;
    else raise exception 'Révision invalide' using errcode='22023'; end if;
    v_actif:=(v_item->>'actif')::boolean; v_pause:=(v_item->>'pause')::boolean;
    v_general:=(v_item->>'repriseGeneral')::boolean;
    if v_general and (p_employee is null or v_actif) then raise exception 'Retour général invalide' using errcode='22023'; end if;
    v_debut:=null; v_fin:=null; v_pd:=null; v_pf:=null;
    if v_actif then
      if jsonb_typeof(v_item->'debut') is distinct from 'string' or jsonb_typeof(v_item->'fin') is distinct from 'string'
        or v_item->>'debut' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or v_item->>'fin' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        raise exception 'Heures invalides' using errcode='22023';
      end if;
      v_debut:=(v_item->>'debut')::time; v_fin:=(v_item->>'fin')::time;
      if v_debut=v_fin then raise exception 'Heures invalides' using errcode='22023'; end if;
    elsif v_pause or v_item->>'debut' is not null or v_item->>'fin' is not null then
      raise exception 'Jour de repos invalide' using errcode='22023';
    end if;
    if v_pause then
      if jsonb_typeof(v_item->'pauseDebut') is distinct from 'string' or jsonb_typeof(v_item->'pauseFin') is distinct from 'string'
        or v_item->>'pauseDebut' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or v_item->>'pauseFin' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        raise exception 'Pause invalide' using errcode='22023';
      end if;
      v_pd:=(v_item->>'pauseDebut')::time; v_pf:=(v_item->>'pauseFin')::time;
      v_duree:=mod(extract(epoch from v_fin-v_debut)::integer+86400,86400);
      v_position:=mod(extract(epoch from v_pd-v_debut)::integer+86400,86400);
      v_pause_duree:=mod(extract(epoch from v_pf-v_pd)::integer+86400,86400);
      if v_pause_duree=0 or v_position+v_pause_duree>v_duree then raise exception 'Pause hors du service' using errcode='22023'; end if;
    elsif v_item->>'pauseDebut' is not null or v_item->>'pauseFin' is not null then
      raise exception 'Pause invalide' using errcode='22023';
    end if;
    select c.revision,c.couleur into v_revision,v_couleur_precedente from public.encheck_planning_cases c
      where c.enterprise_id=p_enterprise and c.employee_id is not distinct from p_employee and c.jour=v_date
      order by c.revision desc limit 1;
    if v_revision is distinct from v_attendu then raise exception 'Le planning a changé. Rechargez puis réessayez.' using errcode='40001'; end if;
    if v_item ? 'couleur' then
      if v_item->'couleur' <> 'null'::jsonb and (jsonb_typeof(v_item->'couleur') is distinct from 'string' or v_item->>'couleur' !~ '^#[0-9a-fA-F]{6}$') then
        raise exception 'Couleur invalide' using errcode='22023';
      end if;
      v_couleur:=v_item->>'couleur';
    else v_couleur:=v_couleur_precedente; end if;
    insert into public.encheck_planning_cases(enterprise_id,employee_id,jour,actif,reprise_general,debut,fin,pause,pause_debut,pause_fin,couleur,revision,auteur_id,motif_correction)
      values(p_enterprise,p_employee,v_date,v_actif,v_general,v_debut,v_fin,v_pause,v_pd,v_pf,v_couleur,coalesce(v_revision,0)+1,v_acteur,case when v_date <= (clock_timestamp() at time zone v_tz)::date then v_motif else null end);
    v_nb:=v_nb+1;
  end loop;
  return v_nb;
end $$;
revoke all on function public.encheck_planning_cases_lire(uuid,uuid[],date,date), public.encheck_planning_cases_ecrire(uuid,uuid,jsonb,text) from public,anon,authenticated;
-- Si la grille historique existe, préserver sa signature et ses droits. Une
-- grille explicitement datée de la veille et nocturne se termine aujourd'hui,
-- même si l'entrée réelle survient après minuit. Pour tous les autres appels,
-- conserver exactement la bascule historique. Le résolveur des cases et les
-- appelants auto-clôture/propositions ne sont PAS encore raccordés ici.
do $installation$
begin
  if to_regprocedure('public.encheck_heure_de_fin_prevue(timestamp with time zone,jsonb,text)') is not null then
    execute $definition$
      create or replace function public.encheck_heure_de_fin_prevue(
        p_entree timestamptz, p_grille jsonb, p_tz text
      ) returns timestamptz language plpgsql immutable set search_path = public, pg_temp as $fonction$
      declare v_basc integer; v_local timestamp; v_in_loc timestamp; v_jour date;
      begin
        if p_grille is null or p_grille->>'end_time' is null then return null; end if;
        v_basc := coalesce((p_grille->>'bascule_minutes')::int,0);
        v_in_loc := (p_entree at time zone p_tz) - make_interval(mins => v_basc);
        v_jour := v_in_loc::date;
        if coalesce((p_grille->>'end_minutes')::int,0) < coalesce((p_grille->>'start_minutes')::int,0)
           and p_grille->>'date_jour' = (((p_entree at time zone p_tz)::date - 1)::text) then
          v_jour := (p_entree at time zone p_tz)::date - 1;
        end if;
        v_local := v_jour + (p_grille->>'end_time')::time
          + case when coalesce((p_grille->>'end_minutes')::int,0) < coalesce((p_grille->>'start_minutes')::int,0)
              then interval '1 day' else interval '0' end;
        if v_local <= (p_entree at time zone p_tz) then return null; end if;
        return v_local at time zone p_tz;
      end $fonction$
    $definition$;
  end if;
end $installation$;
-- Les droits clients seront accordés uniquement avec le raccordement complet.
commit;
