-- Validation humaine tracée : n'active ni photographie ni export. Les décisions
-- sont des événements, pas des modifications des bulletins déjà remis.
-- Périmètre initial volontairement limité au super-administrateur ; la
-- délégation à d'autres rôles devra être validée séparément.
create table public.cnss_validations_tracees (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id),
  employee_id uuid not null references public.employees(id),
  bulletin_id uuid not null references public.employee_payslips(id),
  original_id uuid references public.employee_payslips(id),
  periode_debut date not null,
  periode_fin date not null,
  nature text not null check (nature in ('rectification', 'jours', 'heures', 'profil', 'gains')),
  numero_ordre bigint not null check (numero_ordre > 0),
  valeur numeric,
  valeur_texte text,
  valeur_gains jsonb,
  confirmation_employeur boolean not null default false,
  source text not null check (char_length(btrim(source)) between 5 and 500),
  bulletin_version integer,
  bulletin_brut numeric,
  bulletin_jours numeric,
  bulletin_heures numeric,
  bulletin_gains jsonb,
  bulletin_type text,
  bulletin_remise timestamptz not null,
  auteur_id uuid not null,
  cree_le timestamptz not null default now(),
  unique (enterprise_id, employee_id, periode_debut, periode_fin, nature, numero_ordre),
  check (periode_debut <= periode_fin),
  check (confirmation_employeur = (case nature when 'jours' then valeur is distinct from bulletin_jours when 'heures' then valeur is distinct from bulletin_heures when 'gains' then true else false end)),
  check ((nature = 'gains' and valeur_gains is not null and jsonb_typeof(valeur_gains) = 'array') or (nature <> 'gains' and valeur_gains is null)),
  check ((nature = 'gains' and valeur is null and valeur_texte is null)
      or (nature = 'rectification' and original_id is not null and valeur is null and valeur_texte is null)
      or (nature in ('jours', 'heures') and valeur is not null and valeur between 0 and 1000 and valeur_texte is null)
      or (nature = 'profil' and valeur is null and valeur_texte is not null and valeur_texte in ('monthly', 'hourly', 'daily')))
);

alter table public.cnss_validations_tracees enable row level security;
revoke all on public.cnss_validations_tracees from public, anon, authenticated;
grant select on public.cnss_validations_tracees to authenticated;
create policy cnss_validations_tracees_lecture on public.cnss_validations_tracees
  for select to authenticated using (
    public.current_admin_id() is not null and public.is_super_admin()
    and public.encheck_mfa_access_allowed() is true
    and public.admin_has_access_to_enterprise(enterprise_id)
  );

create function public.encheck_cnss_validation_immuable()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  raise exception 'Une validation CNSS enregistrée ne peut être modifiée ni supprimée';
end;
$$;
create trigger cnss_validations_tracees_immuables
before update or delete on public.cnss_validations_tracees
for each row execute function public.encheck_cnss_validation_immuable();

-- La qualification porte uniquement sur la liste CNSS, jamais sur le bulletin.
create function public.encheck_cnss_appliquer_qualifications_gains(p_gains jsonb, p_classes jsonb)
returns jsonb language plpgsql immutable set search_path = pg_catalog, public as $$
declare i integer; gain jsonb; classe jsonb; cat text; plage jsonb; debut date; fin date; resultat jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_gains) is distinct from 'array' or jsonb_typeof(p_classes) is distinct from 'array' then raise exception 'Classement des gains incomplet'; end if;
  if jsonb_array_length(p_gains) = 0 or jsonb_array_length(p_gains) <> jsonb_array_length(p_classes) then raise exception 'Classement des gains incomplet'; end if;
  for i in 0..jsonb_array_length(p_gains)-1 loop
    gain := p_gains->i; classe := p_classes->i; cat := classe->>'rubrique';
    if jsonb_typeof(gain) is distinct from 'object' or jsonb_typeof(gain->'amount') is distinct from 'number'
       or jsonb_typeof(classe) is distinct from 'object' or cat is null or cat not in ('brut','rappel','retraite','licenciement','autres') then raise exception 'Classement ou montant de gain invalide'; end if;
    if (gain->>'amount')::numeric < 0 then raise exception 'Gain négatif non traité'; end if;
    if cat = 'rappel' then
      if jsonb_typeof(classe->'periodes') is distinct from 'array' then raise exception 'Période de rappel requise'; end if;
      if jsonb_array_length(classe->'periodes') = 0 then raise exception 'Période de rappel requise'; end if;
      for plage in select value from jsonb_array_elements(classe->'periodes') loop
        if coalesce(plage->>'debut','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(plage->>'fin','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Période de rappel invalide'; end if;
        begin debut := (plage->>'debut')::date; fin := (plage->>'fin')::date;
        exception when invalid_datetime_format or datetime_field_overflow then raise exception 'Période de rappel invalide'; end;
        if debut > fin then raise exception 'Période de rappel invalide'; end if;
      end loop;
      gain := gain || jsonb_build_object('cnss_rubrique',cat,'cnss_periodes_rappel',classe->'periodes');
    else
      gain := (gain - 'cnss_periodes_rappel') || jsonb_build_object('cnss_rubrique',cat);
    end if;
    resultat := resultat || jsonb_build_array(gain);
  end loop;
  return resultat;
end;
$$;
revoke all on function public.encheck_cnss_appliquer_qualifications_gains(jsonb,jsonb) from public, anon, authenticated;

-- L'identité, la date et la photographie minimale du bulletin viennent du
-- serveur. Le navigateur ne peut ni les choisir ni écrire directement la table.
-- L'événement n'est pas une preuve d'exhaustivité et n'autorise pas l'export.
create function public.encheck_cnss_enregistrer_validation(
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
  if v_auteur is null or public.is_super_admin() is not true
     or public.encheck_mfa_access_allowed() is not true
     or public.admin_has_access_to_enterprise(p_entreprise) is not true then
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
revoke all on function public.encheck_cnss_enregistrer_validation(uuid, uuid, text, numeric, text, text, integer, numeric, numeric, numeric, jsonb, text, timestamptz, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.encheck_cnss_enregistrer_validation(uuid, uuid, text, numeric, text, text, integer, numeric, numeric, numeric, jsonb, text, timestamptz, boolean, jsonb) to authenticated;
