-- La rémunération est vérifiée à l'établissement, dans la même transaction
-- que l'écriture. Cette migration dépend de la sécurisation préalable de
-- employees et de 20261227212302_remuneration_fiche_salarie.sql.
-- Elle ne recalcule pas le brut, les primes ni la fiscalité.
begin;

create function public.encheck_paie_remuneration_verifier_prive(
  p_enterprise uuid, p_employee uuid, p_profile jsonb
) returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_mode text;
  v_base numeric;
  v_horaire numeric;
  v_journalier numeric;
  v_valeur numeric;
  v_champ text;
  v_attendu numeric;
begin
  -- Le verrou partage empêche une modification de la fiche entre ce contrôle
  -- et le commit de l'établissement, sans verrouiller l'historique existant.
  select salary_type, salaire_base, hourly_rate, daily_rate
    into v_mode, v_base, v_horaire, v_journalier
    from public.employees
   where enterprise_id = p_enterprise and id = p_employee and is_active is true
   for share;
  if not found then
    raise exception 'Salarié indisponible pour la vérification de paie.' using errcode='55000';
  end if;
  case v_mode
    when 'monthly' then v_champ := 'base_salary'; v_attendu := v_base;
    when 'hourly' then v_champ := 'hourly_rate'; v_attendu := v_horaire;
    when 'daily' then v_champ := 'daily_rate'; v_attendu := v_journalier;
    else raise exception 'Rémunération à compléter dans la fiche salarié.' using errcode='55000';
  end case;
  if v_attendu is null or v_attendu <= 0 or v_attendu::text in ('NaN','Infinity','-Infinity')
     or jsonb_typeof(p_profile) is distinct from 'object'
     or p_profile->>'salary_type' is distinct from v_mode
     or jsonb_typeof(p_profile->v_champ) is distinct from 'number' then
    raise exception 'Rémunération à vérifier : relisez la fiche et recalculez.' using errcode='55000';
  end if;
  begin
    v_valeur := (p_profile->>v_champ)::numeric;
  exception when others then
    raise exception 'Rémunération à vérifier : relisez la fiche et recalculez.' using errcode='55000';
  end;
  if v_valeur is distinct from v_attendu then
    raise exception 'Rémunération modifiée depuis le calcul : recalculez avant établissement.' using errcode='55000';
  end if;
end $$;
revoke all on function public.encheck_paie_remuneration_verifier_prive(uuid,uuid,jsonb) from public, anon, authenticated;

