-- ═══════════════════════════════════════════════════════════════════════════
-- 🤝 L'ÉCART D'IMPÔT ASSUMÉ PAR L'EMPLOYEUR — la colonne, la contrainte, la trace
--
-- DÉCISION DU FONDATEUR, 10/12/2026 : « on les assume ».
--
-- Ce que ça veut dire, en comptabilité et pas en intention :
--
--   · Le salarié a encaissé un net. Ce net NE BOUGE PAS.
--   · Le fisc réclame l'impôt correct, qui est plus élevé.
--   · La différence sort de la poche de l'employeur, pas de celle du salarié.
--
-- ⚠️ POURQUOI UNE COLONNE ET PAS UNE REMARQUE DANS UN JSON.
--   `net_salary` seul devient INCOHÉRENT dès qu'on assume l'écart :
--       brut − cotisations − retenues − impôt dû ≠ net versé
--   Un contrôle qui refait l'addition trouve un trou, et un trou non nommé
--   ressemble à une fraude. La colonne nomme le trou. L'addition redevient
--   vraie, et lisible.
--
-- ⚠️ ET CE N'EST PAS UN CADEAU ANONYME : C'EST UN ÉCART DATÉ, AVEC SON MOTIF.
--   `prise_en_charge_motif` dit pourquoi — « barème maison au lieu du barème
--   béninois ». Une prise en charge sans motif serait un avantage déguisé.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.employee_payslips
  add column if not exists prise_en_charge_employeur numeric(14,2) not null default 0;

alter table public.employee_payslips
  add column if not exists prise_en_charge_motif text;

comment on column public.employee_payslips.prise_en_charge_employeur is
  'Montant d''impôt (ou de cotisation) que l''EMPLOYEUR paie à la place du
   salarié, pour que le net versé reste celui du bulletin d''origine.
   Vérification : brut − cotisations − retenues − impôt dû + prise en charge
   = net_salary.';

comment on column public.employee_payslips.prise_en_charge_motif is
  'Pourquoi l''employeur assume. Une prise en charge sans motif serait un
   avantage en nature non déclaré.';

--  ⚠️ PAS DE VALEUR NÉGATIVE : une « prise en charge » négative serait une
--     reprise sur salaire déguisée, exactement ce que la décision du 10/12
--     exclut. Si un jour il faut reprendre, ce sera une colonne distincte,
--     avec son propre libellé — pas un signe moins sur celle-ci.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'employee_payslips_prise_en_charge_positive'
  ) then
    alter table public.employee_payslips
      add constraint employee_payslips_prise_en_charge_positive
      check (prise_en_charge_employeur >= 0);
  end if;
end $$;

--  ⚠️ UN MOTIF EST OBLIGATOIRE DÈS QU'IL Y A UN MONTANT.
--     Sans cette garde, la colonne se remplirait un jour d'un chiffre que
--     personne ne saurait expliquer six mois plus tard.
create or replace function public.encheck_prise_en_charge_motivee()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if coalesce(new.prise_en_charge_employeur, 0) > 0
     and (new.prise_en_charge_motif is null or length(trim(new.prise_en_charge_motif)) = 0) then
    raise exception
      'Une prise en charge employeur doit dire pourquoi (prise_en_charge_motif).'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists encheck_prise_en_charge_motivee_trg on public.employee_payslips;

create trigger encheck_prise_en_charge_motivee_trg
  before insert or update of prise_en_charge_employeur, prise_en_charge_motif
  on public.employee_payslips
  for each row execute function public.encheck_prise_en_charge_motivee();

comment on function public.encheck_prise_en_charge_motivee() is
  'Pas de prise en charge sans motif : un montant que personne ne peut
   expliquer n''est pas une décision, c''est un trou.';

--  ⚠️ L'ARCHIVE DOIT GARDER CES DEUX CHAMPS.
--     `encheck_archiver_bulletin` archive `to_jsonb(old)` : la colonne y est
--     automatiquement. Mais la comparaison « rien n'a changé » ne les voyait
--     pas : une modification de la SEULE prise en charge n'était pas
--     archivée. C'est précisément la modification qui compte le plus ici.
create or replace function public.encheck_archiver_bulletin()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_motif text;
begin
  if tg_op = 'DELETE' then
    insert into public.employee_payslips_archive (payslip_id, ligne, motif)
    values (old.id, to_jsonb(old), 'suppression');
    return old;
  end if;

  if new.gross_salary is not distinct from old.gross_salary
     and new.net_salary is not distinct from old.net_salary
     and new.income_tax is not distinct from old.income_tax
     and new.total_deductions is not distinct from old.total_deductions
     and new.sent_at is not distinct from old.sent_at
     and new.slip_number is not distinct from old.slip_number
     and new.status is not distinct from old.status
     and new.is_deleted is not distinct from old.is_deleted
     and new.is_rectification is not distinct from old.is_rectification
     and new.prise_en_charge_employeur is not distinct from old.prise_en_charge_employeur
     and new.prise_en_charge_motif is not distinct from old.prise_en_charge_motif
     and new.details is not distinct from old.details then
    return new;
  end if;

  v_motif := case
    when new.is_rectification and not old.is_rectification then 'rectification'
    when new.is_deleted and not old.is_deleted then 'suppression'
    else 'ecrasement'
  end;

  insert into public.employee_payslips_archive (payslip_id, ligne, motif)
  values (old.id, to_jsonb(old), v_motif);

  return new;
end;
$$;

-- ─── VÉRIFICATION APRÈS COUP ───────────────────────────────────────────────

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'employee_payslips'
       and column_name = 'prise_en_charge_employeur'
  ) then
    raise exception 'La colonne de prise en charge n''existe pas — la migration s''annule';
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'employee_payslips_prise_en_charge_positive'
  ) then
    raise exception 'La contrainte de positivité manque — la migration s''annule';
  end if;

  if not exists (
    select 1 from pg_trigger where tgname = 'encheck_prise_en_charge_motivee_trg'
  ) then
    raise exception 'Le déclencheur de motif manque — la migration s''annule';
  end if;
end $$;
