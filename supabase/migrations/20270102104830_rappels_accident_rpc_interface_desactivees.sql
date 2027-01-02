-- RPC de l’interface ; canaux fermés.
begin;
-- Échouer sans modification si le stockage attendu manque ou n'est pas fermé.
DO $$
BEGIN
  IF to_regclass('public.prototype_rappel_accident') IS NULL
    OR to_regclass('public.prototype_rappel_livraison') IS NULL
    OR to_regclass('public.prototype_rappel_configuration') IS NULL THEN
    RAISE EXCEPTION 'Stockage des rappels absent';
  END IF;
  IF (SELECT count(*) FROM public.prototype_rappel_configuration WHERE singleton IS TRUE AND email_actif IS FALSE AND push_actif IS FALSE) <> 1
    OR (SELECT count(*) FROM public.prototype_rappel_configuration) <> 1 THEN
    RAISE EXCEPTION 'Configuration des rappels non fermée';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN ('prototype_rappel_accident','prototype_rappel_livraison','prototype_rappel_configuration')
    AND (c.relkind <> 'r' OR c.relrowsecurity IS NOT TRUE
      OR has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))) THEN
    RAISE EXCEPTION 'Protection du stockage insuffisante';
  END IF;
END $$;

-- Les drapeaux de configuration ne prouvent pas une future livraison. Ils ne
-- peuvent être ouverts qu'après contrôle externe (ordonnanceur, secrets, test).
create function public.prototype_rappel_capacites(p_entreprise uuid)
returns table(email boolean,push boolean) language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_admin uuid := public.current_admin_id();
begin
  if v_admin is null or public.encheck_admin_channel_allowed() is not true or public.encheck_mfa_access_allowed() is not true
    or public.encheck_custom_role_id() is not null or public.admin_has_access_to_enterprise(p_entreprise) is not true
    or not exists(select 1 from public.admins a join public.admin_entreprises ae on ae.admin_id=a.id and ae.enterprise_id=p_entreprise and ae.is_active is true
      where a.id=v_admin and a.is_active is true and a.role in ('admin','manager','super_admin'))
    or not exists(select 1 from public.enterprises e where e.id=p_entreprise and e.is_active is true and e.country_code='BJ') then
    raise exception 'accès refusé' using errcode='42501';
  end if;
  return query select
    coalesce(c.email_actif and a.alertes_email is not false and u.email_confirmed_at is not null and length(u.email)<=200 and u.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]{2,}$',false),
    coalesce(c.push_actif and exists(select 1 from public.push_subscriptions ps where ps.user_id=a.user_id and ps.user_type='admin' and ps.is_active is true),false)
    from public.prototype_rappel_configuration c join public.admins a on a.id=v_admin
    join auth.users u on u.id=a.user_id
    where c.singleton=true;
end $$;
revoke all on function public.prototype_rappel_capacites(uuid) from public,anon,authenticated;
grant execute on function public.prototype_rappel_capacites(uuid) to authenticated;

-- Comme les RPC Radar existantes, exclure les rôles personnalisés tant que leur
-- contrat n'a pas été étudié. Aucun identifiant de créateur fourni par le client.
create function public.prototype_rappel_creer(p_entreprise uuid,p_accident uuid,p_demarche text,p_echeance timestamptz,p_email boolean,p_push boolean)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_admin uuid := public.current_admin_id(); v_id uuid; v_accident public.work_accidents%rowtype;
begin
  if v_admin is null or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true or public.encheck_custom_role_id() is not null
    or public.admin_has_access_to_enterprise(p_entreprise) is not true
    or not exists(select 1 from public.admins where id=v_admin and is_active is true and role in ('admin','manager','super_admin'))
    or not exists(select 1 from public.enterprises where id=p_entreprise and is_active is true and country_code='BJ') then
    raise exception 'accès refusé' using errcode='42501';
  end if;
  select * into v_accident from public.work_accidents where id=p_accident and enterprise_id=p_entreprise;
  if not found or public.encheck_custom_row_allowed('work_accidents','read',to_jsonb(v_accident)) is not true
    or exists(select 1 from public.encheck_accidents_retires where accident_id=p_accident) then
    raise exception 'accident indisponible' using errcode='42501';
  end if;
  if p_demarche is null or p_demarche not in ('cnss','inspection','les_deux') or p_echeance is null
    or not isfinite(p_echeance) or p_echeance <= now() or p_email is null or p_push is null or not (p_email or p_push) then
    raise exception 'rappel invalide' using errcode='22023';
  end if;
  if not exists(select 1 from public.prototype_rappel_capacites(p_entreprise) cap
    where (not p_email or cap.email) and (not p_push or cap.push)) then
    raise exception 'canal indisponible' using errcode='42501';
  end if;
  insert into public.prototype_rappel_accident(entreprise_id,accident_id,createur_id,createur_auth_id,auth_modifie_le,dernier_evenement_id,demarche,echeance,email,push)
    select p_entreprise,p_accident,v_admin,u.id,u.updated_at,
      coalesce((select max(ev.id) from public.admin_account_events ev where ev.target_id=v_admin),0),
      p_demarche,p_echeance,p_email,p_push
    from public.admins a join auth.users u on u.id=a.user_id
    where a.id=v_admin and u.updated_at is not null
    returning id into v_id;
  if v_id is null then raise exception 'identité indisponible' using errcode='42501'; end if;
  if p_email then insert into public.prototype_rappel_livraison(rappel_id,canal) values(v_id,'email'); end if;
  if p_push then insert into public.prototype_rappel_livraison(rappel_id,canal) values(v_id,'push'); end if;
  return v_id;
