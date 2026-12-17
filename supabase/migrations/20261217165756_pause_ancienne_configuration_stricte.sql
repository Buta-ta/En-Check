-- Fonction privée déployée pour contrôle. Lit la configuration historique ACTUELLE
-- sans masquer d'erreur. Les affectations ne sont pas historisées en production :
-- ce résultat ne prouve pas la configuration au moment d'un ancien badge.
begin;

create function public.encheck_pause_ancienne_configuration_stricte(
  p_enterprise uuid, p_employee uuid, p_jour date
) returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare
  v_es record; v_ws record; v_debut time; v_fin time; v_source text;
  v_minutes integer;
begin
  if p_enterprise is null or p_employee is null or p_jour is null or not exists (
    select 1 from public.employees e join public.enterprises ent on ent.id=e.enterprise_id
    where e.id=p_employee and e.enterprise_id=p_enterprise
      and coalesce(e.is_active,true) and coalesce(ent.is_active,true)
  ) then return jsonb_build_object('ok',false); end if;

  -- Production impose une affectation unique par salarié et ne possède pas
  -- valide_du/valide_au sur employee_schedules : ne pas inventer d'historique.
  select es.use_custom_hours, es.custom_has_break, es.custom_break_start,
         es.custom_break_end, es.schedule_id into v_es
    from public.employee_schedules es
    where es.employee_id=p_employee and coalesce(es.is_active,true);

  if found and coalesce(v_es.use_custom_hours,false) then
    if coalesce(v_es.custom_has_break,true) then
      if v_es.custom_break_start is null or v_es.custom_break_end is null then
        return jsonb_build_object('ok',true,'etat','inconnu','raison','pause_personnelle_incomplete');
      end if;
      v_debut:=v_es.custom_break_start; v_fin:=v_es.custom_break_end; v_source:='custom';
    end if;
  elsif found and v_es.schedule_id is not null then
    select ws.enterprise_id, ws.has_break, ws.break_start, ws.break_end into v_ws
      from public.work_schedules ws where ws.id=v_es.schedule_id;
    if not found or v_ws.enterprise_id is distinct from p_enterprise then
      return jsonb_build_object('ok',true,'etat','inconnu','raison','modele_lie_invalide');
    end if;
    if coalesce(v_ws.has_break,false) then
      if v_ws.break_start is null or v_ws.break_end is null then
        return jsonb_build_object('ok',true,'etat','inconnu','raison','pause_modele_incomplete');
      end if;
      v_debut:=v_ws.break_start; v_fin:=v_ws.break_end; v_source:='liee';
    end if;
  end if;

  -- Même priorité que le lecteur historique : en l'absence de créneau
  -- personnel, consulter la grille d'entreprise prioritaire et valide au jour.
  if v_source is null then
    select ws.has_break, ws.break_start, ws.break_end into v_ws
      from public.work_schedules ws
      where ws.enterprise_id=p_enterprise and ws.start_time is not null and ws.end_time is not null
        and coalesce(ws.is_active,true) and (ws.valide_du is null or ws.valide_du<=p_jour)
        and (ws.valide_au is null or ws.valide_au>=p_jour)
      order by coalesce(ws.is_default,false) desc,
        coalesce(ws.created_at,'infinity'::timestamptz) desc, ws.id desc limit 1;
    if not found then
      return jsonb_build_object('ok',true,'etat','inconnu','raison','modele_defaut_absent');
    end if;
    if not coalesce(v_ws.has_break,false) then
      return jsonb_build_object('ok',true,'etat','sans_pause','source','defaut',
        'portee','configuration_actuelle_non_historisee');
    end if;
    if v_ws.break_start is null or v_ws.break_end is null then
      return jsonb_build_object('ok',true,'etat','inconnu','raison','pause_defaut_incomplete');
    end if;
    v_debut:=v_ws.break_start; v_fin:=v_ws.break_end; v_source:='defaut';
  end if;

  -- L'ancien lecteur tronque les secondes ; ne pas annoncer une précision
  -- fausse ni considérer un créneau de durée nulle comme une pause connue.
  if v_debut=time '24:00' or v_fin=time '24:00'
     or extract(second from v_debut)<>0 or extract(second from v_fin)<>0 or v_debut=v_fin then
    return jsonb_build_object('ok',true,'etat','inconnu','raison','creneau_imprecis');
  end if;
  v_minutes:=((extract(hour from v_fin)::integer*60+extract(minute from v_fin)::integer)
    -(extract(hour from v_debut)::integer*60+extract(minute from v_debut)::integer)+1440)%1440;
  return jsonb_build_object('ok',true,'etat','prevue','source',v_source,
    'debut',to_char(v_debut,'HH24:MI'),'fin',to_char(v_fin,'HH24:MI'),
    'minutes',v_minutes,'portee','configuration_actuelle_non_historisee');
exception when others then
  -- Erreur explicite, jamais « sans pause ». Ne pas exposer de détails SQL.
  return jsonb_build_object('ok',true,'etat','inconnu','raison','lecture_ancienne_erreur');
end $$;
revoke all on function public.encheck_pause_ancienne_configuration_stricte(uuid,uuid,date)
  from public,anon,authenticated;
commit;
