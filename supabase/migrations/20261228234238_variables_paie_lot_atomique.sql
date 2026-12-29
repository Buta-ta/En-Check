-- Migration appliquée en production sous la version 20261228234238.
-- Les tests intégrés avec sessions et MFA réelles restent à réaliser.
-- Ce rôle n'est membre d'aucun rôle applicatif et ne peut pas se connecter.
-- Refuser une base dont les protections de lignes ne sont pas activées :
-- les politiques du rôle technique ne doivent jamais devenir inopérantes.
do $verifier_rls$
declare t text;
begin
  foreach t in array array['employees','payroll_imports','payroll_import_rows','payroll_bonuses','payroll_deductions'] loop
    if not exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=t and c.relkind in ('r','p') and c.relrowsecurity) then
      raise exception 'RLS absente sur % : audit requis.', t;
    end if;
  end loop;
end $verifier_rls$;
create role encheck_variables_executor nologin noinherit nobypassrls;
create schema encheck_variables_prive;
revoke all on schema encheck_variables_prive from public, anon, authenticated;
grant usage on schema encheck_variables_prive to encheck_variables_executor;
create table encheck_variables_prive.lots (
  id uuid primary key, enterprise_id uuid not null, period_start date not null,
  period_end date not null, file_name text not null, raw_data jsonb not null,
  imported_by uuid not null, created_at timestamptz not null default now()
);
create index encheck_variables_lots_periode on encheck_variables_prive.lots (enterprise_id,period_start,period_end);
revoke all on encheck_variables_prive.lots from public, anon, authenticated;
grant select, insert on encheck_variables_prive.lots to encheck_variables_executor;
grant usage on schema public to encheck_variables_executor;
grant execute on function public.current_admin_id(), public.encheck_admin_channel_allowed(),
  public.encheck_mfa_access_allowed(), public.admin_has_access_to_enterprise(uuid),
  public.encheck_custom_row_allowed(text,text,jsonb) to encheck_variables_executor;
grant select on public.employees, public.payroll_imports, public.payroll_import_rows,
  public.payroll_bonuses, public.payroll_deductions to encheck_variables_executor;
grant insert on public.payroll_bonuses, public.payroll_deductions to encheck_variables_executor;
-- PostgreSQL demande UPDATE pour LOCK TABLE ... SHARE. Une politique restrictive
-- interdit expressément toute mise à jour, même avec une politique historique ALL.
grant update on public.payroll_imports, public.payroll_import_rows to encheck_variables_executor;
create policy variables_imports_update_interdit on public.payroll_imports as restrictive for update to encheck_variables_executor using (false) with check (false);
create policy variables_lignes_update_interdit on public.payroll_import_rows as restrictive for update to encheck_variables_executor using (false) with check (false);
-- Les politiques PUBLIC historiques s'ajoutent aux politiques permissives :
-- les gardes restrictives ci-dessous s'appliquent dans tous les cas.
create policy variables_select on public.employees for select to encheck_variables_executor using (true);
create policy variables_scope on public.employees as restrictive for all to encheck_variables_executor
  using (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id))
  with check (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id));
create policy variables_custom_read on public.employees as restrictive for select to encheck_variables_executor using (public.encheck_custom_row_allowed('employees','read',to_jsonb(employees.*)));
create policy variables_select on public.payroll_imports for select to encheck_variables_executor using (true);
create policy variables_scope on public.payroll_imports as restrictive for all to encheck_variables_executor
  using (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id))
  with check (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id));
create policy variables_select on public.payroll_import_rows for select to encheck_variables_executor using (true);
create policy variables_scope on public.payroll_import_rows as restrictive for all to encheck_variables_executor
  using (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id))
  with check (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id));
create policy variables_select on public.payroll_bonuses for select to encheck_variables_executor using (true);
create policy variables_scope on public.payroll_bonuses as restrictive for all to encheck_variables_executor
  using (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id))
  with check (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id));
