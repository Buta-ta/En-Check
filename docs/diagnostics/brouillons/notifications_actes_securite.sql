-- BROUILLON NON DÉPLOYÉ. À appliquer APRÈS les migrations de taux/actes et
-- AVANT leur exposition : les RPC historiques SECURITY DEFINER ne contrôlent
-- ni le MFA requis ni les rôles personnalisés. Les implémentations renommées
-- ne sont appelables que par leur propriétaire via les gardes ci-dessous.
begin;
create function public.encheck_heures_verifier_admin()
returns void language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if public.current_admin_id() is null
     or not coalesce(public.encheck_admin_channel_allowed(), false)
     or not coalesce(public.encheck_mfa_access_allowed(), false)
     or public.encheck_custom_role_id() is not null then
    raise exception 'Accès administrateur refusé' using errcode='42501';
  end if;
end;
$$;
revoke all on function public.encheck_heures_verifier_admin() from public, anon, authenticated;

-- Aucune mutation directe ni lecture sans MFA à travers la RLS historique.
revoke insert,update,delete,truncate,references,trigger on public.encheck_taux_heures_complementaires, public.encheck_changements_fondement from public, anon, authenticated;
create policy encheck_taux_hc_restriction_admin on public.encheck_taux_heures_complementaires as restrictive for select to authenticated
  using (public.current_admin_id() is not null and coalesce(public.encheck_admin_channel_allowed(),false)
    and coalesce(public.encheck_mfa_access_allowed(),false) and public.encheck_custom_role_id() is null);
create policy encheck_cf_restriction_admin on public.encheck_changements_fondement as restrictive for select to authenticated
  using (public.current_admin_id() is not null and coalesce(public.encheck_admin_channel_allowed(),false)
    and coalesce(public.encheck_mfa_access_allowed(),false) and public.encheck_custom_role_id() is null);

alter function public.encheck_taux_hc_ecrire(uuid,numeric,text,text,text,text,text,date,text,text,date,text) rename to encheck_taux_hc_ecrire_interne;
revoke all on function public.encheck_taux_hc_ecrire_interne(uuid,numeric,text,text,text,text,text,date,text,text,date,text) from public, anon, authenticated;
create function public.encheck_taux_hc_ecrire(p_enterprise uuid,p_taux numeric,p_nature text,p_source_reference text,p_source_nature text,p_source_preuve text,p_article_cite text,p_date_effet date,p_motif text default null,p_source_url text default null,p_source_lu_le date default null,p_origine text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform public.encheck_heures_verifier_admin();
  if not coalesce(public.encheck_est_super_admin(),false) and not coalesce(public.admin_has_access_to_enterprise(p_enterprise),false) then raise exception 'Accès refusé' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('encheck-taux:' || p_enterprise::text,0));
  return public.encheck_taux_hc_ecrire_interne(p_enterprise,p_taux,p_nature,p_source_reference,p_source_nature,p_source_preuve,p_article_cite,p_date_effet,p_motif,p_source_url,p_source_lu_le,p_origine);
end $$;
revoke all on function public.encheck_taux_hc_ecrire(uuid,numeric,text,text,text,text,text,date,text,text,date,text) from public,anon;
grant execute on function public.encheck_taux_hc_ecrire(uuid,numeric,text,text,text,text,text,date,text,text,date,text) to authenticated;

alter function public.encheck_taux_hc_a_la_date(uuid,date) rename to encheck_taux_hc_a_la_date_interne;
revoke all on function public.encheck_taux_hc_a_la_date_interne(uuid,date) from public,anon,authenticated;
create function public.encheck_taux_hc_a_la_date(p_enterprise uuid,p_date date default current_date)
returns table(taux numeric,nature text,source_reference text,source_preuve text,article_cite text,motif text,date_effet date,jours_depuis_lecture integer)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  perform public.encheck_heures_verifier_admin();
  if not coalesce(public.encheck_est_super_admin(),false) and not coalesce(public.admin_has_access_to_enterprise(p_enterprise),false) then raise exception 'Accès refusé' using errcode='42501'; end if;
  return query select * from public.encheck_taux_hc_a_la_date_interne(p_enterprise,p_date);
end $$;
revoke all on function public.encheck_taux_hc_a_la_date(uuid,date) from public,anon;
grant execute on function public.encheck_taux_hc_a_la_date(uuid,date) to authenticated;

