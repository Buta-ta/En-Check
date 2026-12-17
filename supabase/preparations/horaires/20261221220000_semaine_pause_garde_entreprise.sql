-- PRÉPARATION PRIVÉE, NON DÉPLOYÉE. À appliquer après les prototypes de
-- session et le contrat de sélection d'entreprise. Vérifie le mode dans le
-- même appel que la lecture : un sélecteur client n'est pas une autorisation.
-- Aucun droit client n'est accordé par ce fichier.
begin;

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
commit;
