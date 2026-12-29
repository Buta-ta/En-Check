-- CANDIDAT LOCAL UNIQUEMENT : ne pas appliquer en production.
-- Le calcul, la lecture exhaustive sous droits, les historiques, les anciens
-- imports et les flux de remise ne sont pas encore raccordés ni vérifiés.
create table encheck_variables_prive.corrections_lots_candidat (
  id uuid primary key, enterprise_id uuid not null, period_start date not null,
  period_end date not null, source text not null, lignes jsonb not null,
  imported_by uuid not null, created_at timestamptz not null default now()
);
create table encheck_variables_prive.corrections_temps_candidat (
  id uuid primary key default gen_random_uuid(), lot_id uuid not null references encheck_variables_prive.corrections_lots_candidat(id),
  enterprise_id uuid not null, employee_id uuid not null, period_start date not null, period_end date not null,
  nature text not null check (nature in ('absence','heures_supplementaires')),
  action text not null check (action in ('remplacement','ajustement')),
  base numeric(14,2) not null check (base >= 0), quantite numeric(14,2) not null,
  lundi date, palier text, motif text not null, created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint corrections_temps_candidat_unique unique nulls not distinct (enterprise_id,employee_id,period_start,period_end,nature,lundi,palier)
);
revoke all on encheck_variables_prive.corrections_lots_candidat, encheck_variables_prive.corrections_temps_candidat from public, anon, authenticated;
grant select,insert on encheck_variables_prive.corrections_lots_candidat, encheck_variables_prive.corrections_temps_candidat to encheck_variables_executor;
grant select on encheck_variables_prive.corrections_temps_candidat to encheck_variables_guard;
-- Les anciens imports ne doivent pas être ajoutés après une correction temps.
-- La fonction garde son propriétaire, ses droits et ses vérifications existants.
create or replace function encheck_variables_prive.verifier_ancien_import(p_ent uuid,p_emp uuid,p_debut date,p_fin date)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if p_ent is null or p_emp is null or p_debut is null or p_fin is null or p_debut>p_fin
    or current_setting('transaction_isolation') <> 'read committed' or current_setting('session_replication_role') <> 'origin' then
    raise exception 'Une vérification préalable est nécessaire avant cet ajout.' using errcode='55000';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('horaire-exception:'||p_ent::text||':'||p_emp::text,0)) then
    raise exception 'Une autre opération de paie est en cours : relisez et réessayez.' using errcode='55000';
  end if;
  if exists (select 1 from encheck_variables_prive.lots l where l.enterprise_id=p_ent and l.period_start=p_debut and l.period_end=p_fin
    and exists(select 1 from jsonb_array_elements(l.raw_data->'lignes') x where (x->>'employee_id')::uuid=p_emp))
    or exists(select 1 from encheck_variables_prive.corrections_temps_candidat c where c.enterprise_id=p_ent and c.employee_id=p_emp and c.period_start<=p_fin and c.period_end>=p_debut) then
    raise exception 'Une vérification préalable est nécessaire avant cet ajout.' using errcode='55000';
  end if;
end $$;
-- Ce trigger existant utilise le même verrou que la remise, refuse les
-- périodes protégées et incrémente la révision, dans la même transaction.
create trigger corrections_temps_candidat_protection before insert on encheck_variables_prive.corrections_temps_candidat
  for each row execute function public.encheck_paie_elements_maj_revision();

