-- Conserver l'index complet historique : les anciens clients ciblent ses cinq
-- colonnes par ON CONFLICT sans prédicat. Un index partiel casse ces clients.
-- Compromis explicite : une ligne inactive existante occupe l'unique place
-- inactive de la période ; la finalisation refuse ce cas sans toucher l'histoire.
begin;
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
   raise exception 'Index de période inattendu : migration refusée';
 end if;
end $$;

-- Un bulletin établi non remis ne doit pas être notifié ni exposé au salarié.
-- Ces restrictions ne créent aucun droit de lecture supplémentaire.
drop trigger if exists push_on_payslip on public.employee_payslips;
create trigger push_on_payslip after insert on public.employee_payslips
for each row when (new.status is distinct from 'draft' and new.status is distinct from 'established')
execute function public.trg_push_on_payslip();
create policy encheck_payslips_non_remis_admin on public.employee_payslips
as restrictive for select to authenticated
using (status is distinct from 'established' or
 (public.current_admin_id() is not null and public.admin_has_access_to_enterprise(enterprise_id) is true));

-- Les alertes fiscales de la photographie restent bloquantes, comme dans le
-- parcours existant. Elles ne constituent pas un recalcul fiscal indépendant.
create function public.encheck_paie_rectification_finaliser_v1(
 p_enterprise uuid,p_rectification uuid,p_confirme boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 d public.encheck_paie_rectifications_demandes%rowtype;
 f public.encheck_paie_rectifications_finalisees%rowtype;
 v_lu jsonb; v_item jsonb; v_original jsonb; v_decision public.encheck_paie_conflits_decisions%rowtype;
 v_photo jsonb; v_payslip uuid; v_evt uuid; v_date timestamptz; v_revision text;
begin
 if public.encheck_paie_conflit_autorise(p_enterprise) is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
 if p_confirme is not true or p_rectification is null then raise exception 'Confirmation explicite requise' using errcode='22023'; end if;
 select * into d from public.encheck_paie_rectifications_demandes
  where enterprise_id=p_enterprise and rectification_id=p_rectification;
 if not found then raise exception 'Brouillon introuvable' using errcode='42501'; end if;
 if not exists(select 1 from public.employees e where e.id=d.employee_id and e.enterprise_id=p_enterprise and e.is_active is true) then
  raise exception 'Salarié indisponible' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||d.employee_id::text,0));
 select * into f from public.encheck_paie_rectifications_finalisees where rectification_id=p_rectification;
 if found then return jsonb_build_object('etabli',true,'deja_etabli',true,'id',f.payslip_id,'original_id',d.original_id); end if;
 if exists(select 1 from public.encheck_planning_case_verrous v where v.enterprise_id=p_enterprise and v.employee_id=d.employee_id and v.jour between d.period_start and d.period_end)
  or exists(select 1 from public.encheck_planning_paie_periode_verrous l where l.enterprise_id=p_enterprise and l.employee_id=d.employee_id
   and l.period_start<=d.period_end and l.period_end>=d.period_start and (l.period_start<>d.period_start or l.period_end<>d.period_end)) then
  raise exception 'Verrou Planning ou Paie incompatible' using errcode='55000'; end if;
 if exists(select 1 from public.encheck_paie_rectifications_demandes autre
   where autre.enterprise_id=p_enterprise and autre.employee_id=d.employee_id and autre.rectification_id<>p_rectification
     and autre.period_start<=d.period_end and autre.period_end>=d.period_start) then
   raise exception 'Un autre brouillon ou une autre rectification chevauche la période' using errcode='55000';
 end if;
 v_photo:=d.photographie;
 if jsonb_typeof(v_photo) is distinct from 'object' or jsonb_typeof(v_photo->'details') is distinct from 'object'
  or v_photo->>'enterprise_id' is distinct from p_enterprise::text or v_photo->>'employee_id' is distinct from d.employee_id::text
  or v_photo->>'period_start' is distinct from d.period_start::text or v_photo->>'period_end' is distinct from d.period_end::text
  or nullif(btrim(v_photo->>'currency'),'') is null or jsonb_typeof(v_photo->'gross_salary') is distinct from 'number'
  or jsonb_typeof(v_photo->'net_salary') is distinct from 'number'
  or coalesce(v_photo#>>'{details,impot_a_verifier}'='true',false)
  or coalesce(v_photo#>>'{details,taxation,impot_a_verifier}'='true',false) then
  raise exception 'Photographie ou contrôle fiscal invalide' using errcode='55000'; end if;
 v_lu:=public.encheck_paie_conflits_lire_v1(p_enterprise,d.employee_id,d.period_start,d.period_end);
 for v_item in select value from jsonb_array_elements(v_lu->'protections') loop
  if (v_item->>'protection_id')::bigint=d.protection_id then
   if v_item->>'source_type' is distinct from 'bulletin' or v_item->'bulletin' is distinct from d.bulletin_observe then
    raise exception 'Bulletin original modifié : relisez le conflit' using errcode='55000'; end if;
   v_original:=v_item->'bulletin';
   continue;
  end if;
  -- Le registre de l'établissement d'origine est la même pièce, pas un
  -- nouveau bulletin. Toute autre protection exige une décision actuelle.
  if v_item->>'source_type'='etablissement' and exists(select 1 from public.encheck_paie_bulletins_remis r
   where r.etablissement_id::text=v_item->>'source_id' and r.payslip_id=d.original_id) then continue; end if;
  select * into v_decision from public.encheck_paie_conflits_decisions x
   where x.enterprise_id=p_enterprise and x.employee_id=d.employee_id and x.period_start=d.period_start and x.period_end=d.period_end
    and x.protection_id=(v_item->>'protection_id')::bigint order by x.cree_le desc,x.id desc limit 1;
  if not found or v_decision.decision is distinct from 'ecarter' or v_decision.bulletin_observe is distinct from v_item then
   raise exception 'Un autre conflit reste à résoudre ou a changé' using errcode='55000'; end if;
 end loop;
 if v_original is null or v_original->>'id' is distinct from d.original_id::text or v_original->>'status' is distinct from 'sent'
  or v_original->>'is_deleted' is distinct from 'false' or v_original->>'est_vivant' is distinct from 'true'
  or v_original->>'is_rectification' is distinct from 'false' then raise exception 'Original non éligible' using errcode='55000'; end if;
 -- La photographie de ce parcours ne recalcule pas les prises en charge
 -- employeur. Ne jamais substituer silencieusement zéro à une valeur connue.
 if jsonb_typeof(v_original->'prise_en_charge_employeur') is distinct from 'number'
   or (v_original->>'prise_en_charge_employeur')::numeric<>0 then
  raise exception 'Prise en charge employeur à traiter par un parcours adapté' using errcode='55000'; end if;
 if exists(select 1 from public.employee_payslips b where b.enterprise_id=p_enterprise and b.employee_id=d.employee_id
  and b.period_start<=d.period_end and b.period_end>=d.period_start and b.id<>d.original_id
  and b.is_deleted is distinct from true and b.est_vivant is distinct from false)
  or exists(select 1 from public.employee_payslips b where b.original_payslip_id=d.original_id and b.is_rectification is true) then
  raise exception 'Un autre bulletin ou une rectification occupe la période' using errcode='23505'; end if;
 -- L'index complet garantit aussi ce contrôle face aux insertions concurrentes.
 -- Ne jamais libérer la place par suppression ou modification d'un historique.
 if not exists(select 1 from pg_index i where i.indexrelid=to_regclass('public.employee_payslips_periode_vivante_unique')
   and i.indrelid='public.employee_payslips'::regclass and i.indisunique and i.indisvalid and i.indnkeyatts=4
   and pg_get_expr(i.indpred,i.indrelid)='(est_vivant IS TRUE)'
   and pg_get_indexdef(i.indexrelid) like '%(enterprise_id, employee_id, period_start, period_end)%')
  and exists(select 1 from public.employee_payslips b where b.enterprise_id=p_enterprise and b.employee_id=d.employee_id
   and b.period_start=d.period_start and b.period_end=d.period_end and b.est_vivant is false) then
  raise exception 'Place historique inactive occupée : rectification impossible sans traitement dédié' using errcode='55000'; end if;
 insert into public.employee_payslips(enterprise_id,employee_id,period_start,period_end,gross_salary,net_salary,total_earnings,total_deductions,
  currency,worked_days,worked_hours,overtime_hours,overtime_amount,absence_days,taxable_income,income_tax,employee_contributions,
  employer_contributions,bonuses_total,deductions_total,details,is_deleted,est_vivant,status,sent_at,sent_by,is_rectification,original_payslip_id,rectification_reason)
 values(p_enterprise,d.employee_id,d.period_start,d.period_end,(v_photo->>'gross_salary')::numeric,(v_photo->>'net_salary')::numeric,
  nullif(v_photo->>'total_earnings','')::numeric,nullif(v_photo->>'total_deductions','')::numeric,v_photo->>'currency',
  nullif(v_photo->>'worked_days','')::numeric,nullif(v_photo->>'worked_hours','')::numeric,
  nullif(v_photo->>'overtime_hours','')::numeric,nullif(v_photo->>'overtime_amount','')::numeric,
  nullif(v_photo->>'absence_days','')::numeric,nullif(v_photo->>'taxable_income','')::numeric,
  nullif(v_photo->>'income_tax','')::numeric,nullif(v_photo->>'employee_contributions','')::numeric,
  nullif(v_photo->>'employer_contributions','')::numeric,nullif(v_photo->>'bonuses_total','')::numeric,
  nullif(v_photo->>'deductions_total','')::numeric,v_photo->'details',false,false,'established',null,null,true,d.original_id,d.motif)
 returning id,xmin::text into v_payslip,v_revision;
 insert into public.encheck_paie_rectifications_finalisees(rectification_id,payslip_id,bulletin_revision,finalise_par)
 values(p_rectification,v_payslip,v_revision,public.current_admin_id()) returning id,finalise_le into v_evt,v_date;
 return jsonb_build_object('etabli',true,'deja_etabli',false,'id',v_payslip,'original_id',d.original_id,'evenement_id',v_evt,'etabli_le',v_date);
end $$;
revoke all on function public.encheck_paie_rectification_finaliser_v1(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.encheck_paie_rectification_finaliser_v1(uuid,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
