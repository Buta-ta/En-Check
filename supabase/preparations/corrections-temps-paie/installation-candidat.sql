-- INSTALLATION CANDIDATE : NON VALIDÉE POUR LA PRODUCTION.
-- Exécuter en transaction uniquement après vérification des rôles et des parcours réels.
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

-- CANDIDAT LOCAL UNIQUEMENT ; à installer après candidat.sql.
-- Lecture exhaustive pour une liste explicite de salariés : refus plutôt que
-- retourner une liste partielle quand un droit ou une fiche est inaccessible.
create function public.encheck_corrections_temps_lire_candidat(p_entreprise uuid,p_debut date,p_fin date,p_employes uuid[])
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_emp uuid; v_result jsonb; v_conflit boolean;
begin
  if public.current_admin_id() is null or p_entreprise is null or public.encheck_admin_channel_allowed() is not true
    or public.encheck_mfa_access_allowed() is not true or public.admin_has_access_to_enterprise(p_entreprise) is not true then
    raise exception 'Accès paie non autorisé.' using errcode='42501';
  end if;
  if p_debut is null or p_fin is null or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or p_employes is null or cardinality(p_employes)<1 or cardinality(p_employes)>2000
    or array_position(p_employes,null) is not null
    or cardinality(p_employes)<>(select count(distinct e) from unnest(p_employes) e) then
    raise exception 'Périmètre invalide.' using errcode='22023';
  end if;
  foreach v_emp in array p_employes loop
    if not exists(select 1 from public.employees e where e.id=v_emp and e.enterprise_id=p_entreprise and e.is_active is true)
      or public.encheck_custom_row_allowed('payroll_bonuses','read',jsonb_build_object('enterprise_id',p_entreprise,'employee_id',v_emp)) is not true
      or public.encheck_custom_row_allowed('payroll_deductions','read',jsonb_build_object('enterprise_id',p_entreprise,'employee_id',v_emp)) is not true then
      raise exception 'Périmètre paie inaccessible.' using errcode='42501';
    end if;
  end loop;
  -- Contrôle des périodes chevauchantes et lecture dans la même instruction :
  -- une insertion concurrente ne peut pas séparer leurs instantanés SQL.
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'lot_id',c.lot_id,'enterprise_id',c.enterprise_id,'employee_id',c.employee_id,
    'period_start',c.period_start,'period_end',c.period_end,'nature',c.nature,'action',c.action,
    'base',c.base,'quantite',c.quantite,'lundi',c.lundi,'palier',c.palier,'motif',c.motif,
    'created_by',c.created_by,'created_at',c.created_at,'source',l.source
  ) order by c.employee_id,c.nature,c.lundi,c.palier,c.id),'[]'::jsonb),
    exists(select 1 from encheck_variables_prive.corrections_temps_candidat autre
      where autre.enterprise_id=p_entreprise and autre.employee_id=any(p_employes)
        and autre.period_start<=p_fin and autre.period_end>=p_debut
        and (autre.period_start,autre.period_end) is distinct from (p_debut,p_fin))
    into v_result,v_conflit
    from (select * from encheck_variables_prive.corrections_temps_candidat c0
      where c0.enterprise_id=p_entreprise and c0.period_start=p_debut and c0.period_end=p_fin and c0.employee_id=any(p_employes)
      order by c0.employee_id,c0.nature,c0.lundi,c0.palier,c0.id limit 2001) c
    join encheck_variables_prive.corrections_lots_candidat l on l.id=c.lot_id and l.enterprise_id=c.enterprise_id;
  if v_conflit then raise exception 'Une vérification préalable est nécessaire pour cette période.' using errcode='55000'; end if;
  if jsonb_array_length(v_result)>2000 then raise exception 'Trop de corrections : lecture refusée.' using errcode='54000'; end if;
  return v_result;