create function public.encheck_corrections_temps_ajouter_candidat(
  p_entreprise uuid, p_debut date, p_fin date, p_requete uuid, p_source text, p_lignes jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid; v_old encheck_variables_prive.corrections_lots_candidat%rowtype;
  v_ligne jsonb; v_emp uuid; v_nature text; v_action text; v_base numeric; v_quantite numeric;
  v_lundi date; v_palier text; v_motif text; v_table text;
begin
  v_admin:=public.current_admin_id();
  if v_admin is null or p_entreprise is null or public.encheck_admin_channel_allowed() is not true
     or public.encheck_mfa_access_allowed() is not true or public.admin_has_access_to_enterprise(p_entreprise) is not true then
    raise exception 'Accès paie non autorisé.' using errcode='42501';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' or current_setting('session_replication_role') <> 'origin'
    or p_requete is null or p_debut is null or p_fin is null or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or p_source is null or length(btrim(p_source))=0 or length(p_source)>200 or p_source ~ '[[:cntrl:]]'
    or jsonb_typeof(p_lignes) is distinct from 'array' or octet_length(p_lignes::text)>1048576 then
    raise exception 'Lot invalide.' using errcode='22023';
  end if;
  if jsonb_array_length(p_lignes)<1 or jsonb_array_length(p_lignes)>2000 then raise exception 'Taille de lot invalide.' using errcode='22023'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('corrections-temps-lot:'||p_requete::text,0)) then
    raise exception 'Une opération est en cours. Réessayez.' using errcode='55000';
  end if;
  for v_ligne in select value from jsonb_array_elements(p_lignes) loop
    if jsonb_typeof(v_ligne) is distinct from 'object'
      or (v_ligne - array['employee_id','nature','action','base','quantite','lundi','palier','motif']) <> '{}'::jsonb
      or jsonb_typeof(v_ligne->'base') is distinct from 'number' or jsonb_typeof(v_ligne->'quantite') is distinct from 'number'
      or jsonb_typeof(v_ligne->'employee_id') is distinct from 'string'
      or jsonb_typeof(v_ligne->'nature') is distinct from 'string'
      or jsonb_typeof(v_ligne->'action') is distinct from 'string'
      or jsonb_typeof(v_ligne->'motif') is distinct from 'string' then
      raise exception 'Ligne invalide.' using errcode='22023';
    end if;
    begin
      v_emp:=(v_ligne->>'employee_id')::uuid; v_base:=(v_ligne->>'base')::numeric; v_quantite:=(v_ligne->>'quantite')::numeric;
      v_lundi:=nullif(v_ligne->>'lundi','')::date;
    exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow then
      raise exception 'Ligne invalide.' using errcode='22023';
    end;
    v_nature:=v_ligne->>'nature'; v_action:=v_ligne->>'action'; v_palier:=v_ligne->>'palier'; v_motif:=btrim(v_ligne->>'motif');
    if v_emp is null or v_nature not in ('absence','heures_supplementaires') or v_action not in ('remplacement','ajustement')
      or v_base<0 or v_base>999999999999.99 or abs(v_quantite)>999999999999.99
      or v_base<>round(v_base,2) or v_quantite<>round(v_quantite,2)
      or (v_action='remplacement' and v_quantite<0) or (v_action='ajustement' and (v_base+v_quantite<0 or v_base+v_quantite>999999999999.99))
      or v_motif='' or length(v_motif)>500 or v_motif ~ '[[:cntrl:]]' then
      raise exception 'Correction invalide.' using errcode='22023';
    end if;
    if v_nature='absence' and (v_lundi is not null or v_palier is not null) then raise exception 'Correction invalide.' using errcode='22023'; end if;
    if v_nature='heures_supplementaires' and (v_lundi is null or not isfinite(v_lundi) or extract(isodow from v_lundi)<>1
      or v_lundi<p_debut or v_lundi+6>p_fin or v_palier is null or v_palier not in ('palier1','palier2')
      or v_base<>trunc(v_base) or v_quantite<>trunc(v_quantite)) then
      raise exception 'Heures, semaine ou palier invalides.' using errcode='22023';
    end if;
    if not exists (select 1 from public.employees e where e.id=v_emp and e.enterprise_id=p_entreprise and e.is_active is true) then raise exception 'Salarié inaccessible ou inactif.' using errcode='42501'; end if;
    v_table:=case when v_nature='absence' then 'payroll_deductions' else 'payroll_bonuses' end;
    if public.encheck_custom_row_allowed(v_table,'read',jsonb_build_object('enterprise_id',p_entreprise,'employee_id',v_emp)) is not true
      or public.encheck_custom_row_allowed(v_table,'create',jsonb_build_object('enterprise_id',p_entreprise,'employee_id',v_emp)) is not true then
      raise exception 'Accès paie non autorisé.' using errcode='42501';
    end if;
  end loop;
  select * into v_old from encheck_variables_prive.corrections_lots_candidat where id=p_requete;
  if found then
    if v_old.enterprise_id is distinct from p_entreprise or v_old.period_start is distinct from p_debut or v_old.period_end is distinct from p_fin
      or v_old.source is distinct from p_source or v_old.lignes is distinct from p_lignes or v_old.imported_by is distinct from v_admin then
      raise exception 'Cette clé correspond à une autre opération.' using errcode='22023';
    end if;
    return jsonb_build_object('id',p_requete,'rejeu',true);
  end if;
  -- Même ordre que la RPC monétaire et ses gardes d'anciens imports.
  lock table public.payroll_imports, public.payroll_import_rows in share mode;
  for v_emp in select distinct (value->>'employee_id')::uuid from jsonb_array_elements(p_lignes) order by 1 loop
    if not pg_try_advisory_xact_lock(hashtextextended('horaire-exception:'||p_entreprise::text||':'||v_emp::text,0)) then
      raise exception 'Une opération est en cours. Réessayez.' using errcode='55000';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(p_lignes) x join public.payroll_import_rows r
      on r.enterprise_id=p_entreprise and r.employee_id=(x->>'employee_id')::uuid and r.is_valid is true
    join public.payroll_imports i on i.id=r.payroll_import_id and i.enterprise_id=p_entreprise
      and i.period_start<=p_fin and i.period_end>=p_debut) then
    raise exception 'Une vérification préalable est nécessaire avant cet ajout.' using errcode='23505';
  end if;
  -- Sous le verrou salarié, refuser aussi les doublons sur périodes
  -- chevauchantes, pas seulement les égalités de dates exactes.
  if exists (
    select 1 from jsonb_array_elements(p_lignes) x join encheck_variables_prive.corrections_temps_candidat c
      on c.enterprise_id=p_entreprise and c.employee_id=(x->>'employee_id')::uuid
      and c.period_start<=p_fin and c.period_end>=p_debut
      and ((c.period_start,c.period_end) is distinct from (p_debut,p_fin)
        or (c.nature=x->>'nature' and c.lundi is not distinct from nullif(x->>'lundi','')::date and c.palier is not distinct from x->>'palier'))
  ) then raise exception 'Une vérification préalable est nécessaire avant cet ajout.' using errcode='23505'; end if;
  insert into encheck_variables_prive.corrections_lots_candidat values(p_requete,p_entreprise,p_debut,p_fin,p_source,p_lignes,v_admin,now());
  for v_ligne in select value from jsonb_array_elements(p_lignes) loop
    insert into encheck_variables_prive.corrections_temps_candidat(lot_id,enterprise_id,employee_id,period_start,period_end,nature,action,base,quantite,lundi,palier,motif,created_by)
    values(p_requete,p_entreprise,(v_ligne->>'employee_id')::uuid,p_debut,p_fin,v_ligne->>'nature',v_ligne->>'action',
      (v_ligne->>'base')::numeric,(v_ligne->>'quantite')::numeric,nullif(v_ligne->>'lundi','')::date,v_ligne->>'palier',btrim(v_ligne->>'motif'),v_admin);
  end loop;
  return jsonb_build_object('id',p_requete,'rejeu',false);
end $$;
revoke all on function public.encheck_corrections_temps_ajouter_candidat(uuid,date,date,uuid,text,jsonb) from public,anon,authenticated;
do $role$ begin execute format('grant encheck_variables_executor to %I with set true',current_user); end $role$;
grant create on schema public to encheck_variables_executor;
alter function public.encheck_corrections_temps_ajouter_candidat(uuid,date,date,uuid,text,jsonb) owner to encheck_variables_executor;
revoke create on schema public from encheck_variables_executor;
do $role$ begin execute format('grant encheck_variables_executor to %I with set false',current_user); end $role$;
grant execute on function public.encheck_corrections_temps_ajouter_candidat(uuid,date,date,uuid,text,jsonb) to authenticated;