alter function public.encheck_taux_hc_historique(uuid) rename to encheck_taux_hc_historique_interne;
revoke all on function public.encheck_taux_hc_historique_interne(uuid) from public,anon,authenticated;
create function public.encheck_taux_hc_historique(p_enterprise uuid)
returns table(id uuid,taux numeric,nature text,source_reference text,source_preuve text,article_cite text,motif text,date_effet date,source_lu_le date,jours_depuis_lecture integer)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  perform public.encheck_heures_verifier_admin();
  if not coalesce(public.encheck_est_super_admin(),false) and not coalesce(public.admin_has_access_to_enterprise(p_enterprise),false) then raise exception 'Accès refusé' using errcode='42501'; end if;
  return query select * from public.encheck_taux_hc_historique_interne(p_enterprise);
end $$;
revoke all on function public.encheck_taux_hc_historique(uuid) from public,anon;
grant execute on function public.encheck_taux_hc_historique(uuid) to authenticated;

alter function public.encheck_cf_demander(uuid,uuid,text,text,text,numeric,date,text,date) rename to encheck_cf_demander_interne;
revoke all on function public.encheck_cf_demander_interne(uuid,uuid,text,text,text,numeric,date,text,date) from public,anon,authenticated;
create function public.encheck_cf_demander(p_enterprise uuid,p_regle uuid,p_fondement_reference text,p_fondement_article text,p_fondement_preuve text,p_nouveau_taux numeric,p_date_effet date,p_fondement_url text default null,p_fondement_lu_le date default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform public.encheck_heures_verifier_admin();
  if not coalesce(public.encheck_est_super_admin(),false) and not coalesce(public.admin_has_access_to_enterprise(p_enterprise),false) then raise exception 'Accès refusé' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('encheck-taux:' || p_enterprise::text,0));
  return public.encheck_cf_demander_interne(p_enterprise,p_regle,p_fondement_reference,p_fondement_article,p_fondement_preuve,p_nouveau_taux,p_date_effet,p_fondement_url,p_fondement_lu_le);
end $$;
revoke all on function public.encheck_cf_demander(uuid,uuid,text,text,text,numeric,date,text,date) from public,anon;
grant execute on function public.encheck_cf_demander(uuid,uuid,text,text,text,numeric,date,text,date) to authenticated;

alter function public.encheck_cf_confirmer(uuid,boolean,text) rename to encheck_cf_confirmer_interne;
revoke all on function public.encheck_cf_confirmer_interne(uuid,boolean,text) from public,anon,authenticated;
create function public.encheck_cf_confirmer(p_acte uuid,p_accepter boolean,p_motif text default null)
returns text language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform public.encheck_heures_verifier_admin();
  -- L'accès est vérifié AVANT le verrou pour ne pas permettre de bloquer un acte étranger.
  if not exists(select 1 from public.encheck_changements_fondement a where a.id=p_acte and (coalesce(public.encheck_est_super_admin(),false) or coalesce(public.admin_has_access_to_enterprise(a.enterprise_id),false))) then raise exception 'Accès refusé' using errcode='42501'; end if;
  perform 1 from public.encheck_changements_fondement where id=p_acte for update;
  return public.encheck_cf_confirmer_interne(p_acte,p_accepter,p_motif);
end $$;
revoke all on function public.encheck_cf_confirmer(uuid,boolean,text) from public,anon;
grant execute on function public.encheck_cf_confirmer(uuid,boolean,text) to authenticated;

alter function public.encheck_cf_appliquer(uuid,boolean,text) rename to encheck_cf_appliquer_interne;
revoke all on function public.encheck_cf_appliquer_interne(uuid,boolean,text) from public,anon,authenticated;
create function public.encheck_cf_appliquer(p_acte uuid,p_sans_confirmation boolean default false,p_motif text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ent uuid;
begin
  perform public.encheck_heures_verifier_admin();
  if not coalesce(public.encheck_est_super_admin(),false) then raise exception 'Accès refusé' using errcode='42501'; end if;
  select enterprise_id into v_ent from public.encheck_changements_fondement where id=p_acte for update;
  if v_ent is null then raise exception 'Acte introuvable' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('encheck-taux:' || v_ent::text,0));
  return public.encheck_cf_appliquer_interne(p_acte,p_sans_confirmation,p_motif);
end $$;
revoke all on function public.encheck_cf_appliquer(uuid,boolean,text) from public,anon;
grant execute on function public.encheck_cf_appliquer(uuid,boolean,text) to authenticated;
commit;