end $$;
revoke all on function public.encheck_corrections_temps_lire_candidat(uuid,date,date,uuid[]) from public,anon,authenticated;
do $role$ begin execute format('grant encheck_variables_executor to %I with set true',current_user); end $role$;
grant create on schema public to encheck_variables_executor;
alter function public.encheck_corrections_temps_lire_candidat(uuid,date,date,uuid[]) owner to encheck_variables_executor;
revoke create on schema public from encheck_variables_executor;
do $role$ begin execute format('grant encheck_variables_executor to %I with set false',current_user); end $role$;
grant execute on function public.encheck_corrections_temps_lire_candidat(uuid,date,date,uuid[]) to authenticated;

-- CANDIDAT LOCAL UNIQUEMENT : ne pas appliquer sans tester tous les chemins
-- d'établissement, remise, rectification et concurrence en PostgreSQL réel.
-- Une correction créée depuis l'aperçu invalide ce dernier même si aucun prêt
-- n'est présent ; le contrôle existant des prêts ne le fait pas dans ce cas.
grant select on encheck_variables_prive.corrections_temps_candidat, encheck_variables_prive.corrections_lots_candidat to encheck_variables_guard;
grant execute on function public.encheck_paie_elements_revision(uuid,uuid) to encheck_variables_guard;
-- Le rôle privé ne peut que comparer la photo d'une rectification à celle de
-- son original ; aucun droit de lecture n'est donné aux utilisateurs.
grant select (id,enterprise_id,employee_id,period_start,period_end,is_rectification,details) on public.employee_payslips to encheck_variables_guard;
create policy encheck_variables_guard_photo_temps on public.employee_payslips for select to encheck_variables_guard using (true);
grant select (enterprise_id,employee_id,period_start,period_end,photographie) on public.encheck_paie_bulletins_etablis to encheck_variables_guard;
create policy encheck_variables_guard_etabli_temps on public.encheck_paie_bulletins_etablis for select to encheck_variables_guard using (true);
create function encheck_variables_prive.verifier_photo_temps_candidat(p_ent uuid,p_emp uuid,p_debut date,p_fin date,p_details jsonb,p_deja_etabli boolean default false)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_revision bigint; v_n integer; v_photo jsonb;
begin
  if p_ent is null or p_emp is null or p_debut is null or p_fin is null or p_debut>p_fin then raise exception 'Contrôle de temps indisponible.' using errcode='55000'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('horaire-exception:'||p_ent::text||':'||p_emp::text,0)) then raise exception 'Une opération de paie est en cours.' using errcode='55000'; end if;
  select count(*) into v_n from encheck_variables_prive.corrections_temps_candidat c
    where c.enterprise_id=p_ent and c.employee_id=p_emp and c.period_start<=p_fin and c.period_end>=p_debut;
  v_photo:=case when jsonb_typeof(p_details#>'{sources,encheck,correctionsTemps}')='array' then p_details#>'{sources,encheck,correctionsTemps}' else '[]'::jsonb end;
  if v_n=0 and jsonb_array_length(v_photo)=0 then return; end if;
  v_revision:=public.encheck_paie_elements_revision(p_ent,p_emp);
  if (not p_deja_etabli and (jsonb_typeof(p_details->'elements_paie_revision') is distinct from 'number' or p_details->'elements_paie_revision' is distinct from to_jsonb(v_revision)))
    or jsonb_array_length(v_photo)<>v_n
    or exists(select 1 from encheck_variables_prive.corrections_temps_candidat c where c.enterprise_id=p_ent and c.employee_id=p_emp
      and c.period_start<=p_fin and c.period_end>=p_debut
      and (c.period_start<>p_debut or c.period_end<>p_fin or not exists(
        select 1 from jsonb_array_elements(v_photo) x join encheck_variables_prive.corrections_lots_candidat lot on lot.id=c.lot_id and lot.enterprise_id=c.enterprise_id
        where x#>>'{provenance,id}'=c.id::text and x#>>'{provenance,lotId}'=c.lot_id::text
          and x#>>'{provenance,auteur}'=c.created_by::text and x#>>'{provenance,source}'=lot.source
          and x->>'type'=c.nature and x->>'action'=c.action and x->'avant'=to_jsonb(c.base) and x->'fourni'=to_jsonb(c.quantite)
          and x->>'motif'=c.motif and nullif(x->>'lundi','') is not distinct from c.lundi::text
          and x->>'palier' is not distinct from c.palier)))
    or exists(select 1 from jsonb_array_elements(v_photo) x group by x#>>'{provenance,id}' having count(*)>1) then
    raise exception 'Les corrections de temps ont changé : recalculez.' using errcode='55000';
  end if;
end $$;
create function encheck_variables_prive.garder_etablissement_temps_candidat() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform encheck_variables_prive.verifier_photo_temps_candidat(new.enterprise_id,new.employee_id,new.period_start,new.period_end,new.photographie->'details');
  return new;
end $$;
create function encheck_variables_prive.garder_remise_temps_candidat() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_photo jsonb; v_deja_etabli boolean;
begin
  if new.is_rectification is true and new.original_payslip_id is not null then
    select p.details#>'{sources,encheck,correctionsTemps}' into v_photo from public.employee_payslips p
      where p.id=new.original_payslip_id and p.enterprise_id=new.enterprise_id and p.employee_id=new.employee_id
        and p.period_start=new.period_start and p.period_end=new.period_end and p.is_rectification is false;
    if not found or v_photo is distinct from new.details#>'{sources,encheck,correctionsTemps}' then
      raise exception 'Photographie historique des corrections différente ou indisponible.' using errcode='55000';
    end if;
  else
    -- Après établissement, le remboursement d'un prêt peut incrémenter la
    -- révision : ne l'ignorer que pour la remise exacte d'une photo immuable.
    select exists(select 1 from public.encheck_paie_bulletins_etablis e
      where e.enterprise_id=new.enterprise_id and e.employee_id=new.employee_id
        and e.period_start=new.period_start and e.period_end=new.period_end
        and jsonb_typeof(e.photographie)='object' and e.photographie ? 'details'
        and not exists(select 1 from jsonb_each(e.photographie) x where (to_jsonb(new)->x.key) is distinct from x.value)) into v_deja_etabli;
    perform encheck_variables_prive.verifier_photo_temps_candidat(new.enterprise_id,new.employee_id,new.period_start,new.period_end,new.details,v_deja_etabli);
  end if;
  return new;
end $$;
revoke all on function encheck_variables_prive.verifier_photo_temps_candidat(uuid,uuid,date,date,jsonb,boolean),encheck_variables_prive.garder_etablissement_temps_candidat(),encheck_variables_prive.garder_remise_temps_candidat() from public,anon,authenticated;
do $role$ begin execute format('grant encheck_variables_guard to %I with set true',current_user); end $role$;
grant create on schema encheck_variables_prive to encheck_variables_guard;
alter function encheck_variables_prive.verifier_photo_temps_candidat(uuid,uuid,date,date,jsonb,boolean) owner to encheck_variables_guard;
alter function encheck_variables_prive.garder_etablissement_temps_candidat() owner to encheck_variables_guard;
alter function encheck_variables_prive.garder_remise_temps_candidat() owner to encheck_variables_guard;
revoke create on schema encheck_variables_prive from encheck_variables_guard;
do $role$ begin execute format('grant encheck_variables_guard to %I with set false',current_user); end $role$;
create trigger encheck_etablissement_temps_candidat before insert on public.encheck_paie_bulletins_etablis for each row execute function encheck_variables_prive.garder_etablissement_temps_candidat();
create trigger encheck_remise_temps_candidat before insert on public.employee_payslips for each row execute function encheck_variables_prive.garder_remise_temps_candidat();
