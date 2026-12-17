-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Observation atomique de la pause ancienne.
-- Les deux lectures historiques et la session utilisent le même snapshot de
-- l'instruction PostgreSQL (fonctions STABLE). Cette photographie n'empêche
-- pas une écriture après la réponse et ne rend pas le passé immuable.
-- L'ancienne fonction intercepte certaines erreurs et peut choisir un défaut :
-- même deux réponses concordantes ne sont donc PAS une pause vérifiée.
begin;

create function public.encheck_semaine_pause_session_observation_ancienne(
  p_enterprise uuid, p_employee uuid, p_maintenant timestamptz
) returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare
  v_session jsonb; v_tz text; v_civil date; v_veille jsonb; v_jour jsonb;
begin
  v_session:=public.encheck_semaine_pause_session_identifiee(p_enterprise,p_employee,p_maintenant);
  if v_session->>'systeme' is distinct from 'ancien' then return v_session; end if;
  select timezone into v_tz from public.enterprises where id=p_enterprise;
  v_civil:=((v_session->>'entree')::timestamptz at time zone v_tz)::date;
  begin
    v_veille:=public.encheck_pause_prevue(p_employee,p_enterprise,v_civil-1);
    v_jour:=public.encheck_pause_prevue(p_employee,p_enterprise,v_civil);
  exception when others then
    return v_session || jsonb_build_object('etat','inconnu','raison','lecture_ancienne_erreur');
  end;
  -- Ne jamais traduire trouvee:false en « sans pause » : l'ancien lecteur
  -- emploie aussi cette réponse quand certaines lectures ont échoué.
  if jsonb_typeof(v_veille) is distinct from 'object'
     or jsonb_typeof(v_jour) is distinct from 'object'
     or v_veille->'trouvee' is distinct from 'true'::jsonb
     or v_veille is distinct from v_jour then
    return v_session || jsonb_build_object('etat','inconnu','raison','lecture_ancienne_ambigue');
  end if;
  -- L'observation est volontairement isolée : elle n'est ni un champ pause
  -- utilisable, ni une autorisation de verser, déclencher ou afficher un rappel.
  return v_session || jsonb_build_object('etat','inconnu','raison','lecture_ancienne_non_verifiee',
    'observation_ancienne',v_veille);
end $$;
revoke all on function public.encheck_semaine_pause_session_observation_ancienne(uuid,uuid,timestamptz)
  from public,anon,authenticated;
commit;
