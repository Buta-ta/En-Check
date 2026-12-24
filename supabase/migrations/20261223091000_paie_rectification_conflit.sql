-- Un brouillon privé lié à son original ne modifie aucun bulletin.
begin;
create function public.encheck_paie_conflit_rectifier_v1(
 p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,p_protection_id bigint,
 p_bulletin_observe jsonb,p_photographie jsonb,p_motif text,p_request_id uuid,p_confirme boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 v_lu jsonb; v_ligne jsonb; v_existant public.encheck_paie_rectifications_demandes%rowtype;
 v_original uuid; v_id uuid; v_clef text; v_n numeric; v_photo jsonb;
begin
 if public.encheck_paie_conflit_autorise(p_enterprise) is not true then raise exception 'Accès refusé' using errcode='42501'; end if;
 if p_confirme is not true or p_request_id is null or p_motif is null or char_length(btrim(p_motif)) not between 5 and 500
   or jsonb_typeof(p_photographie) is distinct from 'object' or octet_length(p_photographie::text)>5242880
   or jsonb_typeof(p_photographie->'details') is distinct from 'object' or nullif(btrim(p_photographie->>'currency'),'') is null
   or p_photographie->>'enterprise_id' is distinct from p_enterprise::text
   or p_photographie->>'employee_id' is distinct from p_employee::text
   or p_photographie->>'period_start' is distinct from p_debut::text
   or p_photographie->>'period_end' is distinct from p_fin::text then
   raise exception 'Confirmation, motif ou photographie invalide' using errcode='22023';
 end if;
 if not exists(select 1 from public.employees e where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
   raise exception 'Salarié indisponible' using errcode='42501';
 end if;
 foreach v_clef in array array['gross_salary','net_salary','total_earnings','total_deductions','worked_days','worked_hours',
   'overtime_hours','overtime_amount','absence_days','taxable_income','income_tax','employee_contributions',
   'employer_contributions','bonuses_total','deductions_total'] loop
   if p_photographie->v_clef is null or p_photographie->v_clef='null'::jsonb then
     if v_clef in ('gross_salary','net_salary') then raise exception 'Brut ou net inconnu' using errcode='22023'; end if;
   elsif jsonb_typeof(p_photographie->v_clef) is distinct from 'number' then
     raise exception 'Montant invalide' using errcode='22023';
   else
     v_n:=(p_photographie->>v_clef)::numeric;
     if v_n::text in ('NaN','Infinity','-Infinity') then raise exception 'Montant non fini' using errcode='22023'; end if;
   end if;
 end loop;
 -- Supprime les métadonnées de remise éventuellement présentes dans l'aperçu.
 v_photo:=p_photographie - array['sent_by','sent_at','status','is_deleted','deleted_at','deleted_by'];
 -- Pas de contournement fiscal sur un brouillon : une anomalie explicite bloque.
 if coalesce(p_photographie#>>'{details,impot_a_verifier}'='true',false)
   or coalesce(p_photographie#>>'{details,taxation,impot_a_verifier}'='true',false) then
   raise exception 'Règles fiscales à vérifier' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('paie-conflit-rectification:'||p_request_id::text,0));
 v_lu:=public.encheck_paie_conflits_lire_v1(p_enterprise,p_employee,p_debut,p_fin);
 select * into v_existant from public.encheck_paie_rectifications_demandes where request_id=p_request_id;
 if found then
   if v_existant.enterprise_id is distinct from p_enterprise or v_existant.employee_id is distinct from p_employee
     or v_existant.protection_id is distinct from p_protection_id or v_existant.auteur_id is distinct from public.current_admin_id()
     or v_existant.bulletin_observe is distinct from p_bulletin_observe or v_existant.photographie is distinct from v_photo
     or v_existant.motif is distinct from btrim(p_motif) then raise exception 'Identifiant de demande déjà utilisé' using errcode='23505'; end if;
   return jsonb_build_object('id',v_existant.rectification_id,'original_id',v_existant.original_id,'enregistre',true,'statut','brouillon');
 end if;
 if exists(select 1 from public.encheck_planning_case_verrous v where v.enterprise_id=p_enterprise and v.employee_id=p_employee and v.jour between p_debut and p_fin)
   or exists(select 1 from public.encheck_planning_paie_periode_verrous l where l.enterprise_id=p_enterprise and l.employee_id=p_employee
     and l.period_start<=p_fin and l.period_end>=p_debut and (l.period_start<>p_debut or l.period_end<>p_fin)) then
   raise exception 'Verrou Planning ou Paie incompatible avec la période' using errcode='55000';
 end if;
 select value into v_ligne from jsonb_array_elements(v_lu->'protections') where (value->>'protection_id')::bigint=p_protection_id;
 if v_ligne is null or v_ligne->>'source_type' is distinct from 'bulletin'
   or v_ligne->'bulletin' is distinct from p_bulletin_observe
   or v_ligne->>'period_start' is distinct from p_debut::text or v_ligne->>'period_end' is distinct from p_fin::text
   or p_bulletin_observe->>'period_start' is distinct from p_debut::text or p_bulletin_observe->>'period_end' is distinct from p_fin::text
   or p_bulletin_observe->>'status' is distinct from 'sent' or p_bulletin_observe->>'sent_at' is null
   or p_bulletin_observe->>'is_deleted' is distinct from 'false' or p_bulletin_observe->>'est_vivant' is distinct from 'true'
   or p_bulletin_observe->>'is_rectification' is distinct from 'false' then
   raise exception 'Original modifié ou non éligible' using errcode='55000';
 end if;
 v_original:=(p_bulletin_observe->>'id')::uuid;
 if exists(select 1 from public.employee_payslips b where b.original_payslip_id=v_original and b.is_rectification is true)
   or exists(select 1 from public.encheck_paie_rectifications_demandes d where d.original_id=v_original) then
   raise exception 'Une rectification existe déjà pour cet original' using errcode='23505';
 end if;
 -- Photographie privée et immuable, séparée de employee_payslips : on ne
 -- change ni l'index historique ni les lignes et on ne déclenche aucune remise.
 insert into public.encheck_paie_rectifications_demandes(request_id,enterprise_id,employee_id,period_start,period_end,
   original_id,protection_id,bulletin_observe,photographie,motif,auteur_id)
 values(p_request_id,p_enterprise,p_employee,p_debut,p_fin,v_original,p_protection_id,p_bulletin_observe,v_photo,btrim(p_motif),public.current_admin_id())
 returning rectification_id into v_id;
 return jsonb_build_object('id',v_id,'original_id',v_original,'enregistre',true,'statut','brouillon');
end $$;
revoke all on function public.encheck_paie_conflit_rectifier_v1(uuid,uuid,date,date,bigint,jsonb,jsonb,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.encheck_paie_conflit_rectifier_v1(uuid,uuid,date,date,bigint,jsonb,jsonb,text,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
