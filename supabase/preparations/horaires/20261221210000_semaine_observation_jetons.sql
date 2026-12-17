-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Enveloppes d'observation de pause :
-- l'identité ne vient jamais de l'appelant pour le canal salarié ; la borne
-- ne peut demander qu'un salarié actif de son entreprise. Aucun GRANT client.
-- L'observation ancienne demeure INCONNUE même quand les lectures concordent.
begin;

create function public.encheck_semaine_observation_salarie(p_jeton text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope:=public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_employee:=nullif(v_scope#>>'{employee,id}','')::uuid;
  v_enterprise:=nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  if v_employee is null or v_enterprise is null then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_pause_session_observation_ancienne(v_enterprise,v_employee,statement_timestamp());
end $$;

create function public.encheck_semaine_observation_borne(p_jeton text,p_employee uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_enterprise uuid;
begin
  v_scope:=public.encheck_borne_scope(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_enterprise:=nullif(v_scope->>'enterprise_id','')::uuid;
  if v_enterprise is null or p_employee is null then return jsonb_build_object('ok',false); end if;
  return public.encheck_semaine_pause_session_observation_ancienne(v_enterprise,p_employee,statement_timestamp());
end $$;
revoke all on function public.encheck_semaine_observation_salarie(text),
  public.encheck_semaine_observation_borne(text,uuid) from public,anon,authenticated;
commit;
