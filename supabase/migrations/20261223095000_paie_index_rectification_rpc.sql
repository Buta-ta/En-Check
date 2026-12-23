-- RPC soumise aux politiques RLS, puis retrait des anciennes insertions directes.
begin;
do $$ begin
 if not exists(select 1 from pg_roles r where r.rolname='encheck_paie_rpc_executor'
   and not r.rolcanlogin and not r.rolsuper and not r.rolbypassrls and r.rolinherit
   and not r.rolcreaterole and not r.rolcreatedb)
   or pg_has_role('authenticated','encheck_paie_rpc_executor','member')
   or not pg_has_role('encheck_paie_rpc_executor','authenticated','member')
   or (select relowner from pg_class where oid='public.employee_payslips'::regclass)=(select oid from pg_roles where rolname='encheck_paie_rpc_executor')
   or not has_function_privilege('encheck_paie_rpc_executor','public.encheck_paie_verrou_historique_prive(uuid)','execute') then
  raise exception 'Rôle exécuteur Paie inattendu : migration refusée'; end if;
end $$;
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
grant encheck_paie_rpc_executor to postgres with set true;
alter function public.encheck_paie_rectification_historique_v1(uuid,jsonb,text) owner to encheck_paie_rpc_executor;
-- Accorder l'exécution pendant que postgres peut encore endosser le propriétaire.
grant execute on function public.encheck_paie_rectification_historique_v1(uuid,jsonb,text) to authenticated;
revoke encheck_paie_rpc_executor from postgres;
revoke create on schema public from encheck_paie_rpc_executor;
-- La remise existante et cette RPC ont le même exécuteur non-login.
-- Les anciennes insertions directes échouent explicitement, jamais silencieusement.
grant insert on public.employee_payslips to encheck_paie_rpc_executor;
revoke insert on public.employee_payslips from public,anon,authenticated;
do $$ begin
 if has_any_column_privilege('authenticated','public.employee_payslips','INSERT') or has_any_column_privilege('anon','public.employee_payslips','INSERT') then
  raise exception 'Un rôle Auth conserve INSERT par héritage : migration refusée'; end if;
 if not has_table_privilege('encheck_paie_rpc_executor','public.employee_payslips','INSERT') then
  raise exception 'Exécuteur Paie sans droit INSERT : migration refusée'; end if;
end $$;


lock table public.employee_payslips in share row exclusive mode;
do $$ begin
 if not exists(select 1 from pg_index i join pg_class c on c.oid=i.indexrelid
  where c.oid=to_regclass('public.employee_payslips_periode_unique') and i.indrelid='public.employee_payslips'::regclass
   and i.indisunique and i.indisvalid and i.indpred is null and i.indnkeyatts=5
   and pg_get_indexdef(i.indexrelid) like '%(enterprise_id, employee_id, period_start, period_end, est_vivant)%')
  and not exists(select 1 from pg_index i where i.indexrelid=to_regclass('public.employee_payslips_periode_vivante_unique')
   and i.indrelid='public.employee_payslips'::regclass and i.indisunique and i.indisvalid and i.indnkeyatts=4
   and pg_get_expr(i.indpred,i.indrelid)='(est_vivant IS TRUE)'
   and pg_get_indexdef(i.indexrelid) like '%(enterprise_id, employee_id, period_start, period_end)%') then
  raise exception 'Index de période inattendu : bascule refusée'; end if;
 if to_regclass('public.employee_payslips_rectification_original_unique') is not null and not exists(
  select 1 from pg_index i where i.indexrelid=to_regclass('public.employee_payslips_rectification_original_unique')
   and i.indrelid='public.employee_payslips'::regclass and i.indisunique and i.indisvalid and i.indnkeyatts=1
   and pg_get_indexdef(i.indexrelid) like '%(original_payslip_id)%'
   and pg_get_expr(i.indpred,i.indrelid)='((is_rectification IS TRUE) AND (original_payslip_id IS NOT NULL))') then
  raise exception 'Index de rectification inattendu : bascule refusée'; end if;
 if exists(select 1 from public.employee_payslips where est_vivant is true
  group by enterprise_id,employee_id,period_start,period_end having count(*)>1) then
  raise exception 'Plusieurs bulletins vivants pour une période'; end if;
 if exists(select 1 from public.employee_payslips where is_rectification is true and original_payslip_id is not null
  group by original_payslip_id having count(*)>1) then
  raise exception 'Plusieurs rectifications pour un original : rapprochement requis'; end if;
end $$;
drop index if exists public.employee_payslips_periode_unique;
create unique index if not exists employee_payslips_periode_vivante_unique
 on public.employee_payslips(enterprise_id,employee_id,period_start,period_end) where est_vivant is true;
create unique index if not exists employee_payslips_rectification_original_unique
 on public.employee_payslips(original_payslip_id) where is_rectification is true and original_payslip_id is not null;
-- La RPC ne permet une seconde ligne inactive qu'en présence de cet index
-- partiel valide. La transition est atomique avec ce changement d'index.

notify pgrst,'reload schema';
commit;
