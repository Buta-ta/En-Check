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
-- conserver exactement la bascule historique. Le raccordement direct de la
-- lecture des propositions figure plus bas ; l'auto-clôture reste à raccorder.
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
-- La fonction historique de proposition est remplacée sur place : elle lit
-- les cases datées mais reste sans activation dans la recette Pointages. La
-- décision doit encore contrôler la révision et sa concurrence avant usage.
do $installation_proposition$
begin
 if to_regprocedure('public.encheck_proposer_pointage(uuid)') is not null then
  execute $definition_proposition$
CREATE OR REPLACE FUNCTION public.encheck_proposer_pointage(p_source uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $fonction_proposition$
DECLARE s public.attendances%ROWTYPE; r jsonb; g jsonb; tz text; plan timestamptz;
 candidate timestamptz; history timestamptz; tolerance numeric; days integer; minimum integer;
 arrival_window numeric; max_hours numeric; min_minutes numeric; n integer; spread numeric;
 median_seconds double precision; proofs jsonb; candidate_day date; entry_seconds numeric;
 case_p public.encheck_planning_cases%ROWTYPE; case_g public.encheck_planning_cases%ROWTYPE;
 case_choisie public.encheck_planning_cases%ROWTYPE; grille_veille jsonb;
 case_p_veille public.encheck_planning_cases%ROWTYPE; case_g_veille public.encheck_planning_cases%ROWTYPE;
 case_veille public.encheck_planning_cases%ROWTYPE; source_case text;
 grille_initiale jsonb; planning_actif boolean;
BEGIN
 SELECT * INTO s FROM public.attendances WHERE id=p_source;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pointage inaccessible' USING ERRCODE='42501'; END IF;
 IF NOT public.encheck_est_admin_de(s.enterprise_id) THEN RAISE EXCEPTION 'Pointage inaccessible' USING ERRCODE='42501'; END IF;
 IF public.encheck_mode_estimation(s.enterprise_id)='desactive' THEN
   RETURN jsonb_build_object('kind','desactive','eligible',false,'reason','Les estimations sont désactivées pour cette entreprise.');
 END IF;
 IF EXISTS(SELECT 1 FROM public.attendances WHERE estimation_source_id=p_source) THEN
   RETURN jsonb_build_object('kind','deja_consignee','eligible',false,'reason','Une estimation existe déjà : conserver sa décision et recharger la fiche.');
 END IF;
 r:=public.encheck_analyser_pointage(p_source);
 -- Ne pas transformer un départ suspect ou une divergence en journée forfaitaire.
 IF r->>'kind' IS DISTINCT FROM 'sortie_cohorte' THEN RETURN r||jsonb_build_object('eligible',false); END IF;
 -- Vérifier tous les témoins retenus ; on s’abstient plutôt que sélectionner après coup.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r->'evidence') x
   LEFT JOIN public.attendances a ON a.id=(x->>'entree_id')::uuid
   WHERE a.id IS NULL
     OR nullif(to_jsonb(a)->>'geofence_id','') IS DISTINCT FROM nullif(to_jsonb(s)->>'geofence_id','')
     OR NOT public.encheck_perimetre_compatible(s.employee_id,a.employee_id,s.enterprise_id,s.check_time)) THEN
   RETURN r||jsonb_build_object('kind','perimetre_incompatible','eligible',false,
     'reason','Les collègues retenus ne partagent pas les mêmes sites/équipes renseignés. Confirmation manuelle nécessaire.');
 END IF;
 tz:=public.encheck_fuseau(s.enterprise_id);
 candidate_day:=(s.check_time AT TIME ZONE tz)::date;
 IF candidate_day >= (now() AT TIME ZONE tz)::date THEN
   RETURN r||jsonb_build_object('kind','en_cours','eligible',false,'reason','Journée encore en cours : aucune proposition activée.');
 END IF;
 tolerance:=public.encheck_seuil(s.enterprise_id,'contexte_ecart_minutes',30);
 days:=public.encheck_seuil(s.enterprise_id,'contexte_historique_jours',28)::integer;
 minimum:=public.encheck_seuil(s.enterprise_id,'contexte_historique_min',3)::integer;
 arrival_window:=public.encheck_seuil(s.enterprise_id,'contexte_historique_arrivee_minutes',90);
 max_hours:=public.encheck_seuil(s.enterprise_id,'plafond_invention_heures',12);
 min_minutes:=public.encheck_seuil(s.enterprise_id,'duree_minimale_session_minutes',30);
 IF tolerance<=0 OR days NOT BETWEEN 1 AND 366 OR minimum<3 OR arrival_window<=0 OR max_hours<=0 OR min_minutes<=0 THEN
   RETURN jsonb_build_object('kind','reglages_invalides','eligible',false,'reason','Réglages de contexte incohérents.');
 END IF;
 candidate:=(r->>'proposed_out')::timestamptz;
 IF EXISTS(SELECT 1 FROM public.attendances a WHERE a.employee_id=s.employee_id AND a.enterprise_id=s.enterprise_id
   AND a.check_type='in' AND a.check_time>s.check_time AND a.check_time<=candidate) THEN
   RETURN r||jsonb_build_object('eligible',false,'reason','Une autre entrée apparaît avant la sortie proposée : vérifier les sessions.');
 END IF;
 g:=public.encheck_grille_au_jour(s.employee_id,s.enterprise_id,candidate_day);
 grille_initiale:=g;
 SELECT coalesce(e.module_planning IS TRUE AND e.is_active IS TRUE,false) INTO planning_actif FROM public.enterprises e WHERE e.id=s.enterprise_id;
 -- Consommer directement les dernières décisions de Planning. La priorité est
 -- identique à la grille : personnelle, affectation existante, générale.
 IF planning_actif IS TRUE THEN
   IF NOT EXISTS(SELECT 1 FROM public.employees e WHERE e.id=s.employee_id AND e.enterprise_id=s.enterprise_id) THEN
     RETURN r||jsonb_build_object('kind','planning_indisponible','eligible',false,'reason','Périmètre du planning indisponible.');
   END IF;
   SELECT * INTO case_p FROM public.encheck_planning_cases c WHERE c.enterprise_id=s.enterprise_id AND c.employee_id=s.employee_id AND c.jour=candidate_day ORDER BY c.revision DESC LIMIT 1;
   SELECT * INTO case_g FROM public.encheck_planning_cases c WHERE c.enterprise_id=s.enterprise_id AND c.employee_id IS NULL AND c.jour=candidate_day ORDER BY c.revision DESC LIMIT 1;
   -- Une entrée après minuit dans une case de nuit de la veille n'identifie
   -- pas à elle seule le jour de travail : ne pas proposer une fausse heure.
   grille_veille:=public.encheck_grille_au_jour(s.employee_id,s.enterprise_id,candidate_day-1);
   SELECT * INTO case_p_veille FROM public.encheck_planning_cases c WHERE c.enterprise_id=s.enterprise_id AND c.employee_id=s.employee_id AND c.jour=candidate_day-1 ORDER BY c.revision DESC LIMIT 1;
   SELECT * INTO case_g_veille FROM public.encheck_planning_cases c WHERE c.enterprise_id=s.enterprise_id AND c.employee_id IS NULL AND c.jour=candidate_day-1 ORDER BY c.revision DESC LIMIT 1;
   IF case_p_veille.id IS NOT NULL AND NOT case_p_veille.reprise_general THEN
     case_veille:=case_p_veille;
   ELSIF case_p_veille.reprise_general IS TRUE OR coalesce(grille_veille->>'source','aucune') NOT IN ('custom','liee') THEN
     case_veille:=case_g_veille;
   END IF;
   IF case_veille.id IS NOT NULL AND case_veille.actif AND case_veille.fin<case_veille.debut
      AND (s.check_time AT TIME ZONE tz)::time<case_veille.fin THEN
     RETURN r||jsonb_build_object('kind','planning_ambigu','eligible',false,'reason','Entrée après minuit dans la nuit prévue la veille : jour de travail à vérifier.');
   END IF;
   IF case_p.id IS NOT NULL AND NOT case_p.reprise_general THEN
     case_choisie:=case_p; source_case:='custom';
   ELSIF case_p.reprise_general IS TRUE THEN
     IF case_g.id IS NOT NULL THEN case_choisie:=case_g; source_case:='defaut';
     ELSE g:=public.encheck_grille_au_jour(NULL,s.enterprise_id,candidate_day); END IF;
   ELSIF coalesce(g->>'source','aucune') NOT IN ('custom','liee') AND case_g.id IS NOT NULL THEN
     case_choisie:=case_g; source_case:='defaut';
   END IF;
   IF case_choisie.id IS NOT NULL THEN
     IF NOT case_choisie.actif THEN
       RETURN r||jsonb_build_object('kind','repos_prevu','eligible',false,'planning_case_id',case_choisie.id,'planning_case_revision',case_choisie.revision::text,'reason','Repos prévu : aucune sortie proposée automatiquement.');
     END IF;
     g:=jsonb_build_object('source',source_case,'start_time',to_char(case_choisie.debut,'HH24:MI'),
       'end_time',to_char(case_choisie.fin,'HH24:MI'),
       'start_minutes',(extract(epoch from case_choisie.debut)/60)::int,
       'end_minutes',(extract(epoch from case_choisie.fin)/60)::int,
       'bascule_minutes',0,'date_jour',candidate_day::text);
     r:=r||jsonb_build_object('planning_case_id',case_choisie.id,'planning_case_revision',case_choisie.revision::text);
   END IF;
 END IF;
 plan:=public.encheck_heure_de_fin_prevue(s.check_time,g,tz);
 IF case_choisie.id IS NOT NULL AND plan IS NULL THEN
   RETURN r||jsonb_build_object('kind','planning_ambigu','eligible',false,
     'reason','La fin prévue de la case ne suit pas l’entrée : vérification nécessaire.');
 END IF;
 -- L'absence de décision est aussi une décision observable : conserver les
 -- quatre identifiants, même masqués par une affectation ou un retour général.
 r:=r||jsonb_build_object('planning',plan,'planning_source',g->>'source',
   'planning_preuve',jsonb_build_object('source_id',p_source,'entree',s.check_time,'date',candidate_day,
     'fuseau',tz,'actif',planning_actif,'initiale',grille_initiale,'veille',grille_veille,'retenue',g,
     'personnelle',case_p.id::text,'generale',case_g.id::text,'personnelle_veille',case_p_veille.id::text,'generale_veille',case_g_veille.id::text));
 IF plan IS NOT NULL AND abs(extract(epoch FROM plan-candidate))>tolerance*60 THEN
   RETURN r||jsonb_build_object('kind','conflit_planning','eligible',false,
     'reason','Le planning et les départs du groupe divergent. Aucune heure activée : vérifier avec le responsable.');
 END IF;
 entry_seconds:=extract(epoch FROM (s.check_time AT TIME ZONE tz)::time);
 -- Historique PERSONNEL uniquement, sessions consécutives, avant le jour examiné.
 WITH events AS (
   SELECT a.*,lead(check_time) OVER w out_time,lead(check_type) OVER w out_type,
     lead(is_auto_closed) OVER w out_auto,lead(method) OVER w out_method,
     lead(modifie_le) OVER w out_modified,lead(anomalie) OVER w out_anomaly
   FROM public.attendances a WHERE employee_id=s.employee_id AND enterprise_id=s.enterprise_id
     AND check_time>=s.check_time-make_interval(days=>days)
     AND check_time<(candidate_day::timestamp AT TIME ZONE tz)
   WINDOW w AS (ORDER BY check_time,id)
 ), samples AS (
   SELECT *, (check_time AT TIME ZONE tz)::date d,
     extract(epoch FROM (out_time AT TIME ZONE tz)-((check_time AT TIME ZONE tz)::date)::timestamp) seconds
   FROM events WHERE check_type='in' AND out_type='out'
     AND is_auto_closed IS NOT TRUE AND out_auto IS NOT TRUE
     AND method IS DISTINCT FROM 'auto_close' AND out_method IS DISTINCT FROM 'auto_close'
     AND modifie_le IS NULL AND out_modified IS NULL AND anomalie IS NULL AND out_anomaly IS NULL
     AND extract(epoch FROM out_time-check_time) BETWEEN min_minutes*60 AND max_hours*3600
     AND least(abs(extract(epoch FROM (check_time AT TIME ZONE tz)::time)-entry_seconds),
       86400-abs(extract(epoch FROM (check_time AT TIME ZONE tz)::time)-entry_seconds))<=arrival_window*60
 ), single_days AS (
   SELECT * FROM samples WHERE d IN (SELECT d FROM samples GROUP BY d HAVING count(*)=1)
 ) SELECT count(*),max(seconds)-min(seconds),percentile_cont(0.5) WITHIN GROUP(ORDER BY seconds::double precision),
   jsonb_agg(jsonb_build_object('entree',check_time,'sortie',out_time)) INTO n,spread,median_seconds,proofs FROM single_days;
 IF n>=minimum THEN
   IF spread>tolerance*60 THEN
     RETURN r||jsonb_build_object('kind','historique_variable','eligible',false,'history_count',n,
       'reason','Historique personnel variable : aucune proposition activée sans vérification.');
   END IF;
   history:=(candidate_day::timestamp+make_interval(secs=>median_seconds)) AT TIME ZONE tz;
   r:=r||jsonb_build_object('history_out',history,'history_count',n,'history_evidence',proofs);
   IF abs(extract(epoch FROM history-candidate))>tolerance*60 THEN
     RETURN r||jsonb_build_object('kind','conflit_historique','eligible',false,
       'reason','Les habitudes personnelles et les départs du groupe divergent. Vérification nécessaire.');
   END IF;
 END IF;
 IF candidate>now() OR extract(epoch FROM candidate-s.check_time) NOT BETWEEN min_minutes*60 AND max_hours*3600 THEN
   RETURN r||jsonb_build_object('eligible',false,'reason','Proposition hors des limites de durée autorisées.');
 END IF;
 RETURN r||jsonb_build_object('eligible',true,'source_id',p_source,'history_count',n,'payable',false,
   'reason','Sorties concordantes du groupe, sans contradiction détectée. Planning et historique vérifiés lorsqu’ils sont disponibles ; périmètre limité aux informations renseignées. Validation humaine requise.');
