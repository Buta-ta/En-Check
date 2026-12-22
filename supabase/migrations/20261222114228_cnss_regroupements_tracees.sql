-- Confirmation humaine d'un regroupement pour un brouillon CNSS. Cette table
-- ne modifie ni les bulletins, ni les validations, ni une déclaration déposée.
create table public.cnss_regroupements_tracees (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  periode_debut date not null,
  periode_fin date not null,
  numero_ordre bigint not null check (numero_ordre > 0),
  bulletins jsonb not null check (jsonb_typeof(bulletins) = 'array' and jsonb_array_length(bulletins) >= 2),
  source text not null check (char_length(btrim(source)) between 5 and 500),
  confirmation_employeur boolean not null check (confirmation_employeur),
  auteur_id uuid not null,
  cree_le timestamptz not null default now(),
  unique (enterprise_id, employee_id, periode_debut, periode_fin, numero_ordre)
);
alter table public.cnss_regroupements_tracees enable row level security;
revoke all on public.cnss_regroupements_tracees from public, anon, authenticated;
grant select on public.cnss_regroupements_tracees to authenticated;
create policy cnss_regroupements_tracees_lecture on public.cnss_regroupements_tracees
  for select to authenticated using (public.current_admin_id() is not null and public.is_super_admin()
    and public.encheck_mfa_access_allowed() is true and public.admin_has_access_to_enterprise(enterprise_id));
create trigger cnss_regroupements_tracees_immuables before update or delete on public.cnss_regroupements_tracees
  for each row execute function public.encheck_cnss_validation_immuable();

create function public.encheck_cnss_confirmer_regroupement(
  p_entreprise uuid, p_salarie uuid, p_debut date, p_fin date,
  p_bulletins jsonb, p_source text, p_confirmation_employeur boolean
) returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_auteur uuid; v_id uuid; v_numero bigint; attendu jsonb; b public.employee_payslips%rowtype;
  v_ids uuid[] := array[]::uuid[]; v_precedent date := null; v_snapshots jsonb := '[]'::jsonb;
begin
  v_auteur := public.current_admin_id();
  if v_auteur is null or public.is_super_admin() is not true or public.encheck_mfa_access_allowed() is not true
     or public.admin_has_access_to_enterprise(p_entreprise) is not true then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_debut is null or p_fin is null or p_debut <> date_trunc('month', p_debut)::date
     or p_fin <> (date_trunc('month', p_debut) + interval '1 month - 1 day')::date
     or p_source is null or char_length(btrim(p_source)) not between 5 and 500
     or p_confirmation_employeur is distinct from true or jsonb_typeof(p_bulletins) is distinct from 'array' then
    raise exception 'Période, source ou confirmation invalide';
  end if;
  if jsonb_array_length(p_bulletins) < 2 then raise exception 'Au moins deux bulletins sont requis'; end if;
  perform 1 from public.employees where id = p_salarie and enterprise_id = p_entreprise for update;
  if not found then raise exception 'Salarié inaccessible'; end if;
  for attendu in select value from jsonb_array_elements(p_bulletins) order by value->>'period_start', value->>'id' loop
    if jsonb_typeof(attendu) is distinct from 'object' or coalesce(attendu->>'id','') = '' then raise exception 'Référence de bulletin invalide'; end if;
    select * into b from public.employee_payslips where id = (attendu->>'id')::uuid for share;
    if not found or b.enterprise_id is distinct from p_entreprise or b.employee_id is distinct from p_salarie
       or b.is_deleted is distinct from false or b.est_vivant is distinct from true or b.is_rectification is distinct from false
       or b.status is distinct from 'sent' or b.sent_at is null or b.version is null or b.version < 1
       or b.period_start is null or b.period_end is null or b.period_start < p_debut or b.period_end > p_fin or b.period_start > b.period_end
       or (v_precedent is not null and b.period_start <= v_precedent) or b.id = any(v_ids)
       or b.period_start is distinct from (attendu->>'period_start')::date or b.period_end is distinct from (attendu->>'period_end')::date
       or b.version is distinct from (attendu->>'version')::integer or b.sent_at is distinct from (attendu->>'sent_at')::timestamptz
       or b.gross_salary is distinct from (attendu->>'gross_salary')::numeric
       or b.worked_days is distinct from (attendu->>'worked_days')::numeric or b.worked_hours is distinct from (attendu->>'worked_hours')::numeric
       or b.details->'earnings' is distinct from attendu->'earnings' or b.details#>>'{profile,salary_type}' is distinct from attendu->>'salary_type'
       or public.encheck_custom_row_allowed('employee_payslips', 'read', to_jsonb(b)) is not true
       or public.encheck_custom_row_allowed('employee_payslips', 'update', to_jsonb(b)) is not true then
      raise exception 'Bulletin inaccessible, périmé, rectifié ou périodes chevauchantes';
    end if;
    v_ids := array_append(v_ids, b.id); v_precedent := b.period_end;
    v_snapshots := v_snapshots || jsonb_build_array(jsonb_build_object(
      'id', b.id, 'period_start', b.period_start, 'period_end', b.period_end, 'version', b.version,
      'sent_at', b.sent_at, 'gross_salary', b.gross_salary, 'worked_days', b.worked_days, 'worked_hours', b.worked_hours,
      'earnings', b.details->'earnings', 'salary_type', b.details#>>'{profile,salary_type}'));
  end loop;
  -- Ne pas choisir silencieusement parmi d'autres bulletins courants ni des
  -- rectifications : ces cas demandent un rapprochement séparé.
  if exists (select 1 from public.employee_payslips x where x.enterprise_id = p_entreprise and x.employee_id = p_salarie
      and x.is_deleted is distinct from true and x.period_start <= p_fin and x.period_end >= p_debut
      and ((x.est_vivant = true and x.is_rectification is distinct from true and not (x.id = any(v_ids))) or x.is_rectification = true)) then
    raise exception 'Autre bulletin ou rectification à vérifier avant regroupement';
  end if;
  select coalesce(max(numero_ordre),0) + 1 into v_numero from public.cnss_regroupements_tracees
    where enterprise_id = p_entreprise and employee_id = p_salarie and periode_debut = p_debut and periode_fin = p_fin;
  insert into public.cnss_regroupements_tracees(enterprise_id, employee_id, periode_debut, periode_fin, numero_ordre, bulletins, source, confirmation_employeur, auteur_id)
    values (p_entreprise, p_salarie, p_debut, p_fin, v_numero, v_snapshots, btrim(p_source), true, v_auteur) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.encheck_cnss_confirmer_regroupement(uuid,uuid,date,date,jsonb,text,boolean) from public, anon, authenticated;
grant execute on function public.encheck_cnss_confirmer_regroupement(uuid,uuid,date,date,jsonb,text,boolean) to authenticated;
