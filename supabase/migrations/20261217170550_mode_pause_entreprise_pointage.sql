-- Contrat d'aiguillage Pointage déployé. Déploiement initial :
-- mode historique pour tous ; le verrou technique impose readiness=false.
-- Aucun appel client ne peut changer l'autorisation de son entreprise.
begin;

create table public.encheck_mode_pause_entreprise (
  enterprise_id uuid primary key references public.enterprises(id) on delete cascade,
  session_autorisee boolean not null default false
);
alter table public.encheck_mode_pause_entreprise enable row level security;
revoke all on public.encheck_mode_pause_entreprise from public,anon,authenticated;

-- À remplacer uniquement par une migration coordonnée après installation et
-- validation des RPC de session et de leurs gardes serveur. Une simple ligne
-- activée ne peut pas débloquer la fonctionnalité dans cette version.
create function public.encheck_mode_pause_session_prete()
returns boolean language sql immutable set search_path=pg_catalog as $$ select false $$;
revoke all on function public.encheck_mode_pause_session_prete() from public,anon,authenticated;

create function public.encheck_mode_pause_interne(p_enterprise uuid)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_planning boolean; v_autorisee boolean;
begin
  select coalesce(e.module_planning,false) into v_planning
    from public.enterprises e where e.id=p_enterprise and e.is_active is true;
  if not found then return jsonb_build_object('ok',false); end if;
  select coalesce(m.session_autorisee,false) into v_autorisee
    from public.encheck_mode_pause_entreprise m where m.enterprise_id=p_enterprise;
  return jsonb_build_object('ok',true,'enterprise_id',p_enterprise,
    'planning_actif',v_planning,
    'mode',case when v_planning and coalesce(v_autorisee,false)
      and public.encheck_mode_pause_session_prete() then 'session' else 'historique' end);
end $$;
revoke all on function public.encheck_mode_pause_interne(uuid) from public,anon,authenticated;

create function public.encheck_mode_pause_salarie(p_jeton text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_employee uuid; v_enterprise uuid;
begin
  v_scope:=public.encheck_employe_profil(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_employee:=nullif(v_scope#>>'{employee,id}','')::uuid;
  v_enterprise:=nullif(v_scope#>>'{employee,enterprise_id}','')::uuid;
  if not exists(select 1 from public.employees e where e.id=v_employee
      and e.enterprise_id=v_enterprise and e.is_active is true) then
    return jsonb_build_object('ok',false);
  end if;
  return public.encheck_mode_pause_interne(v_enterprise);
end $$;

create function public.encheck_mode_pause_borne(p_jeton text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_scope jsonb; v_enterprise uuid;
begin
  v_scope:=public.encheck_borne_scope(p_jeton);
  if v_scope->>'ok' is distinct from 'true' then return jsonb_build_object('ok',false); end if;
  v_enterprise:=nullif(v_scope->>'enterprise_id','')::uuid;
  if v_enterprise is null then return jsonb_build_object('ok',false); end if;
  return public.encheck_mode_pause_interne(v_enterprise);
end $$;

revoke all on function public.encheck_mode_pause_salarie(text),public.encheck_mode_pause_borne(text) from public,anon,authenticated;
grant execute on function public.encheck_mode_pause_salarie(text),public.encheck_mode_pause_borne(text) to anon,authenticated;
commit;
