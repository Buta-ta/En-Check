-- Lecture, gardes et activation des RPC, en une transaction.
-- À installer après la migration de préparation du stockage.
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

grant execute on function public.encheck_corrections_temps_lire_candidat(uuid,date,date,uuid[]) to authenticated;
grant execute on function public.encheck_corrections_temps_ajouter_candidat(uuid,date,date,uuid,text,jsonb) to authenticated;