create policy variables_custom_read on public.payroll_bonuses as restrictive for select to encheck_variables_executor using (public.encheck_custom_row_allowed('payroll_bonuses','read',to_jsonb(payroll_bonuses.*)));
create policy variables_insert on public.payroll_bonuses for insert to encheck_variables_executor with check (true);
create policy variables_custom_create on public.payroll_bonuses as restrictive for insert to encheck_variables_executor with check (public.encheck_custom_row_allowed('payroll_bonuses','create',to_jsonb(payroll_bonuses.*)));
create policy variables_select on public.payroll_deductions for select to encheck_variables_executor using (true);
create policy variables_scope on public.payroll_deductions as restrictive for all to encheck_variables_executor
  using (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id))
  with check (public.current_admin_id() is not null and public.encheck_admin_channel_allowed() and public.encheck_mfa_access_allowed() and public.admin_has_access_to_enterprise(enterprise_id));
create policy variables_custom_read on public.payroll_deductions as restrictive for select to encheck_variables_executor using (public.encheck_custom_row_allowed('payroll_deductions','read',to_jsonb(payroll_deductions.*)));
create policy variables_insert on public.payroll_deductions for insert to encheck_variables_executor with check (true);
create policy variables_custom_create on public.payroll_deductions as restrictive for insert to encheck_variables_executor with check (public.encheck_custom_row_allowed('payroll_deductions','create',to_jsonb(payroll_deductions.*)));

-- Garde des anciens clients : les deux écritures historiques peuvent être
-- séparées par un commit. Un verrou seulement pendant le lot ne suffit pas.
-- Ce rôle n'a ni connexion ni écriture sur les tables applicatives. Ses
-- fonctions, non appelables directement, ne renvoient que des refus génériques.
create role encheck_variables_guard nologin noinherit nobypassrls;
grant usage on schema public, encheck_variables_prive to encheck_variables_guard;
grant select (id,enterprise_id,period_start,period_end) on public.payroll_imports to encheck_variables_guard;
grant select (payroll_import_id,enterprise_id,employee_id,is_valid) on public.payroll_import_rows to encheck_variables_guard;
grant select (enterprise_id,period_start,period_end,raw_data) on encheck_variables_prive.lots to encheck_variables_guard;
create policy variables_guard_select on public.payroll_imports for select to encheck_variables_guard using (true);
create policy variables_guard_select on public.payroll_import_rows for select to encheck_variables_guard using (true);

create function encheck_variables_prive.verifier_ancien_import(p_ent uuid,p_emp uuid,p_debut date,p_fin date)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if p_ent is null or p_emp is null or p_debut is null or p_fin is null or p_debut>p_fin
    or current_setting('transaction_isolation') <> 'read committed'
    or current_setting('session_replication_role') <> 'origin' then
    raise exception 'Une vérification préalable est nécessaire avant cet ajout.' using errcode='55000';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('horaire-exception:'||p_ent::text||':'||p_emp::text,0)) then
    raise exception 'Une autre opération de paie est en cours : relisez et réessayez.' using errcode='55000';
  end if;
  if exists (select 1 from encheck_variables_prive.lots l
    where l.enterprise_id=p_ent and l.period_start=p_debut and l.period_end=p_fin
      and exists (select 1 from jsonb_array_elements(l.raw_data->'lignes') x where (x->>'employee_id')::uuid=p_emp)) then
    raise exception 'Une vérification préalable est nécessaire avant cet ajout.' using errcode='55000';
  end if;
