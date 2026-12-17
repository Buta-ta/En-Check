-- Installée en production sous cette version. Source assemblée immuable : commit f033efabd270594956d7930d1505dba1da4c54bd, SHA-256 aca94828db74e08a9805c4f755c5ba7167c6426dffb81a42c4e38ba7c24fc421.
-- La migration enregistrée en production utilisait un chargement contrôlé par empreinte ; ce fichier contient le SQL complet rejouable.
-- CANDIDAT LOCAL : ne pas déployer avant revue, fusion et recette coordonnée.
begin;

-- Source : 20261221100000_semaine_personnalisable.sql
-- PROTOTYPE ISOLÉ, NE PAS APPLIQUER : aucun lecteur métier existant n'utilise
-- ces données. Une bascule exige aussi la migration Pointage et les gardes
-- contre les anciennes écritures. Les dates avant couverture restent inconnues.

create function public.encheck_semaine_valide(p_jours jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog as $$
declare j jsonb; n integer; d time; f time; pd time; pf time; duree integer; position_pause integer; duree_pause integer;
begin
  if jsonb_typeof(p_jours) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_jours) <> 7 then return false; end if;
  for j in select value from jsonb_array_elements(p_jours) loop
    if jsonb_typeof(j) is distinct from 'object' or j - array['jour','actif','debut','fin','pause','pauseDebut','pauseFin'] <> '{}'::jsonb
      or jsonb_typeof(j->'jour') is distinct from 'number' or (j->>'jour') !~ '^[1-7]$'
      or jsonb_typeof(j->'actif') is distinct from 'boolean' then return false; end if;
    if (j->>'actif')::boolean then
      if jsonb_typeof(j->'debut') is distinct from 'string' or jsonb_typeof(j->'fin') is distinct from 'string'
        or (j->>'debut') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (j->>'fin') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or jsonb_typeof(j->'pause') is distinct from 'boolean' then return false; end if;
      d := (j->>'debut')::time; f := (j->>'fin')::time;
      if d=f then return false; end if;
      if (j->>'pause')::boolean then
        if jsonb_typeof(j->'pauseDebut') is distinct from 'string' or jsonb_typeof(j->'pauseFin') is distinct from 'string'
          or (j->>'pauseDebut') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (j->>'pauseFin') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return false; end if;
        pd := (j->>'pauseDebut')::time; pf := (j->>'pauseFin')::time;
        if pd=pf then return false; end if;
        duree := mod(extract(epoch from f-d)::integer+86400,86400);
        position_pause := mod(extract(epoch from pd-d)::integer+86400,86400);
        duree_pause := mod(extract(epoch from pf-pd)::integer+86400,86400);
        if position_pause+duree_pause > duree then return false; end if;
      elsif j->>'pauseDebut' is not null or j->>'pauseFin' is not null then return false;
      end if;
    elsif j->>'debut' is not null or j->>'fin' is not null or j->>'pauseDebut' is not null or j->>'pauseFin' is not null or j->'pause' is distinct from 'false'::jsonb then return false;
    end if;
  end loop;
  select count(distinct (v->>'jour')::integer) into n from jsonb_array_elements(p_jours) v;
  return n=7;
exception when others then return false;
end $$;
revoke all on function public.encheck_semaine_valide(jsonb) from public, anon, authenticated;

-- Toute décision est ajoutée, jamais écrasée. Les séries générales et
-- individuelles sont indépendantes ; l'héritage est résolu à la date lue.
create table public.encheck_semaine_prototype (
 id bigint generated always as identity primary key,
 enterprise_id uuid not null, employee_id uuid, effet_le date not null,
 mode text not null check (mode in ('general','personnel','herite','modele')),
 modele_id uuid, jours jsonb, auteur_id uuid not null, enregistre_le timestamptz not null default clock_timestamp(),
 -- NULL peut être une valeur ancienne connue. Le marqueur distingue ce cas
 -- d'une version dont les paramètres n'ont pas encore été repris.
 parametres_connus boolean not null default false, bascule time, tolerance_minutes integer,
 check (parametres_connus or (bascule is null and tolerance_minutes is null)),
 check (mode in ('general','personnel') or (not parametres_connus and bascule is null and tolerance_minutes is null)),
 check ((mode='general' and employee_id is null) or (mode in ('personnel','herite','modele') and employee_id is not null)),
 check ((mode='modele') = (modele_id is not null)),
 check ((mode in ('herite','modele') and jours is null) or (mode in ('general','personnel') and public.encheck_semaine_valide(jours)))
);
create index encheck_semaine_prototype_general_idx on public.encheck_semaine_prototype(enterprise_id,effet_le desc,id desc) where employee_id is null;
create index encheck_semaine_prototype_personnel_idx on public.encheck_semaine_prototype(enterprise_id,employee_id,effet_le desc,id desc) where employee_id is not null;
create table public.encheck_modele_semaine_prototype (
 id bigint generated always as identity primary key,
 enterprise_id uuid not null, modele_id uuid not null, effet_le date not null,
 jours jsonb not null check (public.encheck_semaine_valide(jours)),
 auteur_id uuid not null, enregistre_le timestamptz not null default clock_timestamp(),
 parametres_connus boolean not null default false, bascule time, tolerance_minutes integer,
 check (parametres_connus or (bascule is null and tolerance_minutes is null))
);
create index encheck_modele_semaine_prototype_date_idx on public.encheck_modele_semaine_prototype(enterprise_id,modele_id,effet_le desc,id desc);
create table public.encheck_exception_prototype (
 id bigint generated always as identity primary key,
 enterprise_id uuid not null, employee_id uuid not null, jour date not null,
 -- Journée complète dans le même format validé que la semaine ; un seul jour
 -- est utilisé, par numéro ISO. Cela permet un repos sans horaire inventé.
 jours jsonb, supprime boolean not null default false,
 auteur_id uuid not null, enregistre_le timestamptz not null default clock_timestamp(),
 check ((supprime and jours is null) or (not supprime and public.encheck_semaine_valide(jours)))
);
create index encheck_exception_prototype_jour_idx on public.encheck_exception_prototype(enterprise_id,employee_id,jour,id desc);
alter table public.encheck_semaine_prototype enable row level security;
alter table public.encheck_exception_prototype enable row level security;
alter table public.encheck_modele_semaine_prototype enable row level security;
revoke all on public.encheck_semaine_prototype, public.encheck_exception_prototype, public.encheck_modele_semaine_prototype from public, anon, authenticated;
revoke all on sequence public.encheck_semaine_prototype_id_seq, public.encheck_exception_prototype_id_seq, public.encheck_modele_semaine_prototype_id_seq from public, anon, authenticated;
create function public.encheck_semaine_prototype_immuable() returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'Version immuable' using errcode='55000'; end $$;
revoke all on function public.encheck_semaine_prototype_immuable() from public, anon, authenticated;
create trigger encheck_semaine_prototype_immutable before update or delete or truncate on public.encheck_semaine_prototype for each statement execute function public.encheck_semaine_prototype_immuable();
create trigger encheck_modele_semaine_prototype_immutable before update or delete or truncate on public.encheck_modele_semaine_prototype for each statement execute function public.encheck_semaine_prototype_immuable();
create trigger encheck_exception_prototype_immutable before update or delete or truncate on public.encheck_exception_prototype for each statement execute function public.encheck_semaine_prototype_immuable();

-- Défense en profondeur, même en cas d'insertion privilégiée accidentelle.
-- La validation différée recontrôle aussi les transactions passant minuit.
create function public.encheck_semaine_prototype_garde_insert() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_effet date; v_tz text; v_employee uuid; v_modele uuid;
begin
  v_employee := nullif(to_jsonb(new)->>'employee_id','')::uuid;
  v_modele := nullif(to_jsonb(new)->>'modele_id','')::uuid;
  if tg_table_name='encheck_exception_prototype' then v_effet:=new.jour; else v_effet:=new.effet_le; end if;
  select timezone into v_tz from public.enterprises where id=new.enterprise_id and module_planning is true for share;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) or v_effet is null or v_effet <= (clock_timestamp() at time zone v_tz)::date then raise exception 'Date future et fuseau valides requis' using errcode='22023'; end if;
  if tg_table_name in ('encheck_semaine_prototype','encheck_exception_prototype') and v_employee is not null then
    perform 1 from public.employees where id=v_employee and enterprise_id=new.enterprise_id for share;
    if not found then raise exception 'Personne indisponible' using errcode='42501'; end if;
  end if;
  if tg_table_name='encheck_modele_semaine_prototype' or (tg_table_name='encheck_semaine_prototype' and v_modele is not null) then
    perform 1 from public.work_schedules where id=v_modele and enterprise_id=new.enterprise_id and is_active is true for share;
    if not found then raise exception 'Modèle indisponible' using errcode='42501'; end if;
  end if;
  return new;
end $$;
revoke all on function public.encheck_semaine_prototype_garde_insert() from public, anon, authenticated;
create trigger encheck_semaine_prototype_garde before insert on public.encheck_semaine_prototype for each row execute function public.encheck_semaine_prototype_garde_insert();
create trigger encheck_modele_semaine_prototype_garde before insert on public.encheck_modele_semaine_prototype for each row execute function public.encheck_semaine_prototype_garde_insert();
create trigger encheck_exception_prototype_garde before insert on public.encheck_exception_prototype for each row execute function public.encheck_semaine_prototype_garde_insert();
create constraint trigger encheck_semaine_prototype_garde_differee after insert on public.encheck_semaine_prototype deferrable initially deferred for each row execute function public.encheck_semaine_prototype_garde_insert();
create constraint trigger encheck_modele_semaine_prototype_garde_differee after insert on public.encheck_modele_semaine_prototype deferrable initially deferred for each row execute function public.encheck_semaine_prototype_garde_insert();
create constraint trigger encheck_exception_prototype_garde_differee after insert on public.encheck_exception_prototype deferrable initially deferred for each row execute function public.encheck_semaine_prototype_garde_insert();

