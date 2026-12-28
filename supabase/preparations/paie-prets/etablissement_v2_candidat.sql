-- Candidat : conserve les vérifications Planning et la confirmation de v2.
-- Non raccordé et non déployé.
begin;
create function public.encheck_paie_bulletin_etablir_pret_candidat_v2(
  p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,
  p_photographie jsonb,p_confirmation_explicit boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_role text;
begin
  if p_confirmation_explicit is distinct from true then
    raise exception 'La confirmation explicite de l’aperçu est obligatoire avant l’établissement.' using errcode='22023';
  end if;
  v_admin:=public.current_admin_id();
  select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
  if v_admin is null or v_role is null or v_role not in ('admin','super_admin')
    or public.encheck_custom_role_id() is not null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or p_enterprise is null or public.admin_has_access_to_enterprise(p_enterprise) is not true then
    raise exception 'Établissement indisponible.' using errcode='42501';
  end if;
  if p_employee is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or not exists(select 1 from public.employees e
      where e.id=p_employee and e.enterprise_id=p_enterprise and e.is_active is true) then
    raise exception 'Périmètre ou période du bulletin invalide.' using errcode='22023';
  end if;

  -- Même verrou salarié que les RPC de confirmation, de verrouillage et les
  -- événements Paie. Un verrou de case ou une autre plage verrouillée ne peut
  -- pas être contourné par l'appel direct de cette RPC.
  perform pg_advisory_xact_lock(hashtextextended(
    'horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  if exists(select 1 from public.encheck_planning_case_verrous v
    where v.enterprise_id=p_enterprise and v.employee_id=p_employee
      and v.jour between p_debut and p_fin) then
    raise exception 'Une date est verrouillée au Planning : déverrouillez-la explicitement avant l’établissement.' using errcode='55000';
  end if;
  if exists(select 1 from public.encheck_planning_paie_periode_verrous l
    where l.enterprise_id=p_enterprise and l.employee_id=p_employee
      and l.period_start<=p_fin and l.period_end>=p_debut
      and (l.period_start<>p_debut or l.period_end<>p_fin)) then
    raise exception 'Un verrou Paie chevauche la période sans lui correspondre exactement.' using errcode='55000';
  end if;
  return public.encheck_paie_bulletin_etablir_pret_candidat_v1(p_enterprise,p_employee,p_debut,p_fin,p_photographie);
end $$;
revoke all on function public.encheck_paie_bulletin_etablir_pret_candidat_v2(uuid,uuid,date,date,jsonb,boolean) from public,anon,authenticated;
commit;