end $$;
create function encheck_variables_prive.garder_ligne_ancien_import()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ent uuid; v_debut date; v_fin date;
begin
  -- Une ligne sans salarié n'entre pas dans son calcul ; préserver notamment
  -- le ON DELETE SET NULL historique sur la fiche salarié.
  if new.is_valid is not true or new.employee_id is null then return new; end if;
  if new.payroll_import_id is null or not pg_try_advisory_xact_lock(hashtextextended('variables-import:'||new.payroll_import_id::text,0)) then
    raise exception 'Une autre opération de paie est en cours : relisez et réessayez.' using errcode='55000';
  end if;
  select enterprise_id,period_start,period_end into v_ent,v_debut,v_fin
    from public.payroll_imports where id=new.payroll_import_id;
  if v_ent is null or new.enterprise_id is distinct from v_ent then
    raise exception 'Une vérification préalable est nécessaire avant cet ajout.' using errcode='55000';
  end if;
  perform encheck_variables_prive.verifier_ancien_import(v_ent,new.employee_id,v_debut,v_fin);
  return new;
end $$;
create function encheck_variables_prive.garder_periode_ancien_import()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_row record;
begin
  if new.enterprise_id is not distinct from old.enterprise_id and new.period_start is not distinct from old.period_start and new.period_end is not distinct from old.period_end then return new; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('variables-import:'||old.id::text,0)) then
    raise exception 'Une autre opération de paie est en cours : relisez et réessayez.' using errcode='55000';
  end if;
  for v_row in select distinct enterprise_id,employee_id from public.payroll_import_rows where payroll_import_id=old.id and is_valid is true and employee_id is not null order by 1,2 loop
    if v_row.enterprise_id is distinct from new.enterprise_id then
      raise exception 'Une vérification préalable est nécessaire avant cet ajout.' using errcode='55000';
    end if;
    perform encheck_variables_prive.verifier_ancien_import(new.enterprise_id,v_row.employee_id,new.period_start,new.period_end);
  end loop;
  return new;
end $$;
revoke all on function encheck_variables_prive.verifier_ancien_import(uuid,uuid,date,date), encheck_variables_prive.garder_ligne_ancien_import(), encheck_variables_prive.garder_periode_ancien_import() from public, anon, authenticated;
do $guard_set$ begin execute format('grant encheck_variables_guard to %I with set true',current_user); end $guard_set$;
grant create on schema encheck_variables_prive to encheck_variables_guard;
alter function encheck_variables_prive.verifier_ancien_import(uuid,uuid,date,date) owner to encheck_variables_guard;
alter function encheck_variables_prive.garder_ligne_ancien_import() owner to encheck_variables_guard;
alter function encheck_variables_prive.garder_periode_ancien_import() owner to encheck_variables_guard;
revoke create on schema encheck_variables_prive from encheck_variables_guard;
do $guard_unset$ begin execute format('grant encheck_variables_guard to %I with set false',current_user); end $guard_unset$;
create trigger encheck_variables_garde_ligne before insert or update on public.payroll_import_rows for each row execute function encheck_variables_prive.garder_ligne_ancien_import();
create trigger encheck_variables_garde_periode before update of enterprise_id,period_start,period_end on public.payroll_imports for each row execute function encheck_variables_prive.garder_periode_ancien_import();

