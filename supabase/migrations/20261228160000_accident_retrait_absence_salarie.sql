-- Retrait réversible du registre : l'accident et les arrêts restent conservés.
begin;
create table public.encheck_accidents_retires (
  accident_id uuid primary key references public.work_accidents(id) on delete restrict,
  enterprise_id uuid not null,
  employee_id uuid not null,
  retire_par uuid not null,
  retire_le timestamptz not null default now(),
  motif text not null check (length(btrim(motif)) between 3 and 500),
  foreign key (accident_id, employee_id, enterprise_id)
    references public.work_accidents(id, employee_id, enterprise_id) on delete restrict
);
alter table public.encheck_accidents_retires enable row level security;
revoke all on public.encheck_accidents_retires from public, anon, authenticated;
grant select on public.encheck_accidents_retires to authenticated;
grant insert (accident_id,enterprise_id,employee_id,retire_par,motif) on public.encheck_accidents_retires to authenticated;
create policy accidents_retires_lire on public.encheck_accidents_retires for select to authenticated using (
  public.current_admin_id() is not null and public.encheck_admin_channel_allowed()
  and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id)
  and exists (select 1 from public.work_accidents a where a.id = encheck_accidents_retires.accident_id and a.enterprise_id = encheck_accidents_retires.enterprise_id and a.employee_id = encheck_accidents_retires.employee_id)
);
create policy accidents_retires_inserer on public.encheck_accidents_retires for insert to authenticated with check (
  public.current_admin_id() is not null and retire_par = public.current_admin_id()
  and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed()
  and public.admin_has_access_to_enterprise(enterprise_id)
  and exists (select 1 from public.work_accidents a where a.id = encheck_accidents_retires.accident_id and a.enterprise_id = encheck_accidents_retires.enterprise_id and a.employee_id = encheck_accidents_retires.employee_id
    and public.encheck_custom_row_allowed('work_accidents', 'delete', to_jsonb(a)))
);

-- Un seul appel et une seule transaction pour enregistrer l'accident et l'arrêt.
create function public.encheck_enregistrer_accident_avec_arret(p_accident jsonb, p_debut date, p_fin date)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v_id uuid; v_employee uuid := (p_accident->>'employee_id')::uuid; v_entreprise uuid := (p_accident->>'enterprise_id')::uuid;
begin
  if public.current_admin_id() is null then raise exception 'Accès administrateur requis'; end if;
  if p_debut is null or p_fin is null or p_fin < p_debut then raise exception 'Dates de l’arrêt invalides'; end if;
  if not exists(select 1 from public.employees e where e.id=v_employee and e.enterprise_id=v_entreprise and e.is_active is true) then raise exception 'Salarié actif inaccessible'; end if;
  insert into public.work_accidents(id,enterprise_id,employee_id,survenu_le,informe_le,nature,circonstances,gravite,arret_jours,temoins,statut,created_by)
  values((p_accident->>'id')::uuid,v_entreprise,v_employee,(p_accident->>'survenu_le')::timestamptz,nullif(p_accident->>'informe_le','')::timestamptz,coalesce(nullif(p_accident->>'nature',''),'non renseignée'),nullif(p_accident->>'circonstances',''),p_accident->>'gravite',p_fin-p_debut+1,nullif(p_accident->>'temoins',''),'ouvert',public.current_admin_id()) returning id into v_id;
  perform public.encheck_creer_absence_accident(v_id,p_debut,p_fin,'maladie','approuve','Arrêt de travail lié à un accident.',null,false);
  return v_id;
end $$;
revoke all on function public.encheck_enregistrer_accident_avec_arret(jsonb,date,date) from public,anon;
grant execute on function public.encheck_enregistrer_accident_avec_arret(jsonb,date,date) to authenticated;

-- Lecture minimale de ses propres absences, sans notes médicales ni accidents.
create function public.encheck_mes_absences() returns table(id uuid,start_date date,end_date date,reason text,status text)
language sql stable security definer set search_path=pg_catalog,public as $$
  select a.id,a.start_date,a.end_date,a.reason,a.status from public.absences a
  join public.get_current_employee() e on e.employee_id=a.employee_id and e.enterprise_id=a.enterprise_id
  order by a.start_date desc, a.id;
$$;
revoke all on function public.encheck_mes_absences() from public,anon;
grant execute on function public.encheck_mes_absences() to authenticated;
notify pgrst,'reload schema';
commit;
