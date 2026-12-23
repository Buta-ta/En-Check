-- Prototype uniquement : doit être testé avec les politiques RLS de production
-- avant transfert en migration. Ne modifie pas les droits d'insertion existants.
begin;
create function public.encheck_paie_rectification_historique_v1(p_original uuid,p_champs jsonb,p_motif text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.employee_payslips%rowtype; v public.employee_payslips%rowtype; resultat uuid;
begin
 if p_original is null or nullif(btrim(p_motif),'') is null or char_length(p_motif)>500
   or jsonb_typeof(p_champs) is distinct from 'object' or octet_length(p_champs::text)>5242880 then
  raise exception 'Rectification invalide' using errcode='22023'; end if;
 if exists(select 1 from jsonb_object_keys(p_champs) k where k <> all(array[
   'gross_salary','net_salary','total_earnings','total_deductions','taxable_income','income_tax',
   'employee_contributions','employer_contributions','worked_days','worked_hours','overtime_hours',
   'overtime_amount','absence_days','bonuses_total','deductions_total','currency','details',
   'employer_cost','is_deleted','deleted_at','deleted_by','status','sent_at','sent_by'])) then
  raise exception 'Champ de rectification non autorisé' using errcode='22023'; end if;
 if coalesce(p_champs->>'status','draft')<>'draft' or p_champs->>'sent_at' is not null or p_champs->>'sent_by' is not null
   or coalesce(p_champs->>'is_deleted','false')<>'false' or p_champs->>'deleted_at' is not null or p_champs->>'deleted_by' is not null then
  raise exception 'Rectification non remise uniquement' using errcode='22023'; end if;
 select * into o from public.employee_payslips where id=p_original;
 if not found then raise exception 'Bulletin original introuvable ou inaccessible' using errcode='42501'; end if;
 perform public.encheck_paie_verrou_historique_prive(o.enterprise_id);
 select * into o from public.employee_payslips where id=p_original for update;
 if not found then raise exception 'Bulletin original introuvable ou inaccessible' using errcode='42501'; end if;
 if o.is_rectification is true or o.est_vivant is distinct from true or o.is_deleted is distinct from false then
  raise exception 'Bulletin original non éligible' using errcode='55000'; end if;
 v:=jsonb_populate_record(null::public.employee_payslips,p_champs);
 insert into public.employee_payslips(enterprise_id,employee_id,period_start,period_end,
   gross_salary,net_salary,total_earnings,total_deductions,taxable_income,income_tax,employee_contributions,
   employer_contributions,worked_days,worked_hours,overtime_hours,overtime_amount,absence_days,bonuses_total,deductions_total,
   currency,details,status,sent_at,sent_by,is_deleted,est_vivant,is_rectification,original_payslip_id,rectification_reason)
 values(o.enterprise_id,o.employee_id,o.period_start,o.period_end,
   v.gross_salary,v.net_salary,v.total_earnings,v.total_deductions,v.taxable_income,v.income_tax,v.employee_contributions,
   v.employer_contributions,v.worked_days,v.worked_hours,v.overtime_hours,v.overtime_amount,v.absence_days,v.bonuses_total,v.deductions_total,
   v.currency,v.details,'draft',null,null,false,false,true,o.id,btrim(p_motif)) returning id into resultat;
 return resultat;
end $$;
revoke all on function public.encheck_paie_rectification_historique_v1(uuid,jsonb,text) from public,anon,authenticated;
-- Propriétaire dédié, soumis à RLS ; aucun rôle Auth ne peut l'endosser.
grant create on schema public to encheck_paie_rpc_executor;
grant encheck_paie_rpc_executor to postgres;
alter function public.encheck_paie_rectification_historique_v1(uuid,jsonb,text) owner to encheck_paie_rpc_executor;
revoke encheck_paie_rpc_executor from postgres;
revoke create on schema public from encheck_paie_rpc_executor;
grant execute on function public.encheck_paie_rectification_historique_v1(uuid,jsonb,text) to authenticated;
commit;