do $$ declare t text; begin
  foreach t in array array['encheck_semaine_prototype','encheck_modele_semaine_prototype','encheck_exception_prototype'] loop
    execute format('create policy encheck_custom_read on public.%I as restrictive for select to public using (false)',t);
    execute format('create policy encheck_custom_create on public.%I as restrictive for insert to public with check (false)',t);
    execute format('create policy encheck_custom_update on public.%I as restrictive for update to public using (false) with check (false)',t);
    execute format('create policy encheck_custom_delete on public.%I as restrictive for delete to public using (false)',t);
  end loop;
end $$;

-- Appel volontairement privé ; verrou + version attendue pour éviter une
-- écriture basée sur un écran périmé. Au-delà du jour courant de l'entreprise.
create function public.encheck_semaine_prototype_ecrire(p_enterprise uuid,p_employee uuid,p_effet date,p_portee text,p_mode text,p_jours jsonb,p_attendu bigint,p_modele uuid default null)
returns bigint language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_tz text; v_dernier bigint; v_date date; v_id bigint; v_acteur uuid;
  v_mode_avant text; v_connus boolean; v_bascule time; v_tolerance integer;
begin
  v_acteur := public.current_admin_id();
  if v_acteur is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise and module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) or p_effet is null or p_effet <= (clock_timestamp() at time zone v_tz)::date then raise exception 'Date future et fuseau valides requis' using errcode='22023'; end if;
  if p_portee not in ('semaine','jour') or p_portee is null or p_mode not in ('general','personnel','herite','modele') or p_mode is null or (p_mode='general') <> (p_employee is null) or (p_portee='jour' and (p_employee is null or p_mode <> 'personnel')) then raise exception 'Portée invalide' using errcode='22023'; end if;
  if p_employee is not null and not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then raise exception 'Personne indisponible' using errcode='42501'; end if;
  if (p_mode in ('herite','modele') and p_jours is not null) or (p_mode not in ('herite','modele') and public.encheck_semaine_valide(p_jours) is not true) or (p_mode='modele') <> (p_modele is not null) then raise exception 'Semaine invalide' using errcode='22023'; end if;
  if p_mode='modele' and (not exists(select 1 from public.work_schedules where id=p_modele and enterprise_id=p_enterprise and is_active is true) or not exists(select 1 from public.encheck_modele_semaine_prototype where enterprise_id=p_enterprise and modele_id=p_modele and effet_le<=p_effet)) then raise exception 'Modèle indisponible à cette date' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('semaine:'||p_enterprise::text||':'||coalesce(p_employee::text,'general'),0));
  if p_portee='semaine' then
    select id,effet_le,mode,parametres_connus,bascule,tolerance_minutes into v_dernier,v_date,v_mode_avant,v_connus,v_bascule,v_tolerance from public.encheck_semaine_prototype where enterprise_id=p_enterprise and employee_id is not distinct from p_employee order by effet_le desc,id desc limit 1;
    if v_dernier is distinct from p_attendu then raise exception 'La semaine a changé' using errcode='40001'; end if;
    if v_date is not null and v_date>p_effet then raise exception 'Une décision existe déjà pour cette période' using errcode='23505'; end if;
    -- La modale ne modifie pas ces paramètres : les conserver seulement dans
    -- la même série explicite. Un changement de mode reste indéterminé.
    insert into public.encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,modele_id,jours,auteur_id,parametres_connus,bascule,tolerance_minutes)
      values(p_enterprise,p_employee,p_effet,p_mode,p_modele,p_jours,v_acteur,
        case when p_mode in ('general','personnel') and v_mode_avant=p_mode then coalesce(v_connus,false) else false end,
        case when p_mode in ('general','personnel') and v_mode_avant=p_mode and v_connus then v_bascule else null end,
        case when p_mode in ('general','personnel') and v_mode_avant=p_mode and v_connus then v_tolerance else null end) returning id into v_id;
  else
    select id into v_dernier from public.encheck_exception_prototype where enterprise_id=p_enterprise and employee_id=p_employee and jour=p_effet order by id desc limit 1;
    if v_dernier is distinct from p_attendu then raise exception 'L’exception a changé' using errcode='40001'; end if;
    insert into public.encheck_exception_prototype(enterprise_id,employee_id,jour,jours,auteur_id) values(p_enterprise,p_employee,p_effet,p_jours,v_acteur) returning id into v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.encheck_semaine_prototype_ecrire(uuid,uuid,date,text,text,jsonb,bigint,uuid) from public, anon, authenticated;

-- Un modèle possède ses propres versions. Son lien avec l'entreprise est
-- contrôlé côté serveur ; aucune valeur actuelle n'est recopiée dans le passé.
create function public.encheck_modele_semaine_prototype_ecrire(p_enterprise uuid,p_modele uuid,p_effet date,p_jours jsonb,p_attendu bigint)
returns bigint language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_tz text; v_dernier bigint; v_date date; v_id bigint; v_acteur uuid;
  v_connus boolean; v_bascule time; v_tolerance integer;
begin
  v_acteur := public.current_admin_id();
  if v_acteur is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise and module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) or p_effet is null or p_effet <= (clock_timestamp() at time zone v_tz)::date then raise exception 'Date future et fuseau valides requis' using errcode='22023'; end if;
  if public.encheck_semaine_valide(p_jours) is not true then raise exception 'Semaine invalide' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('modele-semaine:'||p_enterprise::text||':'||p_modele::text,0));
  perform 1 from public.work_schedules where id=p_modele and enterprise_id=p_enterprise and is_active is true for share;
  if not found then raise exception 'Modèle indisponible' using errcode='42501'; end if;
  select id,effet_le,parametres_connus,bascule,tolerance_minutes into v_dernier,v_date,v_connus,v_bascule,v_tolerance from public.encheck_modele_semaine_prototype where enterprise_id=p_enterprise and modele_id=p_modele order by effet_le desc,id desc limit 1;
  if v_dernier is distinct from p_attendu then raise exception 'Le modèle a changé' using errcode='40001'; end if;
  if v_date is not null and v_date>p_effet then raise exception 'Une décision existe déjà pour cette période' using errcode='23505'; end if;
  insert into public.encheck_modele_semaine_prototype(enterprise_id,modele_id,effet_le,jours,auteur_id,parametres_connus,bascule,tolerance_minutes) values(p_enterprise,p_modele,p_effet,p_jours,v_acteur,coalesce(v_connus,false),v_bascule,v_tolerance) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.encheck_modele_semaine_prototype_ecrire(uuid,uuid,date,jsonb,bigint) from public, anon, authenticated;

-- Annuler une exception ajoute un événement, sans altérer son historique.
-- La date doit être future et l'appelant connaître la dernière version.
create function public.encheck_exception_prototype_annuler(p_enterprise uuid,p_employee uuid,p_jour date,p_attendu bigint)
returns bigint language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_tz text; v_dernier bigint; v_supprime boolean; v_id bigint; v_acteur uuid;
begin
  v_acteur := public.current_admin_id();
  if v_acteur is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise and module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) or p_jour is null or p_jour <= (clock_timestamp() at time zone v_tz)::date then raise exception 'Date future et fuseau valides requis' using errcode='22023'; end if;
  if not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then raise exception 'Personne indisponible' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('semaine:'||p_enterprise::text||':'||p_employee::text,0));
  select id,supprime into v_dernier,v_supprime from public.encheck_exception_prototype where enterprise_id=p_enterprise and employee_id=p_employee and jour=p_jour order by id desc limit 1;
  if v_dernier is null or v_dernier is distinct from p_attendu or v_supprime then raise exception 'L’exception a changé' using errcode='40001'; end if;
  insert into public.encheck_exception_prototype(enterprise_id,employee_id,jour,jours,supprime,auteur_id) values(p_enterprise,p_employee,p_jour,null,true,v_acteur) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.encheck_exception_prototype_annuler(uuid,uuid,date,bigint) from public, anon, authenticated;

