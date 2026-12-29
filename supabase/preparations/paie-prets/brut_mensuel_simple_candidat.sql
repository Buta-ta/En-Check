-- Candidat NON DÉPLOYÉ. Reconstitue le brut uniquement pour un périmètre
-- vérifiable : mensuel, heures désactivées, montants entiers et imports
-- strictement limités aux nombres entiers sûrs. Les autres situations sont
-- refusées, jamais certifiées par approximation.
-- Les verrous de table sont volontairement conservateurs et doivent être
-- revus avant tout raccordement à une application multi-entreprises.
begin;
create function public.encheck_paie_brut_mensuel_simple_candidat(
  p_enterprise uuid,p_employee uuid,p_debut date,p_fin date,p_brut_affiche numeric
) returns double precision language plpgsql volatile security definer
set search_path=pg_catalog,public set row_security=off as $$
declare
  v_mode text; v_base numeric; v_transport numeric; v_logement numeric; v_fixe numeric;
  v_heures boolean; v_import boolean; v_eligible boolean; v_brut double precision; v_amount double precision;
  v_import_data jsonb; v_import_count bigint; v_valeur numeric; v_texte text;
  v_row record;
begin
  if p_enterprise is null or p_employee is null or p_debut is null or p_fin is null
    or not isfinite(p_debut) or not isfinite(p_fin) or p_debut>p_fin or p_brut_affiche is null
    or p_brut_affiche::text in ('NaN','Infinity','-Infinity') or p_brut_affiche<0 then
    raise exception 'Périmètre de brut invalide' using errcode='22023';
  end if;
  if current_setting('transaction_isolation')<>'read committed' or current_setting('session_replication_role')<>'origin' then
    raise exception 'Transaction de brut incompatible' using errcode='55000';
  end if;
  -- Vérifie l'entreprise, la session, la MFA et les droits de lecture Paie.
  perform public.encheck_paie_elements_revision(p_enterprise,p_employee);
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  -- Une ligne ou une règle pourrait être insérée après une lecture vide.
  -- Ces verrous expérimentaux couvrent aussi ce cas, jusqu'au commit.
  lock table public.payroll_settings,public.employee_payroll_profiles,
    public.employee_allowances,public.payroll_bonuses in share mode;
  select salary_type,salaire_base into v_mode,v_base from public.employees
    where id=p_employee and enterprise_id=p_enterprise and is_active is true for share;
  if not found or v_mode is distinct from 'monthly' or v_base is null
    or v_base::text in ('NaN','Infinity','-Infinity') or v_base<=0 or v_base<>trunc(v_base)
    or v_base>=9007199254740992 then
    raise exception 'Rémunération mensuelle entière indisponible' using errcode='55000';
  end if;
  begin
    select include_overtime_in_payroll,use_imported_variables into strict v_heures,v_import
      from public.payroll_settings where enterprise_id=p_enterprise for share;
    select transport_allowance,housing_allowance,fixed_bonus,overtime_eligible into strict v_transport,v_logement,v_fixe,v_eligible
      from public.employee_payroll_profiles where enterprise_id=p_enterprise and employee_id=p_employee and is_active is true for share;
  exception when no_data_found or too_many_rows then
    raise exception 'Réglages ou profil de paie indisponibles ou ambigus' using errcode='55000';
  end;
  if v_heures is distinct from false or v_import is null then
    raise exception 'Brut hors périmètre vérifié : heures actives ou réglage d’import inconnu' using errcode='55000';
  end if;
  if v_import then
    -- Une nouvelle ligne ou une modification du parent pourrait apparaître
    -- même après une lecture vide. Verrous tenus jusqu'à la fin de transaction.
    lock table public.payroll_imports,public.payroll_import_rows in share mode;
    if exists(select 1 from public.payroll_import_rows r join public.payroll_imports i on i.id=r.payroll_import_id
      where r.enterprise_id=p_enterprise and r.is_valid is true and i.period_start=p_debut and i.period_end=p_fin
      and (i.enterprise_id is distinct from p_enterprise or r.employee_id is null
        or jsonb_typeof(r.data) is distinct from 'object')) then
      raise exception 'Import de paie incohérent' using errcode='55000';
    end if;
    if exists(select 1 from public.payroll_import_rows r join public.payroll_imports i on i.id=r.payroll_import_id
      where r.enterprise_id=p_enterprise and r.is_valid is true and i.period_start=p_debut and i.period_end=p_fin
      group by r.employee_id having count(*)>1) then
      raise exception 'Imports valides multiples pour un salarié' using errcode='55000';
    end if;
    select count(*) into v_import_count from public.payroll_import_rows r
      join public.payroll_imports i on i.id=r.payroll_import_id
      where r.enterprise_id=p_enterprise and r.employee_id=p_employee and r.is_valid is true
        and i.period_start=p_debut and i.period_end=p_fin;
    if v_import_count=1 then
      select r.data into strict v_import_data from public.payroll_import_rows r
        join public.payroll_imports i on i.id=r.payroll_import_id
        where r.enterprise_id=p_enterprise and r.employee_id=p_employee and r.is_valid is true
          and i.period_start=p_debut and i.period_end=p_fin;
      if jsonb_typeof(v_import_data) is distinct from 'object' then
        raise exception 'Variables importées illisibles' using errcode='55000';
      end if;
    else
      v_import_data:='{}'::jsonb;
    end if;
  end if;
  -- Le moteur refuse un profil non éligible avec des heures constatées,
  -- même si leur paiement est désactivé. Sans relire et recalculer les
  -- pointages, on ne peut pas prouver que ce garde-fou est satisfait.
  if v_eligible is false then
    raise exception 'Éligibilité et heures constatées non vérifiables' using errcode='55000';
  end if;
  if exists(select 1 from unnest(array[v_transport,v_logement,v_fixe]) x
    where x is not null and (x::text in ('NaN','Infinity','-Infinity') or x<>trunc(x) or abs(x)>=9007199254740992)) then
    raise exception 'Montants fixes hors périmètre vérifié' using errcode='55000';
  end if;
  v_brut:=v_base::double precision;
  if coalesce(v_transport,0)>0 then v_brut:=v_brut+v_transport::double precision; end if;
  if coalesce(v_logement,0)>0 then v_brut:=v_brut+v_logement::double precision; end if;
  if coalesce(v_fixe,0)>0 then v_brut:=v_brut+v_fixe::double precision; end if;
  if exists(select 1 from public.employee_allowances a where a.enterprise_id=p_enterprise and a.employee_id=p_employee
    and a.is_active is true and a.start_date is null) then
    raise exception 'Dates de prime indisponibles' using errcode='55000';
  end if;
  -- Comme le lecteur strict du navigateur, ne pas valoriser une période qui
  -- chevauche un arrêt, même si la règle a une date de fin intermédiaire.
  if exists(select 1 from public.employee_allowances a where a.enterprise_id=p_enterprise and a.employee_id=p_employee
    and a.is_active is true and a.start_date<=p_fin and (a.end_date is null or a.end_date>=p_debut)
    and a.encheck_arret_date is not null and p_debut<a.encheck_arret_date and p_fin>=a.encheck_arret_date) then
    raise exception 'La période traverse l’arrêt d’une règle récurrente' using errcode='55000';
  end if;
  for v_row in select a.calculation_type,a.amount,a.percentage from public.employee_allowances a
    where a.enterprise_id=p_enterprise and a.employee_id=p_employee and a.is_active is true
      and a.start_date<=p_fin and (a.end_date is null or a.end_date>=p_debut) order by a.id loop
    if v_row.calculation_type is null or v_row.calculation_type not in ('fixed','percentage','per_day') then
      raise exception 'Type de prime hors périmètre vérifié' using errcode='55000';
    end if;
    if v_row.calculation_type='percentage' then
      if v_row.percentage is null or v_row.percentage::text in ('NaN','Infinity','-Infinity') or v_row.percentage<0
        or v_row.percentage>=9007199254740992 then
        raise exception 'Pourcentage de prime indisponible' using errcode='55000';
      end if;
      v_amount:=public.encheck_pret_arrondi_js_candidat(v_base::double precision*(v_row.percentage::double precision/100::double precision))::double precision;
    else
      if v_row.amount is null or v_row.amount::text in ('NaN','Infinity','-Infinity') or v_row.amount<0
        or v_row.amount<>trunc(v_row.amount) or v_row.amount>=9007199254740992 then
        raise exception 'Montant de prime hors périmètre vérifié' using errcode='55000';
      end if;
      v_amount:=v_row.amount::double precision;
    end if;
    if v_amount>0 then v_brut:=v_brut+v_amount; end if;
    if v_brut>=9007199254740992::double precision then raise exception 'Brut hors limite de calcul sûr' using errcode='55000'; end if;
  end loop;
  for v_row in select b.amount from public.payroll_bonuses b where b.enterprise_id=p_enterprise and b.employee_id=p_employee
    and b.period_start=p_debut and b.period_end=p_fin order by b.id loop
    if v_row.amount is null or v_row.amount::text in ('NaN','Infinity','-Infinity') or v_row.amount<0
      or v_row.amount<>trunc(v_row.amount) or v_row.amount>=9007199254740992 then
      raise exception 'Prime ponctuelle hors périmètre vérifié' using errcode='55000';
    end if;
    if v_row.amount>0 then v_brut:=v_brut+v_row.amount::double precision; end if;
    if v_brut>=9007199254740992::double precision then raise exception 'Brut hors limite de calcul sûr' using errcode='55000'; end if;
  end loop;
  if v_import then
    for v_row in select value from jsonb_each(v_import_data) order by key loop
      -- Les cellules Excel vides sont des chaînes vides. Accepter aussi les
      -- entiers textuels canoniques, mais pas toutes les variantes parseFloat
      -- (ex. « 12kg » ou notation scientifique), difficiles à certifier.
      if jsonb_typeof(v_row.value)='number' then
        v_valeur:=(v_row.value#>>'{}')::numeric;
      elsif jsonb_typeof(v_row.value)='string' then
        v_texte:=btrim(v_row.value#>>'{}');
        if v_texte='' then v_valeur:=0;
        elsif v_texte ~ '^[+-]?[0-9]+$' and length(v_texte)<=100 then v_valeur:=v_texte::numeric;
        else raise exception 'Variable importée hors périmètre vérifié' using errcode='55000'; end if;
      else
        raise exception 'Variable importée hors périmètre vérifié' using errcode='55000';
      end if;
      if v_valeur<>trunc(v_valeur) or abs(v_valeur)>=9007199254740992 then
        raise exception 'Variable importée hors périmètre vérifié' using errcode='55000';
      end if;
      -- Les valeurs négatives sont des retenues dans le moteur, pas du brut.
      if v_valeur>0 then v_brut:=v_brut+v_valeur::double precision; end if;
      if v_brut>=9007199254740992::double precision then
        raise exception 'Brut hors limite de calcul sûr' using errcode='55000';
      end if;
    end loop;
  end if;
  if public.encheck_pret_arrondi_js_candidat(v_brut) is distinct from p_brut_affiche then
    raise exception 'Brut différent des sources serveur : recalculez' using errcode='55000';
  end if;
  return v_brut;
end $$;
revoke all on function public.encheck_paie_brut_mensuel_simple_candidat(uuid,uuid,date,date,numeric) from public,anon,authenticated;
commit;
