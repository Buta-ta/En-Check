-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Pause d'une session de pointage enregistrée.
-- La date d'horaire est celle de l'ENTRÉE de la session, y compris après
-- minuit ou la bascule, comme l'appariement du calcul web. La session est
-- déduite du serveur, jamais d'un identifiant ou d'un instant client.
-- Refus conservateur des sessions ambiguës et anomalies. Une entrée en
-- attente hors ligne est invisible au serveur : le client doit interdire cet
-- appel tant que sa file n'est pas synchronisée.
begin;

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
commit;