end $$;

-- Seul le créateur encore autorisé voit ses propres rappels, sans nom ni faits.
create function public.prototype_rappel_lister(p_entreprise uuid)
returns table(id uuid,accident_id uuid,demarche text,echeance timestamptz,email boolean,push boolean,etat text,email_etat text,push_etat text)
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_admin uuid := public.current_admin_id();
begin
  if v_admin is null or public.encheck_admin_channel_allowed() is not true or public.encheck_mfa_access_allowed() is not true
    or public.encheck_custom_role_id() is not null or public.admin_has_access_to_enterprise(p_entreprise) is not true
    or not exists(select 1 from public.admins a where a.id=v_admin and a.is_active is true and a.role in ('admin','manager','super_admin')) then
    raise exception 'accès refusé' using errcode='42501';
  end if;
  return query select r.id,r.accident_id,r.demarche,r.echeance,r.email,r.push,r.etat,le.etat,lp.etat from public.prototype_rappel_accident r
    join public.work_accidents a on a.id=r.accident_id and a.enterprise_id=r.entreprise_id
    left join public.prototype_rappel_livraison le on le.rappel_id=r.id and le.canal='email'
    left join public.prototype_rappel_livraison lp on lp.rappel_id=r.id and lp.canal='push'
    where r.entreprise_id=p_entreprise and r.createur_id=v_admin and public.encheck_custom_row_allowed('work_accidents','read',to_jsonb(a)) is true
    order by r.echeance;
end $$;

create function public.prototype_rappel_annuler(p_entreprise uuid,p_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_admin uuid := public.current_admin_id(); v_count int;
begin
  if v_admin is null or public.encheck_admin_channel_allowed() is not true or public.encheck_mfa_access_allowed() is not true
    or public.encheck_custom_role_id() is not null or public.admin_has_access_to_enterprise(p_entreprise) is not true
    or not exists(select 1 from public.admins a where a.id=v_admin and a.is_active is true and a.role in ('admin','manager','super_admin')) then
    raise exception 'accès refusé' using errcode='42501';
  end if;
  update public.prototype_rappel_accident r set etat='annule' where r.id=p_id and r.entreprise_id=p_entreprise and r.createur_id=v_admin and r.etat='programme'
    and exists(select 1 from public.work_accidents a where a.id=r.accident_id and a.enterprise_id=r.entreprise_id and public.encheck_custom_row_allowed('work_accidents','read',to_jsonb(a)) is true);
  get diagnostics v_count = row_count;
  if v_count=1 then update public.prototype_rappel_livraison set etat='annule',modifie_le=now() where rappel_id=p_id and etat='attente'; end if;
  return v_count=1;
end $$;

revoke all on function public.prototype_rappel_creer(uuid,uuid,text,timestamptz,boolean,boolean), public.prototype_rappel_lister(uuid), public.prototype_rappel_annuler(uuid,uuid) from public,anon,authenticated;
grant execute on function public.prototype_rappel_creer(uuid,uuid,text,timestamptz,boolean,boolean), public.prototype_rappel_lister(uuid), public.prototype_rappel_annuler(uuid,uuid) to authenticated;
commit;
