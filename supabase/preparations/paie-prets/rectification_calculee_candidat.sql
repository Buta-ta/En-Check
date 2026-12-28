-- Préparation privée uniquement. Le brut NON ARRONDI vient du calcul
-- navigateur : il n'est pas recalculé indépendamment côté serveur.
-- L'appelant doit vérifier sa cohérence, le lien au bulletin et les droits.
begin;
create table public.encheck_pret_rectifications_rejeu_candidat (
  rectification_id uuid primary key, enterprise_id uuid not null, employee_id uuid not null,
  etablissement_id uuid not null, brut_verifie numeric not null, lignes jsonb not null,
  photographie jsonb not null, resultat jsonb not null
);
alter table public.encheck_pret_rectifications_rejeu_candidat enable row level security;
revoke all on public.encheck_pret_rectifications_rejeu_candidat from public,anon,authenticated;
create trigger encheck_pret_rectification_rejeu_immuable_candidat before update or delete on public.encheck_pret_rectifications_rejeu_candidat
for each row execute function public.encheck_pret_evenement_immuable_candidat();

create function public.encheck_pret_rectification_calculee_candidat(
  p_enterprise uuid,p_employee uuid,p_etablissement uuid,p_rectification uuid,
  p_brut_non_arrondi_verifie numeric,p_lignes jsonb,p_snapshot jsonb
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare r public.encheck_pret_etablissement_rejeu_candidat%rowtype;
  deja public.encheck_pret_rectifications_rejeu_candidat%rowtype;
  v_ids_init uuid[]; v_ids_nouveaux uuid[]; v_initial jsonb; v_nouveau jsonb;
  v_ligne jsonb; v_origine public.encheck_pret_evenements_candidat%rowtype;
  v_montant_initial numeric; v_montant numeric; v_resultats jsonb:='[]'::jsonb; v_ajustement jsonb;
begin
  if p_enterprise is null or p_employee is null or p_etablissement is null or p_rectification is null
    or p_brut_non_arrondi_verifie is null or p_brut_non_arrondi_verifie::text in ('NaN','Infinity','-Infinity')
    or p_brut_non_arrondi_verifie<0 or jsonb_typeof(p_lignes) is distinct from 'array'
    or jsonb_typeof(p_snapshot) is distinct from 'array' then
    raise exception 'Rectification de prêt illisible' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select * into deja from public.encheck_pret_rectifications_rejeu_candidat where rectification_id=p_rectification;
  if found then
    if deja.enterprise_id is distinct from p_enterprise or deja.employee_id is distinct from p_employee
      or deja.etablissement_id is distinct from p_etablissement or deja.brut_verifie is distinct from p_brut_non_arrondi_verifie
      or deja.lignes is distinct from p_lignes or deja.photographie is distinct from p_snapshot then
      raise exception 'Rectification déjà utilisée avec un autre contenu' using errcode='23505';
    end if;
    return deja.resultat;
  end if;
  select * into r from public.encheck_pret_etablissement_rejeu_candidat where etablissement_id=p_etablissement
    and enterprise_id=p_enterprise and employee_id=p_employee;
  if not found then raise exception 'Photographie du remboursement original indisponible' using errcode='55000'; end if;
  begin
    select coalesce(array_agg((x->>'id')::uuid order by (x->>'id')::uuid),'{}'::uuid[]) into v_ids_init
      from jsonb_array_elements(r.photographie) x where x->>'calculation_type'='remaining';
    select coalesce(array_agg((x->>'id')::uuid order by (x->>'id')::uuid),'{}'::uuid[]) into v_ids_nouveaux
      from jsonb_array_elements(p_snapshot) x where x->>'calculation_type'='remaining';
  exception when invalid_text_representation then raise exception 'Identifiant de prêt illisible' using errcode='22023'; end;
  if v_ids_init is distinct from v_ids_nouveaux then
    raise exception 'Liste des prêts historiques modifiée' using errcode='55000';
  end if;
  for v_initial in select x from jsonb_array_elements(r.photographie) x
    where x->>'calculation_type'='remaining' order by x->>'id' loop
    select x into v_nouveau from jsonb_array_elements(p_snapshot) x where x->>'id'=v_initial->>'id' and x->>'calculation_type'='remaining';
    if v_nouveau->'monthly_amount' is distinct from v_initial->'monthly_amount'
      or v_nouveau->'remaining_balance' is distinct from v_initial->'remaining_balance'
      or v_nouveau->'max_percentage_of_net' is distinct from v_initial->'max_percentage_of_net' then
      raise exception 'Photographie historique du prêt modifiée' using errcode='55000';
    end if;
    v_montant:=public.encheck_pret_verifier_montant_candidat((v_initial->>'id')::uuid,
      nullif(v_initial->>'monthly_amount','')::numeric,nullif(v_initial->>'remaining_balance','')::numeric,
      nullif(v_initial->>'max_percentage_of_net','')::numeric,p_brut_non_arrondi_verifie,p_lignes);
    select x into v_ligne from jsonb_array_elements(r.lignes) x where x->>'source'='recurring_deduction'
      and x->>'deduction_id'=v_initial->>'id';
    v_montant_initial:=coalesce((v_ligne->>'amount')::numeric,0);
    select * into v_origine from public.encheck_pret_evenements_candidat e where e.enterprise_id=p_enterprise
      and e.employee_id=p_employee and e.source_type='etablissement' and e.source_id=p_etablissement
      and e.pret_id=(v_initial->>'id')::uuid;
    if v_montant_initial>0 and (v_origine.id is null or v_origine.montant is distinct from v_montant_initial) then
      raise exception 'Remboursement initial absent ou incohérent' using errcode='55000';
    end if;
    if v_montant_initial=0 and (v_origine.id is not null or v_montant>0) then
      raise exception 'Remboursement initial nul : rapprochement requis' using errcode='55000';
    end if;
    if v_origine.id is not null then
      v_ajustement:=public.encheck_pret_ajuster_candidat(p_enterprise,p_employee,v_origine.id,'rectification',p_rectification,v_montant);
      v_resultats:=v_resultats||jsonb_build_array(jsonb_build_object('pret_id',v_origine.pret_id,'ajustement',v_ajustement));
    end if;
  end loop;
  insert into public.encheck_pret_rectifications_rejeu_candidat(rectification_id,enterprise_id,employee_id,etablissement_id,brut_verifie,lignes,photographie,resultat)
    values(p_rectification,p_enterprise,p_employee,p_etablissement,p_brut_non_arrondi_verifie,p_lignes,p_snapshot,v_resultats);
  return v_resultats;
end $$;
revoke all on function public.encheck_pret_rectification_calculee_candidat(uuid,uuid,uuid,uuid,numeric,jsonb,jsonb) from public,anon,authenticated;
commit;
