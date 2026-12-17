-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Ne pas remplacer l'ancienne RPC ni
-- accorder de droits avant la revue et la migration des clients.
-- La réponse « ancien » est un aiguillage, pas une pause connue : l'appelant
-- doit utiliser le lecteur historique autorisé. Aucun repli n'est permis
-- lorsque le système est versionné, même si la donnée est inconnue.
begin;

create function public.encheck_semaine_transition_pause_depuis(p_periode jsonb)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_lecture jsonb; v_pause jsonb;
begin
  if p_periode->'ok' is distinct from 'true'::jsonb then
    return jsonb_build_object('ok',false);
  end if;
  if p_periode->>'etat'='desactive' then
    return jsonb_build_object('ok',true,'etat','desactive');
  end if;
  if p_periode->>'etat' is distinct from 'disponible'
     or jsonb_typeof(p_periode->'jours') is distinct from 'array'
     or jsonb_array_length(p_periode->'jours') <> 1 then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  v_lecture:=p_periode#>'{jours,0,lecture}';
  if v_lecture->>'systeme'='ancien' then
    return jsonb_build_object('ok',true,'systeme','ancien');
  elsif v_lecture->>'systeme' is distinct from 'versionne' then
    raise exception 'Planning indisponible' using errcode='22023';
  end if;
  v_pause:=public.encheck_semaine_prototype_pause_depuis(v_lecture->'horaire');
  return jsonb_build_object('ok',true,'systeme','versionne','trouvee',v_pause->>'etat'='prevue',
    'revision_horaire',v_lecture#>'{horaire,revision}',
    'revision_parametres',v_lecture#>'{parametres,revision}') || v_pause;
end $$;
revoke all on function public.encheck_semaine_transition_pause_depuis(jsonb) from public, anon, authenticated;

create function public.encheck_semaine_transition_pause_salarie(p_jeton text,p_jour date)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  select public.encheck_semaine_transition_pause_depuis(
    public.encheck_semaine_transition_periode_salarie(p_jeton,p_jour,p_jour));
$$;
create function public.encheck_semaine_transition_pause_borne(p_jeton text,p_employee uuid,p_jour date)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  select public.encheck_semaine_transition_pause_depuis(
    public.encheck_semaine_transition_periode_borne(p_jeton,p_employee,p_jour,p_jour));
$$;
revoke all on function public.encheck_semaine_transition_pause_salarie(text,date),
  public.encheck_semaine_transition_pause_borne(text,uuid,date) from public, anon, authenticated;
commit;