END $fonction_proposition$;
  $definition_proposition$;
 end if;
end $installation_proposition$;

-- Décision : l'ancien contrat est conservé hors Planning actif ; quand
-- Planning est actif une preuve précise est requise par la surcharge à 6
-- paramètres, sans accorder d'accès direct aux cases.
do $installation_decision$
begin
 if to_regprocedure('public.encheck_proposition_decider(uuid,text,timestamp with time zone,integer,text)') is not null then
  execute $definition_ancienne$
CREATE OR REPLACE FUNCTION public.encheck_proposition_decider(
 p_source uuid, p_decision text, p_attendue timestamptz,
 p_ajustement_minutes integer DEFAULT 0, p_motif text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $fonction_decision_ancienne$
DECLARE s public.attendances%ROWTYPE; r jsonb; target timestamptz; row_id uuid;
BEGIN
 SELECT * INTO s FROM public.attendances WHERE id=p_source;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pointage inaccessible' USING ERRCODE='42501'; END IF;
 IF NOT public.encheck_est_admin_de(s.enterprise_id) THEN RAISE EXCEPTION 'Pointage inaccessible' USING ERRCODE='42501'; END IF;
 -- Ancien client : permis si Planning n'est pas activé, sinon impossible de
 -- vérifier la case vue. Le verrou de ligne empêche un changement d'option.
 IF current_setting('transaction_isolation') <> 'read committed' THEN
   RETURN jsonb_build_object('ok',false,'erreur','Transaction incompatible. Rechargez.');
 END IF;
 PERFORM set_config('lock_timeout','5s',true);
 PERFORM 1 FROM public.enterprises e WHERE e.id=s.enterprise_id FOR SHARE;
 IF EXISTS(SELECT 1 FROM public.enterprises e WHERE e.id=s.enterprise_id AND e.module_planning IS TRUE AND e.is_active IS TRUE) THEN
   RETURN jsonb_build_object('ok',false,'erreur','Planning actif : rechargez la proposition avec la version actuelle.');
 END IF;
 IF p_decision IS NULL OR p_decision NOT IN ('valider','rejeter') OR p_ajustement_minutes IS NULL THEN
   RETURN jsonb_build_object('ok',false,'erreur','Décision invalide.'); END IF;
 -- Très court verrou d’écriture : évite une arrivée QR/cron entre relecture et insertion.
 -- Limité à 5 secondes d’attente, aucun appel réseau dans la transaction.
 PERFORM set_config('lock_timeout','5s',true);
 LOCK TABLE public.attendances IN SHARE ROW EXCLUSIVE MODE;
 r:=public.encheck_proposer_pointage(p_source);
 IF r->>'eligible' IS DISTINCT FROM 'true' OR p_attendue IS NULL
    OR (r->>'proposed_out')::timestamptz IS DISTINCT FROM p_attendue THEN
   RETURN jsonb_build_object('ok',false,'erreur','Les indices ont changé ou une décision existe déjà. Rechargez la journée.'); END IF;
 SELECT * INTO s FROM public.attendances WHERE id=p_source;
 IF p_ajustement_minutes<>0 AND nullif(btrim(p_motif),'') IS NULL THEN
   RETURN jsonb_build_object('ok',false,'erreur','Un motif est requis pour ajuster l’heure.'); END IF;
 target:=p_attendue+make_interval(mins=>p_ajustement_minutes);
 IF target>now() OR extract(epoch FROM target-s.check_time) NOT BETWEEN
   public.encheck_seuil(s.enterprise_id,'duree_minimale_session_minutes',30)*60
   AND public.encheck_seuil(s.enterprise_id,'plafond_invention_heures',12)*3600 THEN
   RETURN jsonb_build_object('ok',false,'erreur','Heure ajustée hors des limites autorisées.'); END IF;
 INSERT INTO public.attendances(employee_id,enterprise_id,check_time,check_type,method,is_auto_closed,
   estimation_source_id,estimation_niveau,estimation_confiance,estimation_detail,
   estimation_validee_le,estimation_validee_par,estimation_remplacee_le,anomalie)
 VALUES(s.employee_id,s.enterprise_id,target,'out','auto_close',true,p_source,2,NULL,
   r||jsonb_build_object('motif',p_motif,'ajustement_minutes',p_ajustement_minutes),
   CASE WHEN p_decision='valider' THEN now() END,
   CASE WHEN p_decision='valider' THEN public.encheck_auteur_actuel() END,
   CASE WHEN p_decision='rejeter' THEN now() END,
   CASE WHEN p_decision='rejeter' THEN 'sortie_presumee_rejetee' END) RETURNING id INTO row_id;
 INSERT INTO public.encheck_pointages_journal(enterprise_id,employee_id,attendance_id,action,motif,snapshot,pipeline,auteur)
 VALUES(s.enterprise_id,s.employee_id,row_id,
   CASE WHEN p_decision='valider' THEN 'estimation_validee' ELSE 'estimation_rejetee' END,
   coalesce(p_motif,p_decision),r||jsonb_build_object('heure_retenue',target),
   'encheck_proposition_decider',public.encheck_auteur_actuel());
 RETURN jsonb_build_object('ok',true,'ligne_id',row_id,'statut',p_decision);
END $fonction_decision_ancienne$;
  $definition_ancienne$;
  execute $definition_case$
CREATE OR REPLACE FUNCTION public.encheck_proposition_decider(
 p_source uuid, p_decision text, p_attendue timestamptz,
 p_ajustement_minutes integer, p_motif text, p_planning_attendu jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $fonction_decision_case$
DECLARE s public.attendances%ROWTYPE; r jsonb; target timestamptz; row_id uuid;
BEGIN
 SELECT * INTO s FROM public.attendances WHERE id=p_source;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pointage inaccessible' USING ERRCODE='42501'; END IF;
 IF NOT public.encheck_est_admin_de(s.enterprise_id) THEN RAISE EXCEPTION 'Pointage inaccessible' USING ERRCODE='42501'; END IF;
 IF current_setting('transaction_isolation') <> 'read committed' THEN
   RETURN jsonb_build_object('ok',false,'erreur','Transaction incompatible. Rechargez.');
 END IF;
 IF p_planning_attendu IS NULL OR jsonb_typeof(p_planning_attendu) IS DISTINCT FROM 'object' THEN
   RETURN jsonb_build_object('ok',false,'erreur','Planning attendu manquant. Rechargez.');
 END IF;
 IF p_decision IS NULL OR p_decision NOT IN ('valider','rejeter') OR p_ajustement_minutes IS NULL THEN
   RETURN jsonb_build_object('ok',false,'erreur','Décision invalide.'); END IF;
 -- Très court verrou d’écriture : évite une arrivée QR/cron entre relecture et insertion.
 -- Limité à 5 secondes d’attente, aucun appel réseau dans la transaction.
 PERFORM set_config('lock_timeout','5s',true);
 -- Même verrou transactionnel que les écritures de cases : la lecture
 -- suivante voit un éventuel commit précédent et bloque les suivants.
 PERFORM pg_advisory_xact_lock(hashtextextended('planning-cases:'||s.enterprise_id::text,0));
 -- Les replis historiques ne sont pas couverts par le verrou de cases.
 LOCK TABLE public.employee_schedules, public.work_schedules IN SHARE MODE;
 PERFORM 1 FROM public.enterprises e WHERE e.id=s.enterprise_id FOR SHARE;
 PERFORM 1 FROM public.employees e WHERE e.id=s.employee_id AND e.enterprise_id=s.enterprise_id FOR SHARE;
 LOCK TABLE public.attendances IN SHARE ROW EXCLUSIVE MODE;
 r:=public.encheck_proposer_pointage(p_source);
 IF r->>'eligible' IS DISTINCT FROM 'true' OR p_attendue IS NULL
    OR (r->>'proposed_out')::timestamptz IS DISTINCT FROM p_attendue
    OR r->'planning_preuve' IS DISTINCT FROM p_planning_attendu THEN
   RETURN jsonb_build_object('ok',false,'erreur','Les indices ont changé ou une décision existe déjà. Rechargez la journée.'); END IF;
 SELECT * INTO s FROM public.attendances WHERE id=p_source;
 IF p_ajustement_minutes<>0 AND nullif(btrim(p_motif),'') IS NULL THEN
   RETURN jsonb_build_object('ok',false,'erreur','Un motif est requis pour ajuster l’heure.'); END IF;
 target:=p_attendue+make_interval(mins=>p_ajustement_minutes);
 IF target>now() OR extract(epoch FROM target-s.check_time) NOT BETWEEN
   public.encheck_seuil(s.enterprise_id,'duree_minimale_session_minutes',30)*60
   AND public.encheck_seuil(s.enterprise_id,'plafond_invention_heures',12)*3600 THEN
   RETURN jsonb_build_object('ok',false,'erreur','Heure ajustée hors des limites autorisées.'); END IF;
 INSERT INTO public.attendances(employee_id,enterprise_id,check_time,check_type,method,is_auto_closed,
   estimation_source_id,estimation_niveau,estimation_confiance,estimation_detail,
   estimation_validee_le,estimation_validee_par,estimation_remplacee_le,anomalie)
 VALUES(s.employee_id,s.enterprise_id,target,'out','auto_close',true,p_source,2,NULL,
   r||jsonb_build_object('motif',p_motif,'ajustement_minutes',p_ajustement_minutes),
   CASE WHEN p_decision='valider' THEN now() END,
   CASE WHEN p_decision='valider' THEN public.encheck_auteur_actuel() END,
   CASE WHEN p_decision='rejeter' THEN now() END,
   CASE WHEN p_decision='rejeter' THEN 'sortie_presumee_rejetee' END) RETURNING id INTO row_id;
 INSERT INTO public.encheck_pointages_journal(enterprise_id,employee_id,attendance_id,action,motif,snapshot,pipeline,auteur)
 VALUES(s.enterprise_id,s.employee_id,row_id,
   CASE WHEN p_decision='valider' THEN 'estimation_validee' ELSE 'estimation_rejetee' END,
   coalesce(p_motif,p_decision),r||jsonb_build_object('heure_retenue',target),
   'encheck_proposition_decider',public.encheck_auteur_actuel());
 RETURN jsonb_build_object('ok',true,'ligne_id',row_id,'statut',p_decision);
END $fonction_decision_case$;
  $definition_case$;
  revoke all on function public.encheck_proposition_decider(uuid,text,timestamptz,integer,text,jsonb) from public,anon;
  grant execute on function public.encheck_proposition_decider(uuid,text,timestamptz,integer,text,jsonb) to authenticated;
 end if;
end $installation_decision$;

commit;
