-- Préparation isolée, PAS UNE MIGRATION. La fonction appelante doit :
-- autoriser l'acte, contrôler la photographie et le brut client, établir le bulletin
-- et appeler ceci dans la même transaction avec un identifiant d'établissement
-- serveur. Non compatible en l'état avec la garde historique de production.
begin;
create table public.encheck_pret_etablissement_rejeu_candidat (
  etablissement_id uuid primary key, enterprise_id uuid not null, employee_id uuid not null,
  period_start date not null, period_end date not null, brut numeric not null,
  lignes jsonb not null, photographie jsonb not null, resultat jsonb not null
);
alter table public.encheck_pret_etablissement_rejeu_candidat enable row level security;
revoke all on public.encheck_pret_etablissement_rejeu_candidat from public,anon,authenticated;
create trigger encheck_pret_etablissement_rejeu_immuable_candidat before update or delete on public.encheck_pret_etablissement_rejeu_candidat
for each row execute function public.encheck_pret_evenement_immuable_candidat();
create function public.encheck_pret_etablissement_candidat(
  p_enterprise uuid,p_employee uuid,p_etablissement uuid,p_debut date,p_fin date,
  p_brut_verifie numeric,p_lignes jsonb,p_snapshot jsonb
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare p public.employee_deductions%rowtype; v_montant numeric; v_evenements jsonb:='[]'::jsonb;
  v_attendus uuid[]; v_photographies uuid[]; v_source jsonb; v_photo jsonb; r public.encheck_pret_etablissement_rejeu_candidat%rowtype;
begin
  if p_enterprise is null or p_employee is null or p_etablissement is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin
    or p_brut_verifie is null or p_brut_verifie::text in ('NaN','Infinity','-Infinity') or p_brut_verifie<0
    or jsonb_typeof(p_lignes) is distinct from 'array' or jsonb_typeof(p_snapshot) is distinct from 'array' then
    raise exception 'Données de prêts incomplètes' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select * into r from public.encheck_pret_etablissement_rejeu_candidat where etablissement_id=p_etablissement;
  if found then
    if r.enterprise_id is distinct from p_enterprise or r.employee_id is distinct from p_employee
      or r.period_start is distinct from p_debut or r.period_end is distinct from p_fin or r.brut is distinct from p_brut_verifie
      or r.lignes is distinct from p_lignes or r.photographie is distinct from p_snapshot then
      raise exception 'Établissement déjà utilisé avec une autre photographie' using errcode='23505';
    end if;
    return r.resultat;
  end if;
  -- Verrouiller dans un ordre déterministe, puis comparer l'ensemble, pas
  -- seulement les prêts que le client aurait choisi de transmettre.
  perform 1 from public.employee_deductions d where d.enterprise_id=p_enterprise and d.employee_id=p_employee
    and d.calculation_type='remaining' and d.is_active is true and d.status='active'
    and d.start_date<=p_fin and (d.end_date is null or d.end_date>=p_debut) order by d.id for update;
  if exists(select 1 from public.employee_deductions d where d.enterprise_id=p_enterprise and d.employee_id=p_employee
    and d.calculation_type='remaining' and d.is_active is true and d.status='active'
    and d.start_date<=p_fin and (d.end_date is null or d.end_date>=p_debut)
    and d.encheck_arret_date is not null and p_debut<d.encheck_arret_date and p_fin>=d.encheck_arret_date) then
    raise exception 'La période traverse l’arrêt d’un prêt' using errcode='55000';
  end if;
  select coalesce(array_agg(d.id order by d.id),'{}'::uuid[]) into v_attendus from public.employee_deductions d
    where d.enterprise_id=p_enterprise and d.employee_id=p_employee and d.calculation_type='remaining'
    and d.is_active is true and d.status='active' and d.start_date<=p_fin and (d.end_date is null or d.end_date>=p_debut);
  begin
    select coalesce(array_agg((x->>'id')::uuid order by (x->>'id')::uuid),'{}'::uuid[]) into v_photographies
      from jsonb_array_elements(p_snapshot) x where x->>'calculation_type'='remaining';
  exception when invalid_text_representation then raise exception 'Photographie des prêts illisible' using errcode='22023'; end;
  if exists(select 1 from jsonb_array_elements(p_lignes) x join public.employee_deductions d
    on d.id::text=x->>'deduction_id' and d.calculation_type='remaining'
    where x->>'source'='recurring_deduction'
      and (d.enterprise_id is distinct from p_enterprise or d.employee_id is distinct from p_employee or not (d.id=any(v_attendus)))) then
    raise exception 'Une ligne de prêt ne correspond pas au salarié ou à la période' using errcode='55000';
  end if;
  if v_photographies is distinct from v_attendus then
    raise exception 'Liste des prêts périmée ou incomplète' using errcode='55000';
  end if;
  for p in select d.* from public.employee_deductions d where d.id=any(v_attendus) order by d.id loop
    -- Les champs de calcul archivés serviront aux rectifications : vérifier
    -- leur contenu contre la ligne verrouillée, pas seulement son identifiant.
    select x into v_photo from jsonb_array_elements(p_snapshot) x where x->>'id'=p.id::text;
    begin
      if nullif(v_photo->>'monthly_amount','')::numeric is distinct from p.monthly_amount
        or nullif(v_photo->>'remaining_balance','')::numeric is distinct from p.remaining_balance
        or nullif(v_photo->>'max_percentage_of_net','')::numeric is distinct from p.max_percentage_of_net then
        raise exception 'Photographie du prêt périmée ou incohérente' using errcode='55000';
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Photographie du prêt illisible' using errcode='22023';
    end;
    if exists(select 1 from public.payroll_deductions x where x.enterprise_id=p_enterprise and x.employee_id=p_employee
      and x.employee_deduction_id=p.id and x.period_start<=p_fin and x.period_end>=p_debut) then
      raise exception 'Une échéance de prêt existe déjà sur la période : rapprochement requis' using errcode='55000';
    end if;
    v_montant:=public.encheck_pret_verifier_montant_candidat(p.id,p.monthly_amount,p.remaining_balance,p.max_percentage_of_net,p_brut_verifie,p_lignes);
    if v_montant>0 then
      v_source:=public.encheck_pret_evenement_candidat(p_enterprise,p_employee,p.id,'etablissement',p_etablissement,p_debut,p_fin,v_montant,null);
      v_evenements:=v_evenements||jsonb_build_array(v_source);
    end if;
  end loop;
  insert into public.encheck_pret_etablissement_rejeu_candidat(etablissement_id,enterprise_id,employee_id,period_start,period_end,brut,lignes,photographie,resultat)
    values(p_etablissement,p_enterprise,p_employee,p_debut,p_fin,p_brut_verifie,p_lignes,p_snapshot,v_evenements);
  return v_evenements;
end $$;
revoke all on function public.encheck_pret_etablissement_candidat(uuid,uuid,uuid,date,date,numeric,jsonb,jsonb) from public,anon,authenticated;
commit;
