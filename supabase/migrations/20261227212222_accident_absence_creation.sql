-- La confirmation crée l'absence et son lien dans une seule transaction.
-- SECURITY INVOKER : les droits et politiques des deux registres s'appliquent.
create or replace function public.encheck_creer_absence_accident(
  p_accident uuid, p_debut date, p_fin date, p_motif text, p_statut text,
  p_notes text, p_document_url text, p_compter_feries boolean
) returns uuid
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  v_accident public.work_accidents%rowtype;
  v_absence uuid;
begin
  if public.current_admin_id() is null then raise exception 'Accès administrateur requis'; end if;
  select * into v_accident from public.work_accidents where id = p_accident;
  if not found or not public.admin_has_access_to_enterprise(v_accident.enterprise_id) then
    raise exception 'Accident inaccessible';
  end if;
  if p_debut is null or p_fin is null or p_fin < p_debut then raise exception 'Dates invalides'; end if;
  if p_motif is null or p_motif = '' or p_statut is null or p_statut not in ('en_attente','approuve','refuse') then raise exception 'Motif ou statut invalide'; end if;
  -- Sérialiser les demandes pour le même accident, y compris une relance
  -- après réponse réseau perdue. Une prolongation à dates distinctes reste possible.
  perform pg_advisory_xact_lock(hashtextextended('accident-absence:' || p_accident::text, 0));
  if exists (
    select 1 from public.accident_absence_liens l
    join public.absences a on a.id = l.absence_id
    where l.accident_id = p_accident and a.start_date = p_debut and a.end_date = p_fin
  ) then
    raise exception 'Une absence liée à cet accident existe déjà pour ces dates. Relisez les absences avant de recommencer.' using errcode = '23505';
  end if;
  insert into public.absences (employee_id, enterprise_id, start_date, end_date, reason, status, notes, document_url, count_holidays_as_leave, created_by)
  values (v_accident.employee_id, v_accident.enterprise_id, p_debut, p_fin, p_motif, p_statut, p_notes, p_document_url, coalesce(p_compter_feries,false), public.current_admin_id())
  returning id into v_absence;
  insert into public.accident_absence_liens (absence_id, accident_id, employee_id, enterprise_id)
  values (v_absence, v_accident.id, v_accident.employee_id, v_accident.enterprise_id);
  return v_absence;
end $$;
revoke all on function public.encheck_creer_absence_accident(uuid,date,date,text,text,text,text,boolean) from public, anon;
grant execute on function public.encheck_creer_absence_accident(uuid,date,date,text,text,text,text,boolean) to authenticated;
