-- BROUILLON NON DÉPLOYABLE. Ces déclencheurs ne remplacent pas le chargeur
-- d'instantané ni le worker. Ils ne créent jamais de périodes historiques.
-- Prérequis : tous les objets listés ci-dessous doivent être audités ; les
-- tables de taux et d'actes ne sont pas actuellement présentes en production.
begin;
do $$
declare v_table text;
begin
  foreach v_table in array array['enterprises','employees','attendances','employee_payroll_profiles',
    'payroll_settings','encheck_reglages_pointage','public_holidays','enterprise_holiday_overrides',
    'encheck_taux_heures_complementaires'] loop
    if to_regclass('public.' || v_table) is null then
      raise exception 'Source manquante : %', v_table;
    end if;
    if exists(select 1 from pg_trigger where tgrelid=to_regclass('public.' || v_table)
              and tgname='encheck_heures_source_modifiee' and not tgisinternal) then
      raise exception 'Déclencheur existant : %', v_table;
    end if;
  end loop;
end;
$$;

-- Les anciennes périodes ne sont pas créées par les mutations. Celles qui
-- existent déjà sont toutes invalidées : une correction tardive peut toucher
-- une période antérieure. Une source globale invalide toutes les entreprises.
create function public.encheck_heures_source_modifiee()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_ancien uuid; v_nouveau uuid; v_global boolean := false;
  v_old jsonb; v_new jsonb;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  if tg_table_name = 'enterprises' then
    v_ancien := nullif(v_old->>'id','')::uuid;
    v_nouveau := nullif(v_new->>'id','')::uuid;
  else
    if tg_op <> 'INSERT' then
      v_ancien := nullif(v_old->>'enterprise_id','')::uuid;
      if v_ancien is null then v_global := true; end if;
    end if;
    if tg_op <> 'DELETE' then
      v_nouveau := nullif(v_new->>'enterprise_id','')::uuid;
      if v_nouveau is null then v_global := true; end if;
    end if;
  end if;
  update public.encheck_notifications_heures_file f
    set revision = f.revision + 1, statut = 'attente', jeton = null, bail_jusqua = null,
        prochaine_tentative = clock_timestamp(), tentatives = 0, dernier_motif = null
    where v_global or f.enterprise_id = v_ancien or f.enterprise_id = v_nouveau;
  return null;
end;
$$;
revoke all on function public.encheck_heures_source_modifiee() from public, anon, authenticated;

do $$
declare v_table text;
begin
  foreach v_table in array array['enterprises','employees','attendances','employee_payroll_profiles',
    'payroll_settings','encheck_reglages_pointage','public_holidays','enterprise_holiday_overrides',
    'encheck_taux_heures_complementaires'] loop
    execute format('create trigger encheck_heures_source_modifiee after insert or update or delete on public.%I for each row execute function public.encheck_heures_source_modifiee()', v_table);
  end loop;
end;
$$;

-- À appeler depuis un ordonnanceur sécurisé au moins toutes les 5 minutes.
-- Il prépare le mois local courant uniquement et redemande un contrôle frais
-- après 5 min. Une panne de l'ordonnanceur finit donc par fermer la lecture.
create function public.encheck_heures_planifier()
returns integer language plpgsql security definer set search_path = pg_catalog, public as $$
declare e record; v_periode date; v_nombre integer := 0; v_resultat integer;
begin
  for e in select id, timezone from public.enterprises where is_active is true loop
    if e.timezone is null or btrim(e.timezone) = '' then continue; end if;
    begin
      v_periode := date_trunc('month', clock_timestamp() at time zone e.timezone)::date;
    exception when invalid_parameter_value then
      continue;
    end;
    insert into public.encheck_notifications_heures_file(enterprise_id, periode)
      values(e.id, v_periode) on conflict (enterprise_id, periode) do nothing;
    get diagnostics v_resultat = row_count;
    v_nombre := v_nombre + v_resultat;
    update public.encheck_notifications_heures_file f
      set revision = f.revision + 1, statut = 'attente', jeton = null, bail_jusqua = null,
          prochaine_tentative = clock_timestamp(), tentatives = 0, dernier_motif = null
      where f.enterprise_id = e.id and f.periode = v_periode and f.statut = 'termine'
        and (f.dernier_succes is null or f.dernier_succes <= clock_timestamp() - interval '5 minutes');
    get diagnostics v_resultat = row_count;
    v_nombre := v_nombre + v_resultat;
  end loop;
  return v_nombre;
end;
$$;
revoke all on function public.encheck_heures_planifier() from public, anon, authenticated;
grant execute on function public.encheck_heures_planifier() to service_role;
commit;
