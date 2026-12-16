-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Reprise conservatrice d'UNE entreprise.
-- Cette fonction ne constitue PAS une bascule : elle exige que les gardes
-- des anciens clients soient déjà actives dans la transaction et que
-- les lecteurs et écrivains aient tous été migrés au préalable. Les données
-- antérieures à p_effet restent inconnues. Une erreur annule toute la reprise.
begin;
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
commit;
