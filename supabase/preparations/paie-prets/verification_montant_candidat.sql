-- Prototype isolé : à appeler uniquement après vérification serveur de la
-- rémunération/brut, des droits, des versions et de l'éligibilité du prêt.
-- Ne modifie aucun solde et ne constitue pas une migration.
begin;
-- Math.round JavaScript pour valeurs non négatives, en binaire IEEE-754.
-- Ne pas utiliser round(numeric), qui diffère sur certains seuils.
create function public.encheck_pret_arrondi_js_candidat(p_valeur double precision)
returns numeric language plpgsql immutable set search_path=pg_catalog as $$
declare v_entier double precision;
begin
  if p_valeur is null or p_valeur::text in ('NaN','Infinity','-Infinity')
    or p_valeur<0 or p_valeur>=9007199254740992::double precision then
    raise exception 'Montant hors limite de calcul sûr' using errcode='22023';
  end if;
  v_entier:=floor(p_valeur);
  return v_entier::bigint::numeric + case when p_valeur-v_entier>=0.5::double precision then 1 else 0 end;
end $$;
revoke all on function public.encheck_pret_arrondi_js_candidat(double precision) from public,anon,authenticated;

-- Compromis validé : le calcul de paie reste dans le navigateur. On contrôle
-- seulement que son brut non arrondi est présent et correspond au brut affiché.
-- Ce contrôle ne prouve pas indépendamment les sources ni le calcul du brut.
create function public.encheck_pret_brut_client_candidat(p_details jsonb,p_brut_affiche numeric)
returns numeric language plpgsql immutable security definer set search_path=pg_catalog,public as $$
declare v_brut numeric;
begin
  if jsonb_typeof(p_details->'brut_non_arrondi') is distinct from 'number'
    or p_brut_affiche is null or p_brut_affiche::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Brut non arrondi absent : recalculez le bulletin' using errcode='55000';
  end if;
  v_brut:=(p_details->>'brut_non_arrondi')::numeric;
  if v_brut<0 or v_brut>=9007199254740992
    or public.encheck_pret_arrondi_js_candidat(v_brut::double precision) is distinct from p_brut_affiche then
    raise exception 'Brut non arrondi incohérent : recalculez le bulletin' using errcode='55000';
  end if;
  return v_brut;
end $$;
revoke all on function public.encheck_pret_brut_client_candidat(jsonb,numeric) from public,anon,authenticated;

create function public.encheck_pret_verifier_montant_candidat(
  p_pret uuid, p_mensualite numeric, p_solde numeric, p_plafond_pourcent numeric,
  p_brut_verifie numeric, p_lignes jsonb
) returns numeric language plpgsql immutable set search_path=pg_catalog,public as $$
declare v_attendu numeric; v_ligne jsonb; v_compte integer; v_montant numeric; v_ligne_attendue boolean;
  v_mensuel double precision; v_solde double precision; v_brut double precision; v_pct double precision;
  v_calcule double precision; v_plafond double precision;
begin
  if p_pret is null or p_mensualite is null or p_solde is null or p_brut_verifie is null
    or p_mensualite::text in ('NaN','Infinity','-Infinity')
    or p_solde::text in ('NaN','Infinity','-Infinity')
    or p_brut_verifie::text in ('NaN','Infinity','-Infinity')
    or p_mensualite<0 or p_solde<0 or p_brut_verifie<0
    or (p_plafond_pourcent is not null and (p_plafond_pourcent::text in ('NaN','Infinity','-Infinity') or p_plafond_pourcent<0))
    or jsonb_typeof(p_lignes) is distinct from 'array' then
    raise exception 'Données de remboursement illisibles' using errcode='22023';
  end if;
  -- Reproduit le calcul actuel : le plafond nommé « net » est en réalité
  -- appliqué au brut dans payrollService. Ce choix métier reste à vérifier.
  begin
    v_mensuel:=p_mensualite::double precision; v_solde:=p_solde::double precision;
    v_brut:=p_brut_verifie::double precision; v_pct:=coalesce(p_plafond_pourcent,0)::double precision;
  exception when numeric_value_out_of_range then
    raise exception 'Montant hors limite de calcul sûr' using errcode='22023';
  end;
  if v_mensuel>=9007199254740992::double precision or v_solde>=9007199254740992::double precision
    or v_brut>=9007199254740992::double precision or v_pct>=9007199254740992::double precision then
    raise exception 'Montant hors limite de calcul sûr' using errcode='22023';
  end if;
  v_calcule:=least(v_mensuel,v_solde);
  if v_pct<>0 then
    v_plafond:=v_brut*(v_pct/100::double precision);
    v_plafond:=public.encheck_pret_arrondi_js_candidat(v_plafond)::double precision;
    v_calcule:=least(v_calcule,v_plafond);
  end if;
  v_ligne_attendue:=v_calcule>0;
  if v_ligne_attendue then v_attendu:=public.encheck_pret_arrondi_js_candidat(v_calcule); else v_attendu:=0; end if;
  select count(*) into v_compte from jsonb_array_elements(p_lignes) x
    where x->>'source'='recurring_deduction' and x->>'deduction_id'=p_pret::text;
  if v_compte <> (case when v_ligne_attendue then 1 else 0 end) then
    raise exception 'Retenue du prêt manquante ou dupliquée' using errcode='55000';
  end if;
  if v_compte=1 then
    select x into v_ligne from jsonb_array_elements(p_lignes) x
      where x->>'source'='recurring_deduction' and x->>'deduction_id'=p_pret::text;
    if jsonb_typeof(v_ligne->'amount') is distinct from 'number' then
      raise exception 'Montant de retenue illisible' using errcode='22023';
    end if;
    v_montant:=(v_ligne->>'amount')::numeric;
    if v_montant is distinct from v_attendu then
      raise exception 'Montant de retenue périmé ou incohérent' using errcode='55000';
    end if;
  end if;
  return v_attendu;
end $$;
revoke all on function public.encheck_pret_verifier_montant_candidat(uuid,numeric,numeric,numeric,numeric,jsonb) from public,anon,authenticated;
commit;