create or replace function public.encheck_variables_paie_ajouter(
  p_entreprise uuid, p_debut date, p_fin date, p_requete uuid,
  p_source text, p_lignes jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_admin uuid; v_precedente encheck_variables_prive.lots%rowtype;
  v_ligne jsonb; v_emp uuid; v_nature text; v_nom text; v_montant numeric;
  v_data jsonb; v_ordinal integer := 0; v_id uuid;
begin
  v_admin := public.current_admin_id();
  if v_admin is null or p_entreprise is null
    or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true
    or public.admin_has_access_to_enterprise(p_entreprise) is not true then
    raise exception 'Accès paie non autorisé.' using errcode = '42501';
  end if;
  if p_requete is null or p_debut is null or p_fin is null or not isfinite(p_debut) or not isfinite(p_fin) or p_debut > p_fin
    or p_source is null or length(p_source) > 200
    or jsonb_typeof(p_lignes) is distinct from 'array'
    or octet_length(p_lignes::text) > 1048576 then
    raise exception 'Lot de variables invalide.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lignes) < 1 or jsonb_array_length(p_lignes) > 2000 then
    raise exception 'Le lot doit contenir de 1 à 2000 éléments.' using errcode = '22023';
  end if;
  v_data := jsonb_build_object('type', 'variables_paie_v1', 'lignes', p_lignes);
  -- La même clé ne peut être exécutée simultanément ; aucune attente ne
  -- prend place sous un verrou de table détenu par une autre transaction.
  if not pg_try_advisory_xact_lock(hashtextextended('variables-lot:'||p_requete::text,0)) then
    raise exception 'Une autre opération de paie est en cours : relisez et réessayez.' using errcode = '55000';
  end if;
  for v_ligne in select value from jsonb_array_elements(p_lignes) loop
    if jsonb_typeof(v_ligne) is distinct from 'object'
      or (v_ligne - array['employee_id','nature','nom','montant']) <> '{}'::jsonb
      or jsonb_typeof(v_ligne->'montant') is distinct from 'number' then
      raise exception 'Élément de paie invalide.' using errcode = '22023';
    end if;
    begin
      v_emp := (v_ligne->>'employee_id')::uuid;
      v_montant := (v_ligne->>'montant')::numeric;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Salarié ou montant invalide.' using errcode = '22023';
    end;
    v_nom := btrim(v_ligne->>'nom'); v_nature := v_ligne->>'nature';
    if v_emp is null or v_nature not in ('gain','retenue') or v_nature is null
      or v_nom is null or length(v_nom) < 1 or length(v_nom) > 100
      or v_nom ~ '[[:cntrl:]]' or v_montant is null or v_montant <= 0 or v_montant > 999999999999.99 or v_montant <> round(v_montant, 2) then
      raise exception 'Nature, libellé ou montant invalide.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.employees e where e.id = v_emp and e.enterprise_id = p_entreprise and e.is_active is true) then
      raise exception 'Un salarié est inaccessible ou inactif.' using errcode = '42501';
    end if;
    -- Le contrôle de lecture est indispensable avant le contrôle de doublon :
    -- une RLS qui masque une prime existante ne doit pas autoriser un doublon.
    if public.encheck_custom_row_allowed(case when v_nature='gain' then 'payroll_bonuses' else 'payroll_deductions' end,
      'read', jsonb_build_object('enterprise_id',p_entreprise,'employee_id',v_emp)) is not true
      or public.encheck_custom_row_allowed(case when v_nature='gain' then 'payroll_bonuses' else 'payroll_deductions' end,
      'create', jsonb_build_object('enterprise_id',p_entreprise,'employee_id',v_emp)) is not true then
      raise exception 'Accès paie non autorisé.' using errcode = '42501';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(p_lignes) x
    group by (x->>'employee_id')::uuid, x->>'nature', lower(btrim(x->>'nom')) having count(*) > 1) then
    raise exception 'Le lot contient des éléments répétés.' using errcode = '23505';
  end if;
  select * into v_precedente from encheck_variables_prive.lots where id = p_requete;
  if found then
    if v_precedente.enterprise_id is distinct from p_entreprise
      or v_precedente.period_start is distinct from p_debut
      or v_precedente.period_end is distinct from p_fin
      or v_precedente.imported_by is distinct from v_admin
      or v_precedente.file_name is distinct from p_source
      or v_precedente.raw_data is distinct from v_data then
      raise exception 'Cette clé correspond à une autre opération.' using errcode = '22023';
    end if;
    return jsonb_build_object('id', p_requete, 'rejeu', true);
  end if;
  -- SHARE bloque les anciens auteurs mais est compatible avec les autres lots.
  lock table public.payroll_imports, public.payroll_import_rows in share mode;
  -- Même clé que le trigger des éléments et l'établissement. Un refus
  -- immédiat évite un interblocage si un autre parcours a pris ses verrous
  -- dans un ordre différent ; aucune ligne ni trace n'est encore écrite.
  for v_emp in select distinct (value->>'employee_id')::uuid
    from jsonb_array_elements(p_lignes) order by 1 loop
    if not pg_try_advisory_xact_lock(hashtextextended('horaire-exception:'||p_entreprise::text||':'||v_emp::text,0)) then
      raise exception 'Une autre opération de paie est en cours : relisez et réessayez.' using errcode = '55000';
    end if;
  end loop;
  -- Contrôler seulement après acquisition des verrous de tous les salariés.
  for v_ligne in select value from jsonb_array_elements(p_lignes) loop
    v_emp := (v_ligne->>'employee_id')::uuid;
    v_nature := v_ligne->>'nature'; v_nom := btrim(v_ligne->>'nom');
    if exists (select 1 from public.payroll_import_rows r join public.payroll_imports i on i.id = r.payroll_import_id
      where r.enterprise_id = p_entreprise and r.employee_id = v_emp and r.is_valid is true
      and i.enterprise_id = p_entreprise and i.period_start = p_debut and i.period_end = p_fin) then
      raise exception 'Une vérification préalable est nécessaire avant cet ajout.' using errcode = '23505';
    end if;
    if (v_nature = 'gain' and exists (select 1 from public.payroll_bonuses b where b.enterprise_id=p_entreprise and b.employee_id=v_emp and b.period_start=p_debut and b.period_end=p_fin and lower(btrim(b.name))=lower(v_nom)))
      or (v_nature = 'retenue' and exists (select 1 from public.payroll_deductions d where d.enterprise_id=p_entreprise and d.employee_id=v_emp and d.period_start=p_debut and d.period_end=p_fin and lower(btrim(d.name))=lower(v_nom))) then
      raise exception 'Un élément de même nom existe déjà pour ce salarié et cette période.' using errcode = '23505';
    end if;
  end loop;
  insert into encheck_variables_prive.lots(id,enterprise_id,period_start,period_end,file_name,raw_data,imported_by)
  values (p_requete,p_entreprise,p_debut,p_fin,p_source,v_data,v_admin);
  for v_ligne in select value from jsonb_array_elements(p_lignes) loop
    v_ordinal := v_ordinal + 1; v_emp := (v_ligne->>'employee_id')::uuid;
    v_nom := btrim(v_ligne->>'nom'); v_montant := (v_ligne->>'montant')::numeric;
    v_id := gen_random_uuid();
    if v_ligne->>'nature' = 'gain' then
      insert into public.payroll_bonuses(id,enterprise_id,employee_id,period_start,period_end,code,name,amount,is_taxable,is_subject_to_contributions,reason,created_by)
      values(v_id,p_entreprise,v_emp,p_debut,p_fin,'var_' || p_requete::text || '_' || v_ordinal,v_nom,v_montant,true,true,'Lot variables ' || p_requete::text,v_admin);
    else
      insert into public.payroll_deductions(id,enterprise_id,employee_id,period_start,period_end,code,name,amount,reason,created_by)
      values(v_id,p_entreprise,v_emp,p_debut,p_fin,'var_' || p_requete::text || '_' || v_ordinal,v_nom,v_montant,'Lot variables ' || p_requete::text,v_admin);
    end if;
  end loop;
  return jsonb_build_object('id', p_requete, 'rejeu', false);
end $$;
-- Un créateur de rôle non superutilisateur reçoit ADMIN mais pas SET sous
-- PostgreSQL 17 ; activer SET uniquement le temps du changement de propriétaire.
do $set_role$ begin
  execute format('grant encheck_variables_executor to %I with set true', current_user);
end $set_role$;
grant create on schema public to encheck_variables_executor;
alter function public.encheck_variables_paie_ajouter(uuid,date,date,uuid,text,jsonb) owner to encheck_variables_executor;
revoke create on schema public from encheck_variables_executor;
do $unset_role$ begin
  execute format('grant encheck_variables_executor to %I with set false', current_user);
end $unset_role$;
revoke all on function public.encheck_variables_paie_ajouter(uuid,date,date,uuid,text,jsonb) from public, anon;
grant execute on function public.encheck_variables_paie_ajouter(uuid,date,date,uuid,text,jsonb) to authenticated;