create function public.encheck_paie_etablissement_remuneration_garde()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  perform public.encheck_paie_remuneration_verifier_prive(new.enterprise_id, new.employee_id, new.photographie#>'{details,profile}');
  return new;
end $$;
revoke all on function public.encheck_paie_etablissement_remuneration_garde() from public, anon, authenticated;
create trigger encheck_paie_etablissement_remuneration_garde
  before insert on public.encheck_paie_bulletins_etablis
  for each row execute function public.encheck_paie_etablissement_remuneration_garde();

-- Une rectification concerne la période de l'original, pas le salaire actuel.
-- On compare aux montants effectivement conservés dans cet original, sous
-- verrou ; un historique absent n'est jamais remplacé par la fiche du jour.
create function public.encheck_paie_rectification_remuneration_garde()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_profile jsonb; v_historique jsonb; v_mode text; v_champ text;
  v_original numeric; v_rectifie numeric;
begin
  select b.details->'profile', original.details->'profile'
    into v_profile, v_historique
    from public.employee_payslips b
    join public.encheck_paie_rectifications_demandes d
      on d.rectification_id = new.rectification_id
     and d.enterprise_id = b.enterprise_id and d.employee_id = b.employee_id
    join public.employee_payslips original
      on original.id = d.original_id
     and original.enterprise_id = d.enterprise_id and original.employee_id = d.employee_id
     and original.period_start = d.period_start and original.period_end = d.period_end
   where b.id = new.payslip_id and b.is_rectification is true and b.status = 'established'
     and b.original_payslip_id = original.id
     and b.period_start = d.period_start and b.period_end = d.period_end
   for share of original;
  if not found then
    raise exception 'Rectification ou bulletin original indisponible.' using errcode='55000';
  end if;
  if jsonb_typeof(v_historique) is distinct from 'object' or jsonb_typeof(v_profile) is distinct from 'object' then
    raise exception 'Rémunération historique manquante : vérification nécessaire avant rectification.' using errcode='55000';
  end if;
  v_mode := v_historique->>'salary_type';
  case v_mode
    when 'monthly' then v_champ := 'base_salary';
    when 'hourly' then v_champ := 'hourly_rate';
    when 'daily' then v_champ := 'daily_rate';
    else raise exception 'Mode de rémunération historique manquant : vérification nécessaire avant rectification.' using errcode='55000';
  end case;
  if v_profile->>'salary_type' is distinct from v_mode
     or jsonb_typeof(v_historique->v_champ) is distinct from 'number'
     or jsonb_typeof(v_profile->v_champ) is distinct from 'number' then
    raise exception 'Rémunération historique différente ou manquante : vérifiez avant rectification.' using errcode='55000';
  end if;
  begin
    v_original := (v_historique->>v_champ)::numeric;
    v_rectifie := (v_profile->>v_champ)::numeric;
  exception when others then
    raise exception 'Rémunération historique invalide : vérifiez avant rectification.' using errcode='55000';
  end;
  if v_original <= 0 or v_original::text in ('NaN','Infinity','-Infinity')
     or v_rectifie is distinct from v_original then
    raise exception 'Rémunération historique différente ou manquante : vérifiez avant rectification.' using errcode='55000';
  end if;
  return new;
end $$;
revoke all on function public.encheck_paie_rectification_remuneration_garde() from public, anon, authenticated;
create trigger encheck_paie_rectification_remuneration_garde
  before insert on public.encheck_paie_rectifications_finalisees
  for each row execute function public.encheck_paie_rectification_remuneration_garde();

-- Couvre aussi la RPC historique qui crée directement un brouillon, sans
-- passer par l'événement de finalisation du parcours des conflits.
create function public.encheck_paie_rectification_insertion_garde()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_profile jsonb; v_historique jsonb; v_mode text; v_champ text;
        v_original numeric; v_rectifie numeric;
begin
  if new.is_rectification is not true then return new; end if;
  select original.details->'profile' into v_historique
  from public.employee_payslips original
  where original.id = new.original_payslip_id and original.id <> new.id
    and original.enterprise_id = new.enterprise_id and original.employee_id = new.employee_id
    and original.period_start = new.period_start and original.period_end = new.period_end
    and original.is_rectification is false
  for share;
  if not found then
    raise exception 'Bulletin original indisponible pour cette rectification.' using errcode='55000';
  end if;
  v_profile := new.details->'profile';
  if jsonb_typeof(v_historique) is distinct from 'object' or jsonb_typeof(v_profile) is distinct from 'object' then
    raise exception 'Rémunération historique manquante : vérification nécessaire avant rectification.' using errcode='55000';
  end if;
  v_mode := v_historique->>'salary_type';
  case v_mode
    when 'monthly' then v_champ := 'base_salary';
    when 'hourly' then v_champ := 'hourly_rate';
    when 'daily' then v_champ := 'daily_rate';
    else raise exception 'Mode de rémunération historique manquant : vérification nécessaire avant rectification.' using errcode='55000';
  end case;
  if v_profile->>'salary_type' is distinct from v_mode
     or jsonb_typeof(v_historique->v_champ) is distinct from 'number'
     or jsonb_typeof(v_profile->v_champ) is distinct from 'number' then
    raise exception 'Rémunération historique différente ou manquante : vérifiez avant rectification.' using errcode='55000';
  end if;
  begin
    v_original := (v_historique->>v_champ)::numeric;
    v_rectifie := (v_profile->>v_champ)::numeric;
  exception when others then
    raise exception 'Rémunération historique invalide : vérifiez avant rectification.' using errcode='55000';
  end;
  if v_original <= 0 or v_original::text in ('NaN','Infinity','-Infinity')
     or v_rectifie is distinct from v_original then
    raise exception 'Rémunération historique différente ou manquante : vérifiez avant rectification.' using errcode='55000';
  end if;
  return new;
end $$;
revoke all on function public.encheck_paie_rectification_insertion_garde() from public, anon, authenticated;
create trigger encheck_paie_rectification_insertion_garde
  before insert or update of details, original_payslip_id, is_rectification, enterprise_id, employee_id, period_start, period_end, status
  on public.employee_payslips for each row execute function public.encheck_paie_rectification_insertion_garde();

notify pgrst, 'reload schema';
commit;
