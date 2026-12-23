-- Délégation des validations CNSS aux administrateurs actifs de leur périmètre.
-- Les décisions restent immuables, vérifiées côté serveur et soumises au MFA.
begin;
create function public.encheck_cnss_validation_autorise(p_entreprise uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select public.current_admin_id() is not null
    and public.encheck_admin_channel_allowed() is true
    and public.encheck_mfa_access_allowed() is true
    and public.encheck_custom_role_id() is null
    and public.admin_has_access_to_enterprise(p_entreprise) is true
    and exists (select 1 from public.admins a where a.id = public.current_admin_id()
      and a.is_active is true and a.role in ('admin', 'super_admin'));
$$;
revoke all on function public.encheck_cnss_validation_autorise(uuid) from public, anon, authenticated;
grant execute on function public.encheck_cnss_validation_autorise(uuid) to authenticated;
drop policy cnss_validations_tracees_lecture on public.cnss_validations_tracees;
create policy cnss_validations_tracees_lecture on public.cnss_validations_tracees
  for select to authenticated using (public.encheck_cnss_validation_autorise(enterprise_id) is true);

create or replace function public.encheck_cnss_enregistrer_validation(
  p_entreprise uuid, p_bulletin uuid, p_nature text, p_valeur numeric, p_valeur_texte text, p_source text,
  p_version_attendue integer, p_brut_attendu numeric, p_jours_attendus numeric, p_heures_attendues numeric,
  p_gains_attendus jsonb, p_type_attendu text, p_remise_attendue timestamptz,
  p_confirmation_employeur boolean default false, p_gains_classes jsonb default null
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_auteur uuid;
  b public.employee_payslips%rowtype;
  o public.employee_payslips%rowtype;
  v_id uuid;
  v_numero bigint;
begin
  v_auteur := public.current_admin_id();
  if public.encheck_cnss_validation_autorise(p_entreprise) is not true then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_nature not in ('rectification', 'jours', 'heures', 'profil', 'gains') or p_nature is null
     or p_source is null or char_length(btrim(p_source)) not between 5 and 500 then
    raise exception 'Nature ou source invalide';
  end if;
  if (p_nature in ('rectification', 'profil', 'gains') and p_valeur is not null)
     or (p_nature in ('jours', 'heures') and (p_valeur is null or p_valeur < 0 or p_valeur > 1000))
     or (p_nature = 'profil' and (p_valeur_texte is null or p_valeur_texte not in ('monthly', 'hourly', 'daily')))
     or (p_nature <> 'profil' and p_valeur_texte is not null)
     or (p_nature <> 'gains' and p_gains_classes is not null) then
    raise exception 'Valeur ou quantité invalide';
  end if;
  select * into b from public.employee_payslips where id = p_bulletin for share;
  if not found or b.enterprise_id is distinct from p_entreprise
     or b.is_deleted is distinct from false or b.status is distinct from 'sent' or b.sent_at is null
     or b.period_start is null or b.period_end is null or b.period_end < b.period_start
     or b.employee_id is null or b.version is null or b.version < 1
     or b.version is distinct from p_version_attendue
     or b.gross_salary is distinct from p_brut_attendu
     or b.worked_days is distinct from p_jours_attendus
     or b.worked_hours is distinct from p_heures_attendues
     or b.details->'earnings' is distinct from p_gains_attendus
     or b.details#>>'{profile,salary_type}' is distinct from p_type_attendu
     or b.sent_at is distinct from p_remise_attendue then
    raise exception 'Bulletin inaccessible, non remis ou modifié ; rechargez la période';
  end if;
  if p_nature = 'gains' then
    perform public.encheck_cnss_appliquer_qualifications_gains(b.details->'earnings', p_gains_classes);
  end if;
  if p_confirmation_employeur is distinct from (case p_nature
      when 'jours' then p_valeur is distinct from b.worked_days
      when 'heures' then p_valeur is distinct from b.worked_hours
      when 'gains' then true else false end) then
    raise exception 'Confirmation de régularisation employeur requise ou incohérente';
  end if;
  if not exists (select 1 from public.employees e where e.id = b.employee_id and e.enterprise_id = b.enterprise_id)
     or public.encheck_custom_row_allowed('employee_payslips', 'read', to_jsonb(b)) is not true
     or public.encheck_custom_row_allowed('employee_payslips', 'update', to_jsonb(b)) is not true then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  -- Sérialise l'ordre des décisions pour ce salarié : la dernière validation
  -- ne dépend ni de l'horloge du navigateur ni de l'ordre des réponses réseau.
  perform 1 from public.employees e where e.id = b.employee_id and e.enterprise_id = b.enterprise_id for update;
  if not found then raise exception 'Salarié inaccessible'; end if;
  select coalesce(max(numero_ordre), 0) + 1 into v_numero
    from public.cnss_validations_tracees
    where enterprise_id = b.enterprise_id and employee_id = b.employee_id
      and periode_debut = b.period_start and periode_fin = b.period_end and nature = p_nature;
  if p_nature = 'rectification' then
    if b.is_rectification is distinct from true or b.original_payslip_id is null then
      raise exception 'Rectification sans original';
    end if;
    select * into o from public.employee_payslips where id = b.original_payslip_id for share;
    if not found or o.is_rectification is distinct from false or o.is_deleted is distinct from false
       or o.enterprise_id is distinct from b.enterprise_id or o.employee_id is distinct from b.employee_id
       or o.period_start is distinct from b.period_start or o.period_end is distinct from b.period_end
       or public.encheck_custom_row_allowed('employee_payslips', 'read', to_jsonb(o)) is not true then
      raise exception 'Original inaccessible ou incohérent';
    end if;
  end if;
  insert into public.cnss_validations_tracees (
    enterprise_id, employee_id, bulletin_id, original_id, periode_debut, periode_fin,
    nature, numero_ordre, valeur, valeur_texte, valeur_gains, confirmation_employeur, source, bulletin_version, bulletin_brut, bulletin_jours, bulletin_heures,
    bulletin_gains, bulletin_type, bulletin_remise, auteur_id
  ) values (
    b.enterprise_id, b.employee_id, b.id, case when p_nature = 'rectification' then o.id else null end,
    b.period_start, b.period_end, p_nature, v_numero, p_valeur, p_valeur_texte, p_gains_classes, p_confirmation_employeur, btrim(p_source),
    b.version, b.gross_salary, b.worked_days, b.worked_hours,
    b.details->'earnings', b.details#>>'{profile,salary_type}', b.sent_at, v_auteur
  ) returning id into v_id;
  return v_id;
end;
$$;
commit;
