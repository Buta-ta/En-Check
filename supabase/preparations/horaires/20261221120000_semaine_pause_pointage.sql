-- PROTOTYPE PRIVÉ, NON DÉPLOYÉ. Prépare la pause du jour pour Pointage.
-- L'appelant devra avoir validé le salarié, l'entreprise, le jeton et la date
-- de travail. Il ne faut pas encore remplacer l'ancienne RPC : les anciens
-- clients et les fonctions SQL de pointage l'utilisent encore.
begin;
create function public.encheck_semaine_prototype_pause_depuis(p_horaire jsonb)
returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare v_horaire jsonb:=p_horaire; v_ligne jsonb; v_debut time; v_fin time; v_minutes integer;
begin
  if v_horaire->>'etat' = 'inconnu' then return jsonb_build_object('etat','inconnu'); end if;
  if v_horaire->>'etat' = 'repos' then return jsonb_build_object('etat','repos','source',v_horaire->>'source'); end if;
  if v_horaire->>'etat' is distinct from 'connu' then raise exception 'Planning indisponible' using errcode='22023'; end if;
  v_ligne:=v_horaire->'horaire';
  if v_ligne->'pause' = 'false'::jsonb then return jsonb_build_object('etat','sans_pause','source',v_horaire->>'source'); end if;
  if v_ligne->'pause' is distinct from 'true'::jsonb then raise exception 'Planning indisponible' using errcode='22023'; end if;
  v_debut:=(v_ligne->>'pauseDebut')::time; v_fin:=(v_ligne->>'pauseFin')::time;
  if v_debut is null or v_fin is null or v_debut=v_fin then raise exception 'Planning indisponible' using errcode='22023'; end if;
  v_minutes:=mod(extract(epoch from v_fin-v_debut)::integer+86400,86400)/60;
  return jsonb_build_object('etat','prevue','source',v_horaire->>'source',
    'minutes',v_minutes,'debut',v_ligne->>'pauseDebut','fin',v_ligne->>'pauseFin');
end $$;
revoke all on function public.encheck_semaine_prototype_pause_depuis(jsonb) from public, anon, authenticated;

create function public.encheck_semaine_prototype_pause(p_enterprise uuid,p_employee uuid,p_jour date)
returns jsonb language sql stable set search_path=pg_catalog,public as $$
  select public.encheck_semaine_prototype_pause_depuis(public.encheck_semaine_prototype_resoudre(p_enterprise,p_employee,p_jour));
$$;
revoke all on function public.encheck_semaine_prototype_pause(uuid,uuid,date) from public, anon, authenticated;

-- Les deux nouvelles signatures exigent un jeton : l'identité et le périmètre
-- sont validés par les mêmes gardes que la lecture de période. AUCUN droit
-- client ne leur est attribué avant la migration effective de Pointage.
-- `etat` permet au nouveau client de distinguer inconnu, repos et sans pause.
create function public.encheck_semaine_pause_salarie(p_jeton text,p_jour date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_periode jsonb; v_pause jsonb;
begin
  v_periode:=public.encheck_semaine_prototype_periode_salarie(p_jeton,p_jour,p_jour);
  if v_periode->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  if v_periode->>'etat'='desactive' then return jsonb_build_object('ok',true,'etat','desactive','trouvee',false); end if;
  v_pause:=public.encheck_semaine_prototype_pause_depuis(v_periode#>'{jours,0,horaire}');
  return jsonb_build_object('ok',true,'trouvee',v_pause->>'etat'='prevue') || v_pause;
end $$;

create function public.encheck_semaine_pause_borne(p_jeton text,p_employee uuid,p_jour date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_periode jsonb; v_pause jsonb;
begin
  v_periode:=public.encheck_semaine_prototype_periode_borne(p_jeton,p_employee,p_jour,p_jour);
  if v_periode->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  if v_periode->>'etat'='desactive' then return jsonb_build_object('ok',true,'etat','desactive','trouvee',false); end if;
  v_pause:=public.encheck_semaine_prototype_pause_depuis(v_periode#>'{jours,0,horaire}');
  return jsonb_build_object('ok',true,'trouvee',v_pause->>'etat'='prevue') || v_pause;
end $$;
revoke all on function public.encheck_semaine_pause_salarie(text,date), public.encheck_semaine_pause_borne(text,uuid,date) from public, anon, authenticated;
commit;