-- Interne uniquement : n'affirme rien pour les jours avant la première version.
create function public.encheck_semaine_prototype_resoudre(p_enterprise uuid,p_employee uuid,p_jour date)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_jours jsonb; v_mode text; v_ligne jsonb; v_source text; v_modele uuid; v_supprime boolean; v_revision bigint; v_type_revision text;
begin
  if p_enterprise is null or p_employee is null or p_jour is null then return jsonb_build_object('etat','inconnu'); end if;
  select jours,supprime,id into v_jours,v_supprime,v_revision from public.encheck_exception_prototype where enterprise_id=p_enterprise and employee_id=p_employee and jour=p_jour order by id desc limit 1;
  if found and not v_supprime then v_source:='exception'; v_type_revision:='exception'; else
    select mode,jours,modele_id,id into v_mode,v_jours,v_modele,v_revision from public.encheck_semaine_prototype where enterprise_id=p_enterprise and employee_id=p_employee and effet_le<=p_jour order by effet_le desc,id desc limit 1;
    if not found then return jsonb_build_object('etat','inconnu'); end if;
    v_type_revision:='semaine';
    if v_mode='herite' then
      select jours,id into v_jours,v_revision from public.encheck_semaine_prototype where enterprise_id=p_enterprise and employee_id is null and effet_le<=p_jour order by effet_le desc,id desc limit 1;
      if not found then return jsonb_build_object('etat','inconnu'); end if;
      v_source:='general';
    elsif v_mode='modele' then
      select jours,id into v_jours,v_revision from public.encheck_modele_semaine_prototype where enterprise_id=p_enterprise and modele_id=v_modele and effet_le<=p_jour order by effet_le desc,id desc limit 1;
      if not found then return jsonb_build_object('etat','inconnu'); end if;
      v_source:='modele'; v_type_revision:='modele';
    else v_source:='personnel'; end if;
  end if;
  select value into v_ligne from jsonb_array_elements(v_jours) where (value->>'jour')::integer=extract(isodow from p_jour)::integer;
  return jsonb_build_object('etat',case when (v_ligne->>'actif')::boolean then 'connu' else 'repos' end,'source',v_source,'horaire',v_ligne,
    'revision',jsonb_build_object('type',v_type_revision,'id',v_revision::text));
end $$;
revoke all on function public.encheck_semaine_prototype_resoudre(uuid,uuid,date) from public, anon, authenticated;

-- Prototype interne distinct : une exception de journée ne définit pas encore
-- de paramètres propres ; ils proviennent de la série habituelle du jour.
-- Aucune valeur courante ni valeur par défaut n'est inventée en cas de trou.
create function public.encheck_semaine_prototype_parametres(p_enterprise uuid,p_employee uuid,p_jour date)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_mode text; v_modele uuid; v_connus boolean; v_bascule time; v_tolerance integer; v_source text; v_revision bigint; v_type_revision text;
begin
  if p_enterprise is null or p_employee is null or p_jour is null then return jsonb_build_object('etat','inconnu'); end if;
  select mode,modele_id,parametres_connus,bascule,tolerance_minutes,id into v_mode,v_modele,v_connus,v_bascule,v_tolerance,v_revision
    from public.encheck_semaine_prototype where enterprise_id=p_enterprise and employee_id=p_employee and effet_le<=p_jour order by effet_le desc,id desc limit 1;
  if not found then return jsonb_build_object('etat','inconnu'); end if;
  v_type_revision:='semaine';
  if v_mode='herite' then
    select parametres_connus,bascule,tolerance_minutes,id into v_connus,v_bascule,v_tolerance,v_revision
      from public.encheck_semaine_prototype where enterprise_id=p_enterprise and employee_id is null and effet_le<=p_jour order by effet_le desc,id desc limit 1;
    if not found then return jsonb_build_object('etat','inconnu'); end if;
    v_source:='general';
  elsif v_mode='modele' then
    select parametres_connus,bascule,tolerance_minutes,id into v_connus,v_bascule,v_tolerance,v_revision
      from public.encheck_modele_semaine_prototype where enterprise_id=p_enterprise and modele_id=v_modele and effet_le<=p_jour order by effet_le desc,id desc limit 1;
    if not found then return jsonb_build_object('etat','inconnu'); end if;
    v_source:='modele'; v_type_revision:='modele';
  else v_source:='personnel'; end if;
  if not v_connus then return jsonb_build_object('etat','inconnu'); end if;
  return jsonb_build_object('etat','connu','source',v_source,'bascule',v_bascule,'tolerance_minutes',v_tolerance,
    'revision',jsonb_build_object('type',v_type_revision,'id',v_revision::text));
end $$;
revoke all on function public.encheck_semaine_prototype_parametres(uuid,uuid,date) from public, anon, authenticated;


-- Source : 20261221110000_semaine_lectures.sql
-- PROTOTYPE ISOLÉ : aucune permission client, aucun branchement applicatif.
-- Les dates antérieures à une décision explicite restent inconnues.

create function public.encheck_semaine_prototype_periode_interne(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_liste jsonb;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null or p_fin<p_debut or p_fin-p_debut>365 then raise exception 'Période invalide' using errcode='22023'; end if;
  if not exists(select 1 from public.enterprises where id=p_enterprise and module_planning is true) then return jsonb_build_object('etat','desactive'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('jour',p_debut+i,
    'horaire',public.encheck_semaine_prototype_resoudre(p_enterprise,p_employee,p_debut+i),
    'parametres',public.encheck_semaine_prototype_parametres(p_enterprise,p_employee,p_debut+i)) order by i),'[]'::jsonb) into v_liste from generate_series(0,p_fin-p_debut) as i;
  return jsonb_build_object('etat','disponible','jours',v_liste);
end $$;
revoke all on function public.encheck_semaine_prototype_periode_interne(uuid,uuid,date,date) from public, anon, authenticated;

