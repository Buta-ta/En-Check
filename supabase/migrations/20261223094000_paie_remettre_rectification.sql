-- Remise explicite de la rectification déjà établie : aucune nouvelle fiche.
begin;
create trigger push_on_rectification_remise after update of status on public.employee_payslips
for each row when (old.status = 'established' and new.status = 'sent' and new.is_rectification is true)
execute function public.trg_push_on_payslip();

create function public.encheck_paie_rectification_remettre_v1(p_enterprise uuid,p_rectification uuid,p_confirme boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 d public.encheck_paie_rectifications_demandes%rowtype;
 f public.encheck_paie_rectifications_finalisees%rowtype;
 r public.encheck_paie_rectifications_remises%rowtype;
 b public.employee_payslips%rowtype;
 v_revision text; v_lu jsonb; v_item jsonb; v_original jsonb;
 v_decision public.encheck_paie_conflits_decisions%rowtype; v_date timestamptz;
begin
 if public.encheck_paie_conflit_autorise(p_enterprise) is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
 if p_confirme is not true or p_rectification is null then raise exception 'Confirmation explicite requise' using errcode='22023'; end if;
 select * into d from public.encheck_paie_rectifications_demandes where enterprise_id=p_enterprise and rectification_id=p_rectification;
 if not found then raise exception 'Rectification introuvable' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||d.employee_id::text,0));
 select * into r from public.encheck_paie_rectifications_remises where rectification_id=p_rectification;
 if found then return jsonb_build_object('remis',true,'deja_remis',true,'payslip_id',r.payslip_id,'original_id',d.original_id,'remis_le',r.remis_le); end if;
 select * into f from public.encheck_paie_rectifications_finalisees where rectification_id=p_rectification;
 if not found then raise exception 'Rectification non établie' using errcode='55000'; end if;
 if not exists(select 1 from public.employees e where e.id=d.employee_id and e.enterprise_id=p_enterprise and e.is_active is true) then
  raise exception 'Salarié indisponible' using errcode='42501'; end if;
 if exists(select 1 from public.encheck_planning_case_verrous v where v.enterprise_id=p_enterprise and v.employee_id=d.employee_id and v.jour between d.period_start and d.period_end)
  or exists(select 1 from public.encheck_planning_paie_periode_verrous l where l.enterprise_id=p_enterprise and l.employee_id=d.employee_id
   and l.period_start<=d.period_end and l.period_end>=d.period_start and (l.period_start<>d.period_start or l.period_end<>d.period_end)) then
  raise exception 'Verrou Planning ou Paie incompatible' using errcode='55000'; end if;
 if exists(select 1 from public.encheck_paie_rectifications_demandes autre where autre.enterprise_id=p_enterprise and autre.employee_id=d.employee_id
  and autre.rectification_id<>p_rectification and autre.period_start<=d.period_end and autre.period_end>=d.period_start) then
  raise exception 'Un autre brouillon chevauche la période' using errcode='55000'; end if;
 if coalesce(d.photographie#>>'{details,impot_a_verifier}'='true',false)
  or coalesce(d.photographie#>>'{details,taxation,impot_a_verifier}'='true',false) then
  raise exception 'Contrôle fiscal à vérifier' using errcode='55000'; end if;
 select * into b from public.employee_payslips x where x.id=f.payslip_id for update;
 if not found then raise exception 'Bulletin rectificatif introuvable' using errcode='55000'; end if;
 select x.xmin::text into v_revision from public.employee_payslips x where x.id=f.payslip_id;
 if v_revision is distinct from f.bulletin_revision or b.enterprise_id is distinct from p_enterprise
  or b.employee_id is distinct from d.employee_id or b.period_start is distinct from d.period_start or b.period_end is distinct from d.period_end
  or b.status is distinct from 'established' or b.sent_at is not null or b.is_deleted is distinct from false
  or b.est_vivant is distinct from false or b.is_rectification is distinct from true or b.original_payslip_id is distinct from d.original_id then
  raise exception 'Bulletin rectificatif modifié ou non éligible' using errcode='55000'; end if;
 v_lu:=public.encheck_paie_conflits_lire_v1(p_enterprise,d.employee_id,d.period_start,d.period_end);
 for v_item in select value from jsonb_array_elements(v_lu->'protections') loop
  if (v_item->>'protection_id')::bigint=d.protection_id then
   if v_item->>'source_type' is distinct from 'bulletin' or v_item->'bulletin' is distinct from d.bulletin_observe then
    raise exception 'Bulletin original modifié' using errcode='55000'; end if;
   v_original:=v_item->'bulletin'; continue;
  end if;
  if v_item->>'source_type'='bulletin' and v_item->>'source_id'=f.payslip_id::text then continue; end if;
  if v_item->>'source_type'='etablissement' and exists(select 1 from public.encheck_paie_bulletins_remis x
   where x.etablissement_id::text=v_item->>'source_id' and x.payslip_id=d.original_id) then continue; end if;
  select * into v_decision from public.encheck_paie_conflits_decisions x where x.enterprise_id=p_enterprise and x.employee_id=d.employee_id
   and x.period_start=d.period_start and x.period_end=d.period_end and x.protection_id=(v_item->>'protection_id')::bigint
   order by x.cree_le desc,x.id desc limit 1;
  if not found or v_decision.decision is distinct from 'ecarter' or v_decision.bulletin_observe is distinct from v_item then
   raise exception 'Un autre conflit reste à résoudre ou a changé' using errcode='55000'; end if;
 end loop;
 if v_original is null or v_original->>'status' is distinct from 'sent' or v_original->>'est_vivant' is distinct from 'true'
  or v_original->>'is_deleted' is distinct from 'false' then raise exception 'Original non éligible' using errcode='55000'; end if;
 if exists(select 1 from public.employee_payslips x where x.enterprise_id=p_enterprise and x.employee_id=d.employee_id
   and x.period_start<=d.period_end and x.period_end>=d.period_start and x.id not in(d.original_id,f.payslip_id)
   and x.is_deleted is distinct from true and x.est_vivant is distinct from false) then
  raise exception 'Un autre bulletin occupe la période' using errcode='55000'; end if;
 v_date:=clock_timestamp();
 update public.employee_payslips set status='sent',sent_at=v_date,sent_by=public.current_admin_id() where id=f.payslip_id;
 insert into public.encheck_paie_rectifications_remises(rectification_id,payslip_id,remis_par,remis_le)
 values(p_rectification,f.payslip_id,public.current_admin_id(),v_date);
 return jsonb_build_object('remis',true,'deja_remis',false,'payslip_id',f.payslip_id,'original_id',d.original_id,'remis_le',v_date);
end $$;
revoke all on function public.encheck_paie_rectification_remettre_v1(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.encheck_paie_rectification_remettre_v1(uuid,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
