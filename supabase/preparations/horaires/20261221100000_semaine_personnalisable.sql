-- PROTOTYPE ISOLÉ, NE PAS APPLIQUER : aucun lecteur métier existant n'utilise
-- ces données. Une bascule exige aussi la migration Pointage et les gardes
-- contre les anciennes écritures. Les dates avant couverture restent inconnues.
begin;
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
commit;
