-- Prototype privé : doit être appelé dans la transaction de finalisation,
-- après insertion de la rectification. Le brut NON ARRONDI provient du calcul
-- navigateur ; sa cohérence est contrôlée mais il n'est pas recalculé serveur.
begin;
create function public.encheck_pret_rectification_bulletin_candidat(
  p_enterprise uuid,p_employee uuid,p_original uuid,p_rectification uuid,p_brut_verifie numeric
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare o public.employee_payslips%rowtype; c public.employee_payslips%rowtype; v_source uuid;
begin
  if p_enterprise is null or p_employee is null or p_original is null or p_rectification is null
    or p_brut_verifie is null or p_brut_verifie::text in ('NaN','Infinity','-Infinity') or p_brut_verifie<0 then
    raise exception 'Rectification du prêt indisponible' using errcode='22023';
  end if;
  perform public.encheck_paie_elements_revision(p_enterprise,p_employee);
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select * into o from public.employee_payslips where id=p_original and enterprise_id=p_enterprise and employee_id=p_employee for share;
  if not found or o.is_rectification is not false or o.is_deleted is distinct from false or o.status is distinct from 'sent' then
    raise exception 'Bulletin initial indisponible' using errcode='55000';
  end if;
  select * into c from public.employee_payslips where id=p_rectification and enterprise_id=p_enterprise and employee_id=p_employee for share;
  if not found or c.is_rectification is not true or c.original_payslip_id is distinct from p_original
    or c.is_deleted is distinct from false or c.status not in ('established','sent') or c.status is null
    or c.period_start is distinct from o.period_start or c.period_end is distinct from o.period_end then
    raise exception 'Rectification et original ne correspondent pas' using errcode='55000';
  end if;
  if c.gross_salary is distinct from public.encheck_pret_arrondi_js_candidat(p_brut_verifie::double precision) then
    raise exception 'Brut de la rectification incohérent' using errcode='55000';
  end if;
  select etablissement_id into v_source from public.encheck_paie_bulletins_remis where payslip_id=p_original;
  v_source:=coalesce(v_source,p_original);
  if not exists(select 1 from public.encheck_pret_etablissement_rejeu_candidat r where r.etablissement_id=v_source
    and r.enterprise_id=p_enterprise and r.employee_id=p_employee and r.period_start=o.period_start and r.period_end=o.period_end) then
    raise exception 'Photographie originale du prêt introuvable ou hors période' using errcode='55000';
  end if;
  return public.encheck_pret_rectification_calculee_candidat(p_enterprise,p_employee,v_source,p_rectification,p_brut_verifie,
    c.details->'deductions',c.details#>'{elements_paie_snapshot,recurringDeductions}');
end $$;
revoke all on function public.encheck_pret_rectification_bulletin_candidat(uuid,uuid,uuid,uuid,numeric) from public,anon,authenticated;
commit;
