-- PRÉPARATION ISOLÉE, NON DÉPLOYABLE, AUCUN GRANT CLIENT.
-- Dépend de etablissement_preparation.sql et des colonnes paie existantes.
-- L'établissement et les anciens parcours n'étant pas vérifiés, le verrou
-- ci-dessous reste fermé : ne pas utiliser sur une base réelle.
begin;
do $$ begin
 if current_setting('encheck.regles.preparation_autorisee',true) is distinct from 'oui' then
  raise exception 'Préparation désactivée : installation non autorisée.';
 end if;
end $$;

-- La photographie existante est la seule source du contenu ; le client ne
-- fournit ni montants ni remplacement. Une rectification est une opération
-- distincte, non prise en charge ici, jamais un recalcul ou un upsert.
create function public.encheck_paie_remettre_etabli_preparation(p_etablissement bigint)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 v_admin uuid; v_bulletin public.encheck_bulletin_etabli_preparation%rowtype;
 v_photo jsonb; v_id uuid;
begin
 v_admin:=public.current_admin_id();
 if v_admin is null or p_etablissement is null
   or public.encheck_admin_channel_allowed() is not true
   or public.encheck_mfa_access_allowed() is not true then
  raise exception 'Remise indisponible.' using errcode='42501';
 end if;
 select * into v_bulletin from public.encheck_bulletin_etabli_preparation where id=p_etablissement;
 if not found or public.admin_has_access_to_enterprise(v_bulletin.enterprise_id) is not true
   or (public.encheck_custom_role_id() is not null and public.encheck_custom_has_permission('payroll','create',v_bulletin.enterprise_id) is not true) then
  raise exception 'Remise indisponible.' using errcode='42501';
 end if;
 -- Une preuve issue du navigateur n'est pas encore validée par le serveur ;
 -- les autres voies d'écriture de paie ne prennent pas encore ce verrou.
 if true then raise exception 'Remise non activée.' using errcode='55000'; end if;
 perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||v_bulletin.enterprise_id::text||':'||v_bulletin.employee_id::text,0));
 v_photo:=v_bulletin.photographie;
 if jsonb_typeof(v_photo) is distinct from 'object'
   or v_photo->>'enterprise_id' is distinct from v_bulletin.enterprise_id::text
   or v_photo->>'employee_id' is distinct from v_bulletin.employee_id::text
   or v_photo->>'period_start' is distinct from v_bulletin.period_start::text
   or v_photo->>'period_end' is distinct from v_bulletin.period_end::text
   or coalesce(v_photo->>'currency','')=''
   or jsonb_typeof(v_photo->'details') is distinct from 'object' then
  raise exception 'Photographie invalide.' using errcode='22023';
 end if;
 if exists(select 1 from public.employee_payslips s where s.enterprise_id=v_bulletin.enterprise_id and s.employee_id=v_bulletin.employee_id
   and (s.period_start is null or s.period_end is null or s.period_start>s.period_end)) then
  raise exception 'Statut du bulletin indisponible.' using errcode='55000';
 end if;
 if exists(select 1 from public.employee_payslips s where s.enterprise_id=v_bulletin.enterprise_id and s.employee_id=v_bulletin.employee_id
   and s.period_start<=v_bulletin.period_end and s.period_end>=v_bulletin.period_start)
   or public.encheck_archive_bulletin_couvre_preparation(v_bulletin.enterprise_id,v_bulletin.employee_id,v_bulletin.period_start,v_bulletin.period_end) then
  raise exception 'Période déjà remise : rectification distincte requise.' using errcode='23505';
 end if;
 -- INSERT uniquement : une erreur annule toute la transaction. Les valeurs de
 -- paie viennent strictement de la preuve, jamais d'un nouvel aperçu client.
 insert into public.employee_payslips(enterprise_id,employee_id,period_start,period_end,currency,gross_salary,net_salary,total_earnings,total_deductions,worked_days,worked_hours,overtime_hours,overtime_amount,absence_days,taxable_income,income_tax,employee_contributions,employer_contributions,bonuses_total,deductions_total,details,is_deleted,deleted_at,deleted_by,sent_by,status,sent_at)
 select v_bulletin.enterprise_id,v_bulletin.employee_id,v_bulletin.period_start,v_bulletin.period_end,p.currency,p.gross_salary,p.net_salary,p.total_earnings,p.total_deductions,p.worked_days,p.worked_hours,p.overtime_hours,p.overtime_amount,p.absence_days,p.taxable_income,p.income_tax,p.employee_contributions,p.employer_contributions,p.bonuses_total,p.deductions_total,p.details,false,null,null,v_admin,'sent',clock_timestamp()
 from jsonb_populate_record(null::public.employee_payslips,v_photo) p
 returning id into v_id;
 return jsonb_build_object('remis',true,'id',v_id);
end $$;
revoke all on function public.encheck_paie_remettre_etabli_preparation(bigint) from public,anon,authenticated;
commit;
