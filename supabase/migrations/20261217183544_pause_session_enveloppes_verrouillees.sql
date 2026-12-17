-- Enveloppes d'appel de session. L'activation reste verrouillée tant que le
-- moteur de session n'est pas installé et autorisé par une migration séparée.
-- Tant que le moteur manque, toute demande renvoie {ok:false}, même si une
-- autorisation est attribuée par erreur. Aucun repli historique implicite.
begin;
create function public.encheck_semaine_pause_session_salarie(p_jeton text)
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
  if v_mode->>'ok' is distinct from 'true' or v_mode->>'mode' is distinct from 'session'
     or to_regprocedure('public.encheck_semaine_pause_session_identifiee(uuid,uuid,timestamp with time zone)') is null then
    return jsonb_build_object('ok',false);
  end if;
  return public.encheck_semaine_pause_session_identifiee(v_enterprise,v_employee,statement_timestamp());
end $$;

create function public.encheck_semaine_pause_session_borne(p_jeton text,p_employee uuid)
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
  if v_mode->>'ok' is distinct from 'true' or v_mode->>'mode' is distinct from 'session'
     or to_regprocedure('public.encheck_semaine_pause_session_identifiee(uuid,uuid,timestamp with time zone)') is null then
    return jsonb_build_object('ok',false);
  end if;
  return public.encheck_semaine_pause_session_identifiee(v_enterprise,p_employee,statement_timestamp());
end $$;
revoke all on function public.encheck_semaine_pause_session_salarie(text),
  public.encheck_semaine_pause_session_borne(text,uuid) from public,anon,authenticated;
grant execute on function public.encheck_semaine_pause_session_salarie(text),
  public.encheck_semaine_pause_session_borne(text,uuid) to anon,authenticated;
commit;
