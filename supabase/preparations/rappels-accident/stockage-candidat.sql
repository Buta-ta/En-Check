-- RPC WORKER CANDIDATES NON DÉPLOYÉES. Le stockage et les RPC interface existent en production.
-- DEBUT_GARDE_PROTOTYPE
DO $$ BEGIN RAISE EXCEPTION 'Prototype rappel accident interdit : chaîne de livraison non validée'; END $$;
-- FIN_GARDE_PROTOTYPE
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

-- Autorisation différée : l'expiration normale d'une session n'annule pas le
-- rappel. Toute modification Auth ou tout événement de compte ultérieur est
-- traité prudemment comme une révocation ; aucun jeton n'est conservé.
-- Service seulement : ne renvoie ni identité, ni données de dossier.
create function public.prototype_rappel_autorisation_valide(p_rappel uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public,auth as $$
  select exists(
    select 1 from public.prototype_rappel_accident r
    join public.admins a on a.id=r.createur_id and a.user_id=r.createur_auth_id
    join auth.users u on u.id=r.createur_auth_id and u.updated_at=r.auth_modifie_le
    join public.enterprises e on e.id=r.entreprise_id
    join public.work_accidents w on w.id=r.accident_id and w.enterprise_id=r.entreprise_id
    where r.id=p_rappel and r.etat='en_traitement'
      and a.is_active is true and a.role in ('admin','manager','super_admin')
      and (select count(*) from public.admins x where x.user_id=a.user_id)=1
      and e.is_active is true and e.country_code='BJ'
      and (u.banned_until is null or u.banned_until <= now())
      and exists(select 1 from public.admin_entreprises ae where ae.admin_id=a.id and ae.enterprise_id=e.id and ae.is_active is true)
      and not exists(select 1 from public.admin_permission_bindings b where b.admin_id=a.id)
      and not exists(select 1 from public.encheck_accidents_retires t where t.accident_id=w.id)
      and not exists(select 1 from public.admin_password_requirements p where p.admin_id=a.id)
      and not exists(select 1 from public.admin_account_events ev where ev.target_id=a.id and ev.id>r.dernier_evenement_id)
      and not exists(select 1 from public.admin_session_revocations rev where rev.user_id=a.user_id and rev.created_at>=r.cree_le)
      and not exists(select 1 from public.admin_mfa_recoveries_v2 m where m.user_id=a.user_id and (m.created_at>=r.cree_le or m.state<>'completed'))
  );
$$;
revoke all on function public.prototype_rappel_autorisation_valide(uuid) from public,anon,authenticated;
grant execute on function public.prototype_rappel_autorisation_valide(uuid) to service_role;

-- Réclamation atomique. Aucun cron ni envoi n'est créé ici ; l'état bloqué
-- en_traitement nécessite une reprise manuelle et ne prouve aucune réception.
create function public.prototype_rappel_reclamer(p_limite int default 20)
returns setof public.prototype_rappel_accident language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if p_limite is null or p_limite < 1 or p_limite > 50 then raise exception 'limite invalide' using errcode='22023'; end if;
  return query with selection as (
    select r.id from public.prototype_rappel_accident r where r.etat='programme' and r.echeance <= now()
    order by r.echeance,r.id for update skip locked limit p_limite
  ) update public.prototype_rappel_accident r set etat='en_traitement',reclame_le=now() from selection s where r.id=s.id returning r.*;
end $$;
-- Après une interruption prolongée, ne jamais réexpédier un appel dont le
-- résultat est inconnu. Les canaux non commencés sont explicitement en échec.
-- L'état final doit être examiné avant toute nouvelle programmation manuelle.
create function public.prototype_rappel_reconcilier()
returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_count integer;
begin
  with modifie as (
    update public.prototype_rappel_livraison l
       set etat=case when l.etat='envoi' then 'incertain' else 'echec' end,
           code=case when l.etat='envoi' then 'traitement_interrompu' else 'canal_non_traite' end,
           modifie_le=now()
      from public.prototype_rappel_accident r
     where r.id=l.rappel_id and r.etat='en_traitement' and r.reclame_le < now()-interval '10 minutes'
       and l.etat in ('attente','envoi') and l.modifie_le < now()-interval '10 minutes'
     returning l.rappel_id
  ) select count(*)::integer into v_count from modifie;
  return v_count;
end $$;
revoke all on function public.prototype_rappel_reconcilier() from public,anon,authenticated;
grant execute on function public.prototype_rappel_reconcilier() to service_role;

-- Passage atomique avant appel réseau. Aucune seconde tentative automatique.
create function public.prototype_rappel_envoi_commencer(p_rappel uuid,p_canal text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_count int;
begin
  update public.prototype_rappel_livraison l set etat='envoi',modifie_le=now()
    from public.prototype_rappel_accident r where l.rappel_id=p_rappel and l.canal=p_canal and l.etat='attente'
    and r.id=l.rappel_id and r.etat='en_traitement';
  get diagnostics v_count = row_count;
  return v_count=1;
end $$;
create function public.prototype_rappel_envoi_terminer(p_rappel uuid,p_canal text,p_etat text,p_code text default null)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_count int;
begin
  if p_etat not in ('accepte','echec','incertain','annule') then raise exception 'état invalide' using errcode='22023'; end if;
  update public.prototype_rappel_livraison set etat=p_etat,code=left(p_code,120),modifie_le=now()
    where rappel_id=p_rappel and canal=p_canal and etat='envoi';
  get diagnostics v_count = row_count;
  return v_count=1;
end $$;
revoke all on function public.prototype_rappel_envoi_commencer(uuid,text),public.prototype_rappel_envoi_terminer(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.prototype_rappel_envoi_commencer(uuid,text),public.prototype_rappel_envoi_terminer(uuid,text,text,text) to service_role;

revoke all on function public.prototype_rappel_reclamer(int) from public,anon,authenticated;
grant execute on function public.prototype_rappel_reclamer(int) to service_role;
commit;
