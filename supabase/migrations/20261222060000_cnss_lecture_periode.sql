-- Une lecture unique des deux sources du brouillon évite les écarts entre
-- pages et requêtes distinctes. SECURITY INVOKER conserve les droits et RLS du
-- demandeur ; elle ne garantit donc pas que les données masquées n'existent pas.
create function public.encheck_cnss_lire_periode(p_entreprise uuid, p_debut date, p_fin date)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog, public as $$
begin
  if p_entreprise is null or p_debut is null or p_fin is null
     or p_debut <> date_trunc('month', p_debut)::date
     or p_fin <> (date_trunc('month', p_debut) + interval '1 month - 1 day')::date then
    raise exception 'Entreprise ou période invalide';
  end if;
  return (select jsonb_build_object(
    'salaries', coalesce((select jsonb_agg(jsonb_build_object(
      'id', e.id, 'first_name', e.first_name, 'last_name', e.last_name, 'matricule', e.matricule,
      'cnps_number', e.cnps_number, 'hire_date', e.hire_date, 'contract_end_date', e.contract_end_date,
      'date_depart_effectif', e.date_depart_effectif, 'is_active', e.is_active) order by e.id)
      from public.employees e where e.enterprise_id = p_entreprise), '[]'::jsonb),
    'bulletins', coalesce((select jsonb_agg(jsonb_build_object(
      'id', b.id, 'enterprise_id', b.enterprise_id, 'employee_id', b.employee_id, 'slip_number', b.slip_number,
      'gross_salary', b.gross_salary, 'net_salary', b.net_salary, 'worked_days', b.worked_days, 'worked_hours', b.worked_hours,
      'bonuses_total', b.bonuses_total, 'period_start', b.period_start, 'period_end', b.period_end, 'currency', b.currency,
      'details', b.details, 'status', b.status, 'sent_at', b.sent_at, 'is_deleted', b.is_deleted,
      'est_vivant', b.est_vivant, 'is_rectification', b.is_rectification, 'original_payslip_id', b.original_payslip_id,
      'version', b.version) order by b.id)
      from public.employee_payslips b where b.enterprise_id = p_entreprise and b.period_end >= p_debut and b.period_start <= p_fin), '[]'::jsonb)
  ));
end;
$$;
revoke all on function public.encheck_cnss_lire_periode(uuid,date,date) from public, anon, authenticated;
grant execute on function public.encheck_cnss_lire_periode(uuid,date,date) to authenticated;
