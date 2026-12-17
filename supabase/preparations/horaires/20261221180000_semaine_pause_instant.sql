-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Résolution conservatrice d'une pause à un
-- instant fourni par le client, pour deux jours versionnés dont les bascules
-- sont connues et identiques. L'instant n'est pas authentifié par cette RPC.
-- En cas d'ambiguïté : inconnu, jamais d'ancien repli.
-- Ne traite pas l'appartenance d'une pause à un pointage ouvert, ni l'ancien
-- système, ni une frontière de coupure. Voir COORDINATION_PRODUCTION.md.
begin;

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
commit;
