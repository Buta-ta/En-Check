-- Protection déployée : une fois la bascule effectuée, une révocation ne doit
-- jamais faire croire au client que le lecteur historique est sûr. La reprise
-- d'un ancien parcours exige une procédure explicite, pas un booléen supprimé.
begin;
alter table public.encheck_mode_pause_entreprise
  add column bascule_effectuee boolean not null default false;

create function public.encheck_mode_pause_garde_bascule()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if tg_op='UPDATE' and old.bascule_effectuee and
     (not new.bascule_effectuee or old.enterprise_id is distinct from new.enterprise_id) then
    raise exception 'Bascule déjà effectuée : retour historique non automatique' using errcode='55000';
  end if;
  if tg_op='DELETE' and old.bascule_effectuee
     and exists(select 1 from public.enterprises where id=old.enterprise_id) then
    raise exception 'Bascule déjà effectuée : suppression interdite' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.encheck_mode_pause_garde_bascule() from public,anon,authenticated;
create trigger encheck_mode_pause_bascule_immutable before update or delete
  on public.encheck_mode_pause_entreprise for each row execute function public.encheck_mode_pause_garde_bascule();

create or replace function public.encheck_mode_pause_interne(p_enterprise uuid)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare v_planning boolean; v_autorisee boolean; v_bascule boolean; v_mode text;
begin
  select coalesce(e.module_planning,false) into v_planning
    from public.enterprises e where e.id=p_enterprise and e.is_active is true;
  if not found then return jsonb_build_object('ok',false); end if;
  select m.session_autorisee,m.bascule_effectuee into v_autorisee,v_bascule
    from public.encheck_mode_pause_entreprise m where m.enterprise_id=p_enterprise;
  if coalesce(v_autorisee,false) and coalesce(v_bascule,false)
     and v_planning and public.encheck_mode_pause_session_prete() then
    v_mode:='session';
  elsif coalesce(v_autorisee,false) or coalesce(v_bascule,false) then
    v_mode:='indisponible';
  else
    v_mode:='historique';
  end if;
  return jsonb_build_object('ok',true,'enterprise_id',p_enterprise,
    'planning_actif',v_planning,'mode',v_mode);
end $$;
revoke all on function public.encheck_mode_pause_interne(uuid) from public,anon,authenticated;
commit;
