-- Parcours privé candidat : le retrait et la compensation sont atomiques.
-- Il reprend la RPC de retrait existante ; pas encore raccordé ni déployé.
begin;
create function public.encheck_pret_annuler_bulletin_candidat(p_enterprise uuid,p_employee uuid,p_id uuid,p_original uuid,p_debut date,p_fin date)
returns void language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare v_source uuid; v_evenement record;
begin
  perform public.encheck_paie_elements_revision(p_enterprise,p_employee);
  p_original:=coalesce(p_original,p_id);
  select r.etablissement_id into v_source from public.encheck_paie_bulletins_remis r where r.payslip_id=p_original;
  v_source:=coalesce(v_source,p_original);
  for v_evenement in select e.id from public.encheck_pret_evenements_candidat e
    where e.enterprise_id=p_enterprise and e.employee_id=p_employee and e.source_type='etablissement'
      and e.source_id=v_source and e.period_start=p_debut and e.period_end=p_fin order by e.pret_id loop
    perform public.encheck_pret_ajuster_candidat(p_enterprise,p_employee,v_evenement.id,'annulation',p_id,0);
  end loop;
end $$;
revoke all on function public.encheck_pret_annuler_bulletin_candidat(uuid,uuid,uuid,uuid,date,date) from public,anon,authenticated;

create function public.encheck_paie_bulletin_retirer_pret_candidat_v1(
  p_enterprise uuid,p_employee uuid,p_debut date,p_fin date
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare v_admin uuid; v_id uuid; v_original uuid; v_supprime boolean; v_vivant boolean;
  v_count integer;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin then
    raise exception 'Fiche indisponible' using errcode='22023';
  end if;
  perform public.encheck_paie_verrou_historique_prive(p_enterprise);
  v_admin:=public.current_admin_id();
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select p.id,p.original_payslip_id,p.is_deleted,p.est_vivant into v_id,v_original,v_supprime,v_vivant
    from public.employee_payslips p where p.enterprise_id=p_enterprise and p.employee_id=p_employee
      and p.period_start=p_debut and p.period_end=p_fin
    order by p.est_vivant desc,p.sent_at desc nulls last,p.id desc limit 1 for update;
  if not found then raise exception 'Fiche indisponible' using errcode='42501'; end if;
  if v_supprime is true then return jsonb_build_object('retiree',true,'deja_retiree',true,'id',v_id); end if;
  if v_vivant is not true then
    raise exception 'Fiche remplacée : retirez le bulletin courant de la période.' using errcode='55000';
  end if;
  -- Une rectification pointe sur l'original ; un bulletin remis depuis un
  -- établissement durable pointe sur l'identifiant d'établissement associé.
  perform public.encheck_pret_annuler_bulletin_candidat(p_enterprise,p_employee,v_id,v_original,p_debut,p_fin);
  update public.employee_payslips set is_deleted=true,deleted_at=clock_timestamp(),deleted_by=v_admin
    where id=v_id and is_deleted is distinct from true;
  get diagnostics v_count=row_count;
  if v_count<>1 then raise exception 'Retrait de fiche non confirmé' using errcode='42501'; end if;
  return jsonb_build_object('retiree',true,'deja_retiree',false,'id',v_id);
end $$;
revoke all on function public.encheck_paie_bulletin_retirer_pret_candidat_v1(uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.encheck_pret_annuler_bulletin_candidat(uuid,uuid,uuid,uuid,date,date) to encheck_paie_rpc_executor;
alter function public.encheck_paie_bulletin_retirer_pret_candidat_v1(uuid,uuid,date,date) owner to encheck_paie_rpc_executor;
grant execute on function public.encheck_paie_bulletin_retirer_pret_candidat_v1(uuid,uuid,date,date) to authenticated;
commit;