create function public.encheck_semaine_prototype_periode_admin(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true or not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then raise exception 'Planning indisponible' using errcode='42501'; end if;
  return public.encheck_semaine_prototype_periode_interne(p_enterprise,p_employee,p_debut,p_fin);
end $$;
revoke all on function public.encheck_semaine_prototype_periode_admin(uuid,uuid,date,date) from public, anon, authenticated;

create function public.encheck_semaine_prototype_periode_salarie(p_jeton text,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope:=public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_employee:=nullif(v_scope#>>'{employee,id}','')::uuid; v_enterprise:=nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id where e.id=v_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_prototype_periode_interne(v_enterprise,v_employee,p_debut,p_fin) || jsonb_build_object('ok',true);
end $$;
revoke all on function public.encheck_semaine_prototype_periode_salarie(text,date,date) from public, anon, authenticated;

create function public.encheck_semaine_prototype_periode_borne(p_jeton text,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_enterprise uuid;
begin
  v_scope:=public.encheck_borne_scope(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_enterprise:=nullif(v_scope->>'enterprise_id','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id where e.id=p_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_prototype_periode_interne(v_enterprise,p_employee,p_debut,p_fin) || jsonb_build_object('ok',true);
end $$;
revoke all on function public.encheck_semaine_prototype_periode_borne(text,uuid,date,date) from public, anon, authenticated;

-- État complet d'une série pour son éditeur (et non la résolution d'un jour).
-- Renvoie la dernière version même future afin que l'écriture détecte les
-- conflits ; les bigint sont des chaînes pour éviter leur arrondi en JS.
create function public.encheck_semaine_prototype_editeur(p_enterprise uuid,p_employee uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_tz text; v_version public.encheck_semaine_prototype%rowtype;
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  if p_employee is not null and not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise and module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  select * into v_version from public.encheck_semaine_prototype
    where enterprise_id=p_enterprise and employee_id is not distinct from p_employee
    order by effet_le desc,id desc limit 1;
  return jsonb_build_object('date_minimale', greatest((clock_timestamp() at time zone v_tz)::date + 1, coalesce(v_version.effet_le, (clock_timestamp() at time zone v_tz)::date + 1)),
    'version',case when v_version.id is null then null else jsonb_build_object(
      'id',v_version.id::text,'effet_le',v_version.effet_le,'mode',v_version.mode,
      'jours',v_version.jours,'modele_id',v_version.modele_id) end);
end $$;
revoke all on function public.encheck_semaine_prototype_editeur(uuid,uuid) from public, anon, authenticated;

-- Lecture d'une seule exception, y compris son annulation la plus récente.
-- Son identifiant reste nécessaire pour détecter une modification concurrente.
create function public.encheck_exception_prototype_editeur(p_enterprise uuid,p_employee uuid,p_jour date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_tz text; v_version public.encheck_exception_prototype%rowtype;
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
     or not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then
    raise exception 'Planning indisponible' using errcode='42501';
  end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise and module_planning is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) or p_jour is null then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  select * into v_version from public.encheck_exception_prototype
    where enterprise_id=p_enterprise and employee_id=p_employee and jour=p_jour order by id desc limit 1;
  return jsonb_build_object('jour',p_jour,'date_minimale',(clock_timestamp() at time zone v_tz)::date + 1,
    'version',case when v_version.id is null then null else jsonb_build_object(
      'id',v_version.id::text,'supprime',v_version.supprime,'jours',v_version.jours) end);
end $$;
revoke all on function public.encheck_exception_prototype_editeur(uuid,uuid,date) from public, anon, authenticated;


-- Source : 20261221120000_semaine_pause_pointage.sql
-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Prépare la pause du jour pour Pointage.
-- L'appelant devra avoir validé le salarié, l'entreprise, le jeton et la date
-- de travail. Il ne faut pas encore remplacer l'ancienne RPC : les anciens
-- clients et les fonctions SQL de pointage l'utilisent encore.

create function public.encheck_semaine_prototype_pause_depuis(p_horaire jsonb)
returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare v_horaire jsonb:=p_horaire; v_ligne jsonb; v_debut time; v_fin time; v_minutes integer;
begin
  if v_horaire->>'etat' = 'inconnu' then return jsonb_build_object('etat','inconnu'); end if;
  if v_horaire->>'etat' = 'repos' then return jsonb_build_object('etat','repos','source',v_horaire->>'source'); end if;
  if v_horaire->>'etat' is distinct from 'connu' then raise exception 'Planning indisponible' using errcode='22023'; end if;
  v_ligne:=v_horaire->'horaire';
  if v_ligne->'pause' = 'false'::jsonb then return jsonb_build_object('etat','sans_pause','source',v_horaire->>'source'); end if;
  if v_ligne->'pause' is distinct from 'true'::jsonb then raise exception 'Planning indisponible' using errcode='22023'; end if;
  v_debut:=(v_ligne->>'pauseDebut')::time; v_fin:=(v_ligne->>'pauseFin')::time;
  if v_debut is null or v_fin is null or v_debut=v_fin then raise exception 'Planning indisponible' using errcode='22023'; end if;
  v_minutes:=mod(extract(epoch from v_fin-v_debut)::integer+86400,86400)/60;
  return jsonb_build_object('etat','prevue','source',v_horaire->>'source',
    'minutes',v_minutes,'debut',v_ligne->>'pauseDebut','fin',v_ligne->>'pauseFin');
end $$;
revoke all on function public.encheck_semaine_prototype_pause_depuis(jsonb) from public, anon, authenticated;

create function public.encheck_semaine_prototype_pause(p_enterprise uuid,p_employee uuid,p_jour date)
returns jsonb language sql stable set search_path=pg_catalog,public as $$
  select public.encheck_semaine_prototype_pause_depuis(public.encheck_semaine_prototype_resoudre(p_enterprise,p_employee,p_jour));
$$;
revoke all on function public.encheck_semaine_prototype_pause(uuid,uuid,date) from public, anon, authenticated;

-- Les deux nouvelles signatures exigent un jeton : l'identité et le périmètre
-- sont validés par les mêmes gardes que la lecture de période. AUCUN droit
-- client ne leur est attribué avant la migration effective de Pointage.
-- `etat` permet au nouveau client de distinguer inconnu, repos et sans pause.
create function public.encheck_semaine_pause_salarie(p_jeton text,p_jour date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_periode jsonb; v_pause jsonb;
begin
  v_periode:=public.encheck_semaine_prototype_periode_salarie(p_jeton,p_jour,p_jour);
  if v_periode->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  if v_periode->>'etat'='desactive' then return jsonb_build_object('ok',true,'etat','desactive','trouvee',false); end if;
  v_pause:=public.encheck_semaine_prototype_pause_depuis(v_periode#>'{jours,0,horaire}');
  return jsonb_build_object('ok',true,'trouvee',v_pause->>'etat'='prevue') || v_pause;
end $$;

create function public.encheck_semaine_pause_borne(p_jeton text,p_employee uuid,p_jour date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_periode jsonb; v_pause jsonb;
begin
  v_periode:=public.encheck_semaine_prototype_periode_borne(p_jeton,p_employee,p_jour,p_jour);
  if v_periode->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  if v_periode->>'etat'='desactive' then return jsonb_build_object('ok',true,'etat','desactive','trouvee',false); end if;
  v_pause:=public.encheck_semaine_prototype_pause_depuis(v_periode#>'{jours,0,horaire}');
  return jsonb_build_object('ok',true,'trouvee',v_pause->>'etat'='prevue') || v_pause;
end $$;
revoke all on function public.encheck_semaine_pause_salarie(text,date), public.encheck_semaine_pause_borne(text,uuid,date) from public, anon, authenticated;


-- Source : 20261221130000_semaine_garde_anciens_clients.sql
-- PROTOTYPE NON DÉPLOYÉ. Ces gardes sont créées DÉSACTIVÉES. Elles ne doivent
-- être activées qu'avec la bascule atomique de TOUS les lecteurs et écrivains,
-- y compris les clients Pointage et les fonctions SECURITY DEFINER existantes.
-- Elles ferment les anciennes écritures même sous un rôle privilégié ordinaire.
-- Un superutilisateur, un propriétaire qui désactive un trigger ou une
-- réplication configurée pour l'ignorer restent hors de cette garantie.

-- Marqueur privé : l'entreprise est protégée dès l'insertion, en même temps
-- que sa photographie initiale. Les autres entreprises restent sur l'ancien
-- parcours. Les clients ne peuvent ni lire ni modifier ce marqueur.
create table public.encheck_semaine_transition_prototype (
  enterprise_id uuid primary key, effet_le date not null,
  auteur_id uuid not null, enregistre_le timestamptz not null default clock_timestamp()
);
alter table public.encheck_semaine_transition_prototype enable row level security;
revoke all on public.encheck_semaine_transition_prototype from public, anon, authenticated;
create policy encheck_transition_refuse_lecture on public.encheck_semaine_transition_prototype as restrictive for select to public using (false);
create policy encheck_transition_refuse_creation on public.encheck_semaine_transition_prototype as restrictive for insert to public with check (false);
create policy encheck_transition_refuse_modification on public.encheck_semaine_transition_prototype as restrictive for update to public using (false) with check (false);
create policy encheck_transition_refuse_suppression on public.encheck_semaine_transition_prototype as restrictive for delete to public using (false);
create trigger encheck_semaine_transition_immutable before update or delete or truncate on public.encheck_semaine_transition_prototype for each statement execute function public.encheck_semaine_prototype_immuable();

-- Contrôle OLD et NEW : un changement d'entreprise ou de personne ne peut
-- pas déplacer une écriture hors du périmètre protégé. Pour une suppression
-- en cascade, le parent peut déjà être absent ; la garde BEFORE DELETE sur
-- employees bloque auparavant la suppression d'une personne protégée.
create function public.encheck_semaine_ancienne_ecriture_interdite()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ancienne uuid; v_nouvelle uuid; v_old_emp uuid; v_new_emp uuid;
begin
  if tg_op='TRUNCATE' then
    if exists(select 1 from public.encheck_semaine_transition_prototype) then
      raise exception 'Ce planning doit être modifié par le parcours versionné.' using errcode='55000';
    end if;
    return null;
  end if;
  if tg_table_name='work_schedules' then
    if tg_op<>'INSERT' then v_ancienne:=old.enterprise_id; end if;
    if tg_op<>'DELETE' then v_nouvelle:=new.enterprise_id; end if;
  else
    if tg_op<>'INSERT' then v_old_emp:=old.employee_id; end if;
    if tg_op<>'DELETE' then v_new_emp:=new.employee_id; end if;
    if v_old_emp is not null then select enterprise_id into v_ancienne from public.employees where id=v_old_emp; end if;
    if v_new_emp is not null then select enterprise_id into v_nouvelle from public.employees where id=v_new_emp; end if;
    if tg_op<>'DELETE' and v_nouvelle is null then
      raise exception 'Personne indisponible pour le planning.' using errcode='55000';
    end if;
  end if;
  if exists(select 1 from public.encheck_semaine_transition_prototype where enterprise_id in (v_ancienne,v_nouvelle)) then
    raise exception 'Ce planning doit être modifié par le parcours versionné.' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.encheck_semaine_ancienne_ecriture_interdite() from public, anon, authenticated;
create trigger encheck_semaine_anciennes_affectations before insert or update or delete
on public.employee_schedules for each row execute function public.encheck_semaine_ancienne_ecriture_interdite();
create trigger encheck_semaine_anciens_modeles before insert or update or delete
on public.work_schedules for each row execute function public.encheck_semaine_ancienne_ecriture_interdite();
create trigger encheck_semaine_anciennes_affectations_truncate before truncate
on public.employee_schedules for each statement execute function public.encheck_semaine_ancienne_ecriture_interdite();
create trigger encheck_semaine_anciens_modeles_truncate before truncate
on public.work_schedules for each statement execute function public.encheck_semaine_ancienne_ecriture_interdite();
create trigger encheck_semaine_personnes_truncate before truncate
on public.employees for each statement execute function public.encheck_semaine_ancienne_ecriture_interdite();
alter table public.employees disable trigger encheck_semaine_personnes_truncate;
alter table public.employee_schedules disable trigger encheck_semaine_anciennes_affectations;
alter table public.work_schedules disable trigger encheck_semaine_anciens_modeles;
alter table public.employee_schedules disable trigger encheck_semaine_anciennes_affectations_truncate;
alter table public.work_schedules disable trigger encheck_semaine_anciens_modeles_truncate;

-- Un transfert modifie aussi l'interprétation des héritages, même si la
-- personne ne possède qu'une exception ou une affectation future versionnée.
-- On refuse cette opération jusqu'à la définition d'un transfert historisé.
create function public.encheck_semaine_transfert_interdit()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_change boolean;
begin
  if tg_op='DELETE' then v_change:=true; else v_change:=old.enterprise_id is distinct from new.enterprise_id; end if;
  if v_change and (
    exists(select 1 from public.encheck_semaine_transition_prototype where enterprise_id=old.enterprise_id or (tg_op='UPDATE' and enterprise_id=new.enterprise_id))
    or exists(select 1 from public.encheck_semaine_prototype v where v.employee_id=old.id)
    or exists(select 1 from public.encheck_exception_prototype x where x.employee_id=old.id)
  ) then raise exception 'Le transfert ou la suppression de cette personne nécessite un parcours historisé.' using errcode='55000'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.encheck_semaine_transfert_interdit() from public, anon, authenticated;
create trigger encheck_semaine_garde_transfert before update of enterprise_id
on public.employees for each row execute function public.encheck_semaine_transfert_interdit();
alter table public.employees disable trigger encheck_semaine_garde_transfert;
create trigger encheck_semaine_garde_suppression before delete
on public.employees for each row execute function public.encheck_semaine_transfert_interdit();
alter table public.employees disable trigger encheck_semaine_garde_suppression;


-- Source : 20261221140000_semaine_conversion_ancien.sql
-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Convertit une plage ancienne unique en
-- semaine détaillée. Cette fonction ne lit ni n'écrit les tables métier et ne
-- prouve rien sur le passé : elle sert seulement à préparer une photographie
-- future, après une lecture atomique et un contrôle explicite des ambiguïtés.

create function public.encheck_semaine_convertir_ancien(
  p_debut time, p_fin time, p_jours integer[], p_pause boolean,
  p_pause_debut time, p_pause_fin time
) returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_compte integer; v_distinct integer; v_resultat jsonb;
begin
  if p_jours is null or coalesce(array_ndims(p_jours),1)>1 then return null; end if;
  select count(*),count(distinct j) into v_compte,v_distinct from unnest(p_jours) j;
  if v_compte<>v_distinct or exists(select 1 from unnest(p_jours) j where j is null or j<1 or j>7) then return null; end if;
  if v_compte>0 then
    if p_debut is null or p_fin is null or p_pause is null or extract(second from p_debut)<>0 or extract(second from p_fin)<>0 then return null; end if;
    if p_pause and (p_pause_debut is null or p_pause_fin is null or extract(second from p_pause_debut)<>0 or extract(second from p_pause_fin)<>0) then return null; end if;
  end if;
  select jsonb_agg(jsonb_build_object(
    'jour',d, 'actif',d=any(p_jours),
    'debut',case when d=any(p_jours) then left(p_debut::text,5) else null end,
    'fin',case when d=any(p_jours) then left(p_fin::text,5) else null end,
    'pause',case when d=any(p_jours) then p_pause else false end,
    'pauseDebut',case when d=any(p_jours) and p_pause then left(p_pause_debut::text,5) else null end,
    'pauseFin',case when d=any(p_jours) and p_pause then left(p_pause_fin::text,5) else null end
  ) order by d) into v_resultat from generate_series(1,7) d;
  if public.encheck_semaine_valide(v_resultat) is not true then return null; end if;
  return v_resultat;
end $$;
revoke all on function public.encheck_semaine_convertir_ancien(time,time,integer[],boolean,time,time) from public, anon, authenticated;


-- Source : 20261221150000_semaine_reprise_atomique.sql
-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Reprise conservatrice d'UNE entreprise.
-- Cette fonction ne constitue PAS une bascule : elle exige que les gardes
-- des anciens clients soient déjà actives dans la transaction et que
-- les lecteurs et écrivains aient tous été migrés au préalable. Les données
-- antérieures à p_effet restent inconnues. Une erreur annule toute la reprise.

create function public.encheck_semaine_reprendre_ancienne(p_enterprise uuid,p_effet date)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid; v_tz text; v_modele record; v_emp record; v_jours jsonb;
  v_defauts integer; v_modeles integer:=0; v_personnes integer:=0;
begin
  v_admin:=public.current_admin_id();
  if v_admin is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
     or public.encheck_fiche_planning_autorise(p_enterprise,'create') is not true
     or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true then
    raise exception 'Reprise non autorisée' using errcode='42501';
  end if;
  -- Un snapshot REPEATABLE READ pris avant les verrous pourrait ignorer une
  -- écriture qui vient juste de finir. La reprise exige READ COMMITTED et des
  -- triggers appliqués normalement, sans mode de réplication spécial.
  if current_setting('transaction_isolation') <> 'read committed' or current_setting('session_replication_role') <> 'origin' then
    raise exception 'Transaction de reprise incompatible' using errcode='55000';
  end if;
  -- Les verrous durent jusqu'au commit de l'appelant, pas jusqu'au retour de
  -- la fonction. Les triggers activés empêchent ensuite les anciens clients de
  -- modifier la photographie. Sans les deux, la reprise serait périmée au commit.
  lock table public.enterprises, public.employees, public.work_schedules, public.employee_schedules in share row exclusive mode;
  lock table public.encheck_semaine_prototype, public.encheck_modele_semaine_prototype, public.encheck_exception_prototype, public.encheck_semaine_transition_prototype in share row exclusive mode;
  if exists (
    select 1 from (values
      ('public.employee_schedules'::regclass,'encheck_semaine_anciennes_affectations'),
      ('public.work_schedules'::regclass,'encheck_semaine_anciens_modeles'),
      ('public.employee_schedules'::regclass,'encheck_semaine_anciennes_affectations_truncate'),
      ('public.work_schedules'::regclass,'encheck_semaine_anciens_modeles_truncate'),
      ('public.employees'::regclass,'encheck_semaine_personnes_truncate'),
      ('public.employees'::regclass,'encheck_semaine_garde_transfert'),
      ('public.employees'::regclass,'encheck_semaine_garde_suppression')
    ) as requis(rel,nom)
    where not exists(select 1 from pg_trigger t where t.tgrelid=requis.rel and t.tgname=requis.nom and t.tgenabled in ('O','A'))
  ) then raise exception 'Les anciennes écritures ne sont pas toutes protégées' using errcode='55000'; end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise and module_planning is true and is_active is true;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) or p_effet is null or p_effet <= (clock_timestamp() at time zone v_tz)::date then
    raise exception 'Date future et entreprise disponibles requises' using errcode='22023';
  end if;
  -- Aucun mélange avec une reprise antérieure ou des décisions préparées à la
  -- main : il faut arbitrer ces cas, pas choisir arbitrairement un gagnant.
  if exists(select 1 from public.encheck_semaine_transition_prototype where enterprise_id=p_enterprise)
     or exists(select 1 from public.encheck_semaine_prototype where enterprise_id=p_enterprise)
     or exists(select 1 from public.encheck_modele_semaine_prototype where enterprise_id=p_enterprise)
     or exists(select 1 from public.encheck_exception_prototype where enterprise_id=p_enterprise) then
    raise exception 'Des décisions versionnées existent déjà' using errcode='55000';
  end if;
  if exists(select 1 from public.work_schedules where enterprise_id=p_enterprise and is_active is null)
     or exists(select 1 from public.employees where enterprise_id=p_enterprise and is_active is null)
     or exists(select 1 from public.employee_schedules s join public.employees e on e.id=s.employee_id where e.enterprise_id=p_enterprise and e.is_active is true and (s.is_active is null or (s.is_active is true and s.use_custom_hours is null))) then
    raise exception 'État ancien ambigu' using errcode='22023';
  end if;
  -- Une validité bornée peut représenter une transition ultérieure : recopier
  -- une seule version la ferait disparaître. À arbitrer avant toute reprise.
  if exists(select 1 from public.work_schedules where enterprise_id=p_enterprise and is_active is true and (valide_du is not null or valide_au is not null or is_default is null)) then
    raise exception 'Modèle daté ou général ambigu' using errcode='22023';
  end if;
  select count(*) into v_defauts from public.work_schedules where enterprise_id=p_enterprise and is_active is true and is_default is true;
  if v_defauts>1 then raise exception 'Plusieurs plannings généraux' using errcode='22023'; end if;
  if exists(select 1 from public.employee_schedules s join public.employees e on e.id=s.employee_id where e.enterprise_id=p_enterprise and e.is_active is true and s.is_active is true group by s.employee_id having count(*)>1) then
    raise exception 'Plusieurs affectations actives' using errcode='22023';
  end if;
  -- Le marqueur et la photographie sont validés ou annulés ensemble. Il ne
  -- bascule aucun lecteur : ce prototype ne doit pas être activé en l'état.
  insert into public.encheck_semaine_transition_prototype(enterprise_id,effet_le,auteur_id) values(p_enterprise,p_effet,v_admin);
  for v_modele in select * from public.work_schedules where enterprise_id=p_enterprise and is_active is true order by id loop
    v_jours:=public.encheck_semaine_convertir_ancien(v_modele.start_time,v_modele.end_time,v_modele.work_days,v_modele.has_break,v_modele.break_start,v_modele.break_end);
    if v_jours is null then raise exception 'Modèle ancien incomplet' using errcode='22023'; end if;
    insert into public.encheck_modele_semaine_prototype(enterprise_id,modele_id,effet_le,jours,auteur_id,parametres_connus,bascule,tolerance_minutes) values(p_enterprise,v_modele.id,p_effet,v_jours,v_admin,true,v_modele.bascule,v_modele.late_tolerance_minutes);
    if v_modele.is_default then
      insert into public.encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,jours,auteur_id,parametres_connus,bascule,tolerance_minutes) values(p_enterprise,null,p_effet,'general',v_jours,v_admin,true,v_modele.bascule,v_modele.late_tolerance_minutes);
    end if;
    v_modeles:=v_modeles+1;
  end loop;
  for v_emp in select e.id as emp_id,s.* from public.employees e left join public.employee_schedules s on s.employee_id=e.id and s.is_active is true where e.enterprise_id=p_enterprise and e.is_active is true order by e.id loop
    if v_emp.use_custom_hours is true then
      v_jours:=public.encheck_semaine_convertir_ancien(v_emp.custom_start_time,v_emp.custom_end_time,v_emp.custom_work_days,v_emp.custom_has_break,v_emp.custom_break_start,v_emp.custom_break_end);
      if v_jours is null then raise exception 'Affectation ancienne incomplète' using errcode='22023'; end if;
      -- Le schéma contrôlé ne comporte pas de tolérance individuelle ; si ce
      -- champ apparaît ensuite, ne pas l'ignorer silencieusement.
      insert into public.encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,jours,auteur_id,parametres_connus,bascule,tolerance_minutes) values(p_enterprise,v_emp.emp_id,p_effet,'personnel',v_jours,v_admin,true,v_emp.custom_bascule,nullif(to_jsonb(v_emp)->>'custom_late_tolerance_minutes','')::integer);
    elsif v_emp.schedule_id is not null then
      if not exists(select 1 from public.encheck_modele_semaine_prototype where enterprise_id=p_enterprise and modele_id=v_emp.schedule_id and effet_le=p_effet) then raise exception 'Modèle affecté indisponible' using errcode='22023'; end if;
      insert into public.encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,modele_id,auteur_id) values(p_enterprise,v_emp.emp_id,p_effet,'modele',v_emp.schedule_id,v_admin);
    else
      insert into public.encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,auteur_id) values(p_enterprise,v_emp.emp_id,p_effet,'herite',v_admin);
    end if;
    v_personnes:=v_personnes+1;
  end loop;
  return jsonb_build_object('modeles',v_modeles,'personnes',v_personnes,'date_effet',p_effet,'general',v_defauts=1);
end $$;
revoke all on function public.encheck_semaine_reprendre_ancienne(uuid,date) from public, anon, authenticated;


-- Source : 20261221160000_semaine_coupure_lecture.sql
-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ : choisit une source, sans essayer de
-- reconstituer le passé ni lire les tables courantes en remplacement.
-- Aucun client ne peut l'appeler ; l'intégration des lecteurs reste à faire.

create function public.encheck_semaine_source_prototype(p_enterprise uuid,p_employee uuid,p_jour date)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_effet date;
begin
  if p_enterprise is null or p_employee is null or p_jour is null
     or not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then
    return jsonb_build_object('systeme','indisponible');
  end if;
  select effet_le into v_effet from public.encheck_semaine_transition_prototype where enterprise_id=p_enterprise;
  if not found or p_jour < v_effet then
    -- Un ancien lecteur autorisé reste responsable du résultat historique.
    -- Ce drapeau ne signifie ni que ce passé est connu, ni qu'il est immuable.
    return jsonb_build_object('systeme','ancien');
  end if;
  return jsonb_build_object('systeme','versionne',
    'horaire',public.encheck_semaine_prototype_resoudre(p_enterprise,p_employee,p_jour),
    'parametres',public.encheck_semaine_prototype_parametres(p_enterprise,p_employee,p_jour));
end $$;
revoke all on function public.encheck_semaine_source_prototype(uuid,uuid,date) from public, anon, authenticated;

-- Période mixte, routée côté serveur. « ancien » ne contient volontairement
-- aucune valeur d'horaire et ne prouve pas que les anciens calculs soient figés.
create function public.encheck_semaine_transition_periode_interne(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_liste jsonb;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null or p_fin<p_debut or p_fin-p_debut>365 then raise exception 'Période invalide' using errcode='22023'; end if;
  if not exists(select 1 from public.enterprises where id=p_enterprise and module_planning is true) then return jsonb_build_object('etat','desactive'); end if;
  select jsonb_agg(jsonb_build_object('jour',p_debut+i,'lecture',public.encheck_semaine_source_prototype(p_enterprise,p_employee,p_debut+i)) order by i)
    into v_liste from generate_series(0,p_fin-p_debut) i;
  return jsonb_build_object('etat','disponible','jours',v_liste);
end $$;
revoke all on function public.encheck_semaine_transition_periode_interne(uuid,uuid,date,date) from public, anon, authenticated;

create function public.encheck_semaine_transition_periode_admin(p_enterprise uuid,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true or not exists(select 1 from public.employees where id=p_employee and enterprise_id=p_enterprise) then raise exception 'Planning indisponible' using errcode='42501'; end if;
  return public.encheck_semaine_transition_periode_interne(p_enterprise,p_employee,p_debut,p_fin);
end $$;
revoke all on function public.encheck_semaine_transition_periode_admin(uuid,uuid,date,date) from public, anon, authenticated;

-- Une grille peut comprendre de nombreuses personnes. L'ensemble est borné
-- et atomique : aucun résultat partiel si une personne sort du périmètre.
create function public.encheck_semaine_transition_grille_admin(p_enterprise uuid,p_employees uuid[],p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_liste jsonb;
begin
  if public.current_admin_id() is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true then raise exception 'Planning indisponible' using errcode='42501'; end if;
  if p_employees is null or coalesce(array_ndims(p_employees),1)<>1 or cardinality(p_employees)<1 or cardinality(p_employees)>100
     or p_debut is null or p_fin is null or p_fin<p_debut or p_fin-p_debut>61
     or exists(select 1 from unnest(p_employees) x where x is null)
     or (select count(distinct x) from unnest(p_employees) x)<>cardinality(p_employees) then
    raise exception 'Période ou personnes invalides' using errcode='22023';
  end if;
  if exists(select 1 from unnest(p_employees) x where not exists(select 1 from public.employees e where e.id=x and e.enterprise_id=p_enterprise and e.is_active is true)) then raise exception 'Planning indisponible' using errcode='42501'; end if;
  select jsonb_agg(jsonb_build_object('employee_id',x.id,'lecture',public.encheck_semaine_transition_periode_interne(p_enterprise,x.id,p_debut,p_fin)) order by x.ordre)
    into v_liste from unnest(p_employees) with ordinality x(id,ordre);
  return jsonb_build_object('personnes',v_liste);
end $$;
revoke all on function public.encheck_semaine_transition_grille_admin(uuid,uuid[],date,date) from public, anon, authenticated;

create function public.encheck_semaine_transition_periode_salarie(p_jeton text,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope:=public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_employee:=nullif(v_scope#>>'{employee,id}','')::uuid; v_enterprise:=nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id where e.id=v_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_transition_periode_interne(v_enterprise,v_employee,p_debut,p_fin) || jsonb_build_object('ok',true);
end $$;
revoke all on function public.encheck_semaine_transition_periode_salarie(text,date,date) from public, anon, authenticated;

create function public.encheck_semaine_transition_periode_borne(p_jeton text,p_employee uuid,p_debut date,p_fin date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_enterprise uuid;
begin
  v_scope:=public.encheck_borne_scope(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_enterprise:=nullif(v_scope->>'enterprise_id','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id where e.id=p_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_transition_periode_interne(v_enterprise,p_employee,p_debut,p_fin) || jsonb_build_object('ok',true);
end $$;
revoke all on function public.encheck_semaine_transition_periode_borne(text,uuid,date,date) from public, anon, authenticated;


-- Source : 20261221170000_semaine_transition_pause.sql
-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Ne pas remplacer l'ancienne RPC ni
-- accorder de droits avant la revue et la migration des clients.
-- La réponse « ancien » est un aiguillage, pas une pause connue : l'appelant
-- doit utiliser le lecteur historique autorisé. Aucun repli n'est permis
-- lorsque le système est versionné, même si la donnée est inconnue.

create function public.encheck_semaine_transition_pause_depuis(p_periode jsonb)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_lecture jsonb; v_pause jsonb;
begin
  if p_periode->'ok' is distinct from 'true'::jsonb then
    return jsonb_build_object('ok',false);
  end if;
  if p_periode->>'etat'='desactive' then
    return jsonb_build_object('ok',true,'etat','desactive');
  end if;
  if p_periode->>'etat' is distinct from 'disponible'
     or jsonb_typeof(p_periode->'jours') is distinct from 'array'
     or jsonb_array_length(p_periode->'jours') <> 1 then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  v_lecture:=p_periode#>'{jours,0,lecture}';
  if v_lecture->>'systeme'='ancien' then
    return jsonb_build_object('ok',true,'systeme','ancien');
  elsif v_lecture->>'systeme' is distinct from 'versionne' then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  v_pause:=public.encheck_semaine_prototype_pause_depuis(v_lecture->'horaire');
  return jsonb_build_object('ok',true,'systeme','versionne','trouvee',v_pause->>'etat'='prevue',
    'revision_horaire',v_lecture#>'{horaire,revision}',
    'revision_parametres',v_lecture#>'{parametres,revision}') || v_pause;
end $$;
revoke all on function public.encheck_semaine_transition_pause_depuis(jsonb) from public, anon, authenticated;

create function public.encheck_semaine_transition_pause_salarie(p_jeton text,p_jour date)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  select public.encheck_semaine_transition_pause_depuis(
    public.encheck_semaine_transition_periode_salarie(p_jeton,p_jour,p_jour));
$$;
create function public.encheck_semaine_transition_pause_borne(p_jeton text,p_employee uuid,p_jour date)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  select public.encheck_semaine_transition_pause_depuis(
    public.encheck_semaine_transition_periode_borne(p_jeton,p_employee,p_jour,p_jour));
$$;
revoke all on function public.encheck_semaine_transition_pause_salarie(text,date),
  public.encheck_semaine_transition_pause_borne(text,uuid,date) from public, anon, authenticated;


-- Source : 20261221180000_semaine_pause_instant.sql
-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Résolution conservatrice d'une pause à un
-- instant fourni par le client, pour deux jours versionnés dont les bascules
-- sont connues et identiques. L'instant n'est pas authentifié par cette RPC.
-- En cas d'ambiguïté : inconnu, jamais d'ancien repli.
-- Ne traite pas l'appartenance d'une pause à un pointage ouvert, ni l'ancien
-- système, ni une frontière de coupure. Voir COORDINATION_PRODUCTION.md.

create function public.encheck_semaine_pause_instant_interne(p_enterprise uuid,p_employee uuid,p_instant timestamptz)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare
  v_tz text; v_module boolean; v_local timestamp; v_jour date; v_veille date; v_cible date;
  v_periode jsonb; v_avant jsonb; v_apres jsonb; v_b1 time; v_b2 time;
  v_pause jsonb;
begin
  if p_enterprise is null or p_employee is null or p_instant is null then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  select timezone,module_planning into v_tz,v_module from public.enterprises where id=p_enterprise;
  if v_module is not true then return jsonb_build_object('ok',true,'etat','desactive'); end if;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','fuseau');
  end if;
  v_local:=p_instant at time zone v_tz;
  v_jour:=v_local::date; v_veille:=v_jour-1;
  v_periode:=public.encheck_semaine_transition_periode_interne(p_enterprise,p_employee,v_veille,v_jour);
  if v_periode->>'etat'='desactive' then return jsonb_build_object('ok',true,'etat','desactive'); end if;
  if v_periode->>'etat' is distinct from 'disponible' or jsonb_array_length(v_periode->'jours')<>2 then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  v_avant:=v_periode#>'{jours,0,lecture}'; v_apres:=v_periode#>'{jours,1,lecture}';
  if v_avant->>'systeme' is distinct from 'versionne' or v_apres->>'systeme' is distinct from 'versionne' then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','source_transition');
  end if;
  if v_avant#>>'{parametres,etat}' is distinct from 'connu'
     or v_apres#>>'{parametres,etat}' is distinct from 'connu'
     or not ((v_avant->'parametres') ? 'bascule')
     or not ((v_apres->'parametres') ? 'bascule') then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','parametres');
  end if;
  -- Une valeur NULL connue signifie minuit, comme le moteur historique.
  -- Les secondes non nulles et 24:00 sont refusées : le moteur web travaille
  -- en minutes et une conversion silencieuse donnerait un autre résultat.
  begin
    v_b1:=coalesce((v_avant#>>'{parametres,bascule}')::time,time '00:00');
    v_b2:=coalesce((v_apres#>>'{parametres,bascule}')::time,time '00:00');
  exception when invalid_datetime_format or datetime_field_overflow then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','parametres');
  end;
  if v_b1>=time '24:00' or v_b2>=time '24:00'
     or extract(second from v_b1)<>0 or extract(second from v_b2)<>0 then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','precision_bascule');
  end if;
  if v_b1<>v_b2 then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','bascules_differentes');
  end if;
  if v_local::time < v_b2 then v_cible:=v_veille; else v_cible:=v_jour; end if;
  v_pause:=public.encheck_semaine_transition_pause_depuis(jsonb_build_object(
    'ok',true,'etat','disponible','jours',jsonb_build_array(
      case when v_cible=v_veille then v_periode#>'{jours,0}' else v_periode#>'{jours,1}' end)));
  return v_pause || jsonb_build_object('jour',v_cible);
end $$;
revoke all on function public.encheck_semaine_pause_instant_interne(uuid,uuid,timestamptz) from public, anon, authenticated;

create function public.encheck_semaine_pause_instant_salarie(p_jeton text,p_instant timestamptz)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope:=public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_employee:=nullif(v_scope#>>'{employee,id}','')::uuid;
  v_enterprise:=nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id
    where e.id=v_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then
    return jsonb_build_object('ok',false);
  end if;
  return public.encheck_semaine_pause_instant_interne(v_enterprise,v_employee,p_instant);
end $$;

create function public.encheck_semaine_pause_instant_borne(p_jeton text,p_employee uuid,p_instant timestamptz)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_enterprise uuid;
begin
  v_scope:=public.encheck_borne_scope(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_enterprise:=nullif(v_scope->>'enterprise_id','')::uuid;
  if not exists(select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id
    where e.id=p_employee and e.enterprise_id=v_enterprise and e.is_active is true and ent.is_active is true) then
    return jsonb_build_object('ok',false);
  end if;
  return public.encheck_semaine_pause_instant_interne(v_enterprise,p_employee,p_instant);
end $$;
revoke all on function public.encheck_semaine_pause_instant_salarie(text,timestamptz),
  public.encheck_semaine_pause_instant_borne(text,uuid,timestamptz) from public, anon, authenticated;


-- Source : 20261221190000_semaine_pause_session.sql
-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Pause d'une session de pointage enregistrée.
-- La date d'horaire est celle de l'ENTRÉE de la session, y compris après
-- minuit ou la bascule, comme l'appariement du calcul web. La session est
-- déduite du serveur, jamais d'un identifiant ou d'un instant client.
-- Refus conservateur des sessions ambiguës et anomalies. Une entrée en
-- attente hors ligne est invisible au serveur : le client doit interdire cet
-- appel tant que sa file n'est pas synchronisée.

create function public.encheck_semaine_pause_session_interne(p_enterprise uuid,p_employee uuid,p_maintenant timestamptz)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_limite numeric; v_rebond numeric; v_debut timestamptz; v_precedent timestamptz;
  v_ancre_in jsonb; v_ancre_out jsonb; v_avant_ancre timestamptz; v_in_ancre timestamptz;
  v_entree timestamptz; v_temps_precedent timestamptz; v_diff numeric;
  v_jour date; v_jour_nouveau date; v_civil date;
  v_web boolean; v_ancien boolean := false; v_nouvel_ancien boolean;
  v_lecture jsonb; v_periode jsonb; v_tz text; r record;
begin
  if p_enterprise is null or p_employee is null or p_maintenant is null then raise exception 'Planning indisponible' using errcode='22023'; end if;
  select ent.timezone into v_tz from public.employees e join public.enterprises ent on ent.id=e.enterprise_id
    where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true and ent.is_active is true;
  if not found then return jsonb_build_object('ok',false); end if;
  if not exists(select 1 from public.enterprises where id=p_enterprise and module_planning is true) then
    return jsonb_build_object('ok',true,'etat','desactive');
  end if;
  if v_tz is null or not exists(select 1 from pg_timezone_names where name=v_tz) then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','fuseau');
  end if;
  v_limite:=public.encheck_seuil(p_enterprise,'appariement_heures',16);
  v_rebond:=public.encheck_seuil(p_enterprise,'seuil_rebond_secondes',60);
  if v_limite is null or v_limite<=0 or v_limite>168 or v_rebond is null or v_rebond<=0 or v_rebond>86400 then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','seuil');
  end if;
  v_debut:=p_maintenant-make_interval(secs=>(v_limite*7200)::double precision);
  -- Aucune décision sur des données futures ou sur une fenêtre coupée dans
  -- une séquence active : la base ne doit pas inventer une entrée initiale.
  if exists(select 1 from public.attendances a where a.enterprise_id=p_enterprise and a.employee_id=p_employee and a.check_time>p_maintenant) then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','pointage_futur');
  end if;
  select max(a.check_time) into v_precedent from public.attendances a
    where a.enterprise_id=p_enterprise and a.employee_id=p_employee and a.check_time<v_debut;
  if exists(select 1 from public.attendances a where a.enterprise_id=p_enterprise and a.employee_id=p_employee and a.check_time is null) then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','historique_incomplet');
  end if;
  if v_precedent is not null then
    -- Ancre conservatrice : les deux derniers événements avant la fenêtre
    -- doivent être une entrée puis une sortie réelles, uniques et appariables.
    -- L'entrée doit elle-même être séparée du badge précédent par plus que
    -- les seuils d'appariement et de reprise. Le simple âge d'une entrée non
    -- fermée ne prouve jamais que l'état à la frontière est fermé.
    select to_jsonb(a) into v_ancre_out from public.attendances a
      where a.enterprise_id=p_enterprise and a.employee_id=p_employee and a.check_time=v_precedent limit 1;
    select to_jsonb(a) into v_ancre_in from public.attendances a
      where a.enterprise_id=p_enterprise and a.employee_id=p_employee and a.check_time<v_precedent
      order by a.check_time desc limit 1;
    v_in_ancre:=(v_ancre_in->>'check_time')::timestamptz;
    select max(a.check_time) into v_avant_ancre from public.attendances a
      where a.enterprise_id=p_enterprise and a.employee_id=p_employee and a.check_time<v_in_ancre;
    if v_ancre_out->>'check_type' is distinct from 'out' or v_ancre_in->>'check_type' is distinct from 'in'
       or v_ancre_in->>'anomalie' is not null or v_ancre_out->>'anomalie' is not null
       or coalesce((v_ancre_in->>'is_auto_closed')::boolean,false) or coalesce((v_ancre_out->>'is_auto_closed')::boolean,false)
       or v_ancre_in->>'estimation_remplacee_le' is not null or v_ancre_out->>'estimation_remplacee_le' is not null
       or v_ancre_in->>'estimation_source_id' is not null or v_ancre_out->>'estimation_source_id' is not null
       or extract(epoch from v_precedent-v_in_ancre)<v_rebond
       or extract(epoch from v_precedent-v_in_ancre)>v_limite*3600
       or (v_avant_ancre is not null and extract(epoch from v_in_ancre-v_avant_ancre)<=greatest(v_limite*3600,8*3600))
       or (select count(*) from public.attendances a where a.enterprise_id=p_enterprise and a.employee_id=p_employee and a.check_time=v_precedent)<>1
       or (select count(*) from public.attendances a where a.enterprise_id=p_enterprise and a.employee_id=p_employee and a.check_time=v_in_ancre)<>1 then
      return jsonb_build_object('ok',true,'etat','inconnu','raison','historique_incomplet');
    end if;
  end if;
  for r in select a.check_time,a.check_type::text type,a.anomalie,a.is_auto_closed,a.estimation_remplacee_le,
      to_jsonb(a)->>'estimation_source_id' source_estimation
      from public.attendances a where a.enterprise_id=p_enterprise and a.employee_id=p_employee
        and a.check_time>=v_debut and a.check_time<=p_maintenant order by a.check_time loop
    if v_temps_precedent=r.check_time or r.anomalie is not null or coalesce(r.is_auto_closed,false)
       or r.estimation_remplacee_le is not null or r.source_estimation is not null
       or r.type not in ('in','out') or r.type is null then
      return jsonb_build_object('ok',true,'etat','inconnu','raison','session_ambigue');
    end if;
    v_temps_precedent:=r.check_time;
    if r.type='in' then
      -- Une entrée ancienne ne peut être routée vers l'ancien système que si
      -- ses deux jours métier possibles (jour civil et veille) sont anciens.
      -- Cela n'établit ni sa date métier, ni une pause historique immuable.
      -- La frontière mixte, les bascules inconnues et autres erreurs refusent.
      v_lecture:=public.encheck_semaine_pause_instant_interne(p_enterprise,p_employee,r.check_time);
      v_nouvel_ancien:=false; v_jour_nouveau:=null;
      if v_lecture->>'systeme'='versionne' and v_lecture->>'jour' is not null then
        v_jour_nouveau:=(v_lecture->>'jour')::date;
      elsif v_lecture->>'etat'='inconnu' and v_lecture->>'raison'='source_transition' then
        v_civil:=(r.check_time at time zone v_tz)::date;
        v_periode:=public.encheck_semaine_transition_periode_interne(p_enterprise,p_employee,v_civil-1,v_civil);
        if v_periode->>'etat'='disponible' and jsonb_array_length(v_periode->'jours')=2
           and v_periode#>>'{jours,0,lecture,systeme}'='ancien'
           and v_periode#>>'{jours,1,lecture,systeme}'='ancien' then
          v_nouvel_ancien:=true;
        else
          return jsonb_build_object('ok',true,'etat','inconnu','raison','jour_indisponible');
        end if;
      else
        return jsonb_build_object('ok',true,'etat','inconnu','raison','jour_indisponible');
      end if;
      if v_entree is null then
        -- Après une sortie réelle, chaque entrée ouvre sa propre session.
        -- Son jour métier dépend du fuseau et de la bascule versionnée.
        v_entree:=r.check_time; v_jour:=v_jour_nouveau; v_ancien:=v_nouvel_ancien;
      else
        -- Sans jour historique prouvé, deux entrées ne peuvent être appariées
        -- avec la règle web basée sur le jour métier.
        if v_ancien or v_nouvel_ancien then
          return jsonb_build_object('ok',true,'etat','inconnu','raison','appariement_ancien');
        end if;
        v_diff:=extract(epoch from r.check_time-v_entree);
        v_web:=v_diff>=0 and v_diff<=v_limite*3600 and
          (v_jour_nouveau=v_jour or (r.check_time at time zone v_tz)::time < time '06:00');
        if not v_web then
          -- Le calcul ancien crée une clôture virtuelle ici ; le parcours
          -- versionné ne la suppose pas fiable sans grille vérifiée.
          return jsonb_build_object('ok',true,'etat','inconnu','raison','appariement_incompatible');
        end if;
      end if;
    elsif v_entree is not null then
      v_diff:=extract(epoch from r.check_time-v_entree);
      if v_diff>v_limite*3600 then
        -- Pointages peut encore rattacher une garde longue ; le calcul web
        -- la clôture virtuellement. Ne pas choisir silencieusement.
        return jsonb_build_object('ok',true,'etat','inconnu','raison','appariement_divergent');
      elsif not (v_diff>=0 and v_diff<v_rebond) then
        v_entree:=null; v_jour:=null; v_ancien:=false;
      end if;
    else
      -- Une sortie sans entrée connue n'est pas une preuve que la session
      -- précédente est fermée : l'entrée peut manquer à la fenêtre ou à la
      -- synchronisation. Ne pas considérer l'entrée suivante isolément.
      return jsonb_build_object('ok',true,'etat','inconnu','raison','paire_incomplete');
    end if;
  end loop;
  if v_entree is null or v_entree<p_maintenant-make_interval(secs=>(v_limite*3600)::double precision) then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','session_indisponible');
  end if;
  -- L'aiguillage ancien n'est pas une pause, ni une autorisation de faire un
  -- second appel non atomique : aucun droit client n'est accordé au prototype.
  if v_ancien then
    return jsonb_build_object('ok',true,'systeme','ancien','entree',v_entree);
  end if;
  -- L'instant provient du badge enregistré ; le client peut ainsi vérifier le
  -- jour et les versions, sans choisir lui-même une date civile.
  return public.encheck_semaine_pause_instant_interne(p_enterprise,p_employee,v_entree)
    || jsonb_build_object('entree',v_entree);
end $$;
revoke all on function public.encheck_semaine_pause_session_interne(uuid,uuid,timestamptz) from public,anon,authenticated;

-- Enveloppe privée réutilisée par les deux canaux après validation du jeton.
-- Le calcul interne vérifie que le salarié appartient à cette entreprise et
-- que les deux sont actifs. En cas de refus, ne rien révéler du périmètre.
create function public.encheck_semaine_pause_session_identifiee(p_enterprise uuid,p_employee uuid,p_maintenant timestamptz)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_resultat jsonb;
begin
  v_resultat:=public.encheck_semaine_pause_session_interne(p_enterprise,p_employee,p_maintenant);
  if v_resultat->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  return v_resultat || jsonb_build_object('enterprise_id',p_enterprise,'employee_id',p_employee);
end $$;
revoke all on function public.encheck_semaine_pause_session_identifiee(uuid,uuid,timestamptz) from public,anon,authenticated;

create or replace function public.encheck_semaine_pause_session_salarie(p_jeton text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope:=public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_employee:=nullif(v_scope#>>'{employee,id}','')::uuid; v_enterprise:=nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  return public.encheck_semaine_pause_session_identifiee(v_enterprise,v_employee,statement_timestamp());
end $$;

create or replace function public.encheck_semaine_pause_session_borne(p_jeton text,p_employee uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_enterprise uuid;
begin
  v_scope:=public.encheck_borne_scope(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_enterprise:=nullif(v_scope->>'enterprise_id','')::uuid;
  return public.encheck_semaine_pause_session_identifiee(v_enterprise,p_employee,statement_timestamp());
end $$;
revoke all on function public.encheck_semaine_pause_session_salarie(text),
  public.encheck_semaine_pause_session_borne(text,uuid) from public,anon,authenticated;


-- Source : 20261221220000_semaine_pause_garde_entreprise.sql
-- PRÉPARATION PRIVÉE, NON DÉPLOYÉE. À appliquer après les prototypes de
-- session et le contrat de sélection d'entreprise. Vérifie le mode dans le
-- même appel que la lecture : un sélecteur client n'est pas une autorisation.
-- Aucun droit client n'est accordé par ce fichier.

-- Avant coupure, la configuration de pause ancienne n'est pas historisée.
-- Un aiguillage « ancien » seul ne prouve pas la pause à l'entrée : transmettre
-- explicitement un état inconnu au lieu d'encourager un second appel ancien.
-- Les entreprises non basculées gardent leur parcours historique habituel.
create function public.encheck_semaine_pause_session_reponse(p_enterprise uuid,p_employee uuid,p_maintenant timestamptz)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_resultat jsonb;
begin
  v_resultat:=public.encheck_semaine_pause_session_identifiee(p_enterprise,p_employee,p_maintenant);
  if v_resultat->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  if v_resultat->>'systeme'='ancien' then
    return v_resultat || jsonb_build_object('etat','inconnu','raison','pause_ancienne_non_historisee');
  end if;
  return v_resultat;
end $$;
revoke all on function public.encheck_semaine_pause_session_reponse(uuid,uuid,timestamptz) from public,anon,authenticated;

create or replace function public.encheck_semaine_pause_session_salarie(p_jeton text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_mode jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope:=public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_employee:=nullif(v_scope#>>'{employee,id}','')::uuid;
  v_enterprise:=nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  if not exists(select 1 from public.employees e where e.id=v_employee
      and e.enterprise_id=v_enterprise and e.is_active is true) then
    return jsonb_build_object('ok',false);
  end if;
  v_mode:=public.encheck_mode_pause_interne(v_enterprise);
  if v_mode->>'ok' is distinct from 'true' or v_mode->>'mode' is distinct from 'session' then
    return jsonb_build_object('ok',false);
  end if;
  return public.encheck_semaine_pause_session_reponse(v_enterprise,v_employee,statement_timestamp());
end $$;

create or replace function public.encheck_semaine_pause_session_borne(p_jeton text,p_employee uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_mode jsonb; v_enterprise uuid;
begin
  v_scope:=public.encheck_borne_scope(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_enterprise:=nullif(v_scope->>'enterprise_id','')::uuid;
  if v_enterprise is null or p_employee is null or not exists(
    select 1 from public.employees e where e.id=p_employee
      and e.enterprise_id=v_enterprise and e.is_active is true
  ) then return jsonb_build_object('ok',false); end if;
  v_mode:=public.encheck_mode_pause_interne(v_enterprise);
  if v_mode->>'ok' is distinct from 'true' or v_mode->>'mode' is distinct from 'session' then
    return jsonb_build_object('ok',false);
  end if;
  return public.encheck_semaine_pause_session_reponse(v_enterprise,p_employee,statement_timestamp());
end $$;

revoke all on function public.encheck_semaine_pause_session_salarie(text),
  public.encheck_semaine_pause_session_borne(text,uuid) from public,anon,authenticated;

grant execute on function public.encheck_semaine_pause_session_salarie(text), public.encheck_semaine_pause_session_borne(text,uuid) to anon,authenticated;
commit;
