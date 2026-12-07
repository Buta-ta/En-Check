-- ═══════════════════════════════════════════════════════════════════════════
-- 🏛️ LE MODÈLE DU PAYS S'APPLIQUE TOUT SEUL — DANS LA BASE, PAS DANS LE NAVIGATEUR
--
-- DÉCISION DU FONDATEUR (24/10/2026)
-- ────────────────────────────────────────────────────────────────────────────
-- « Toute entreprise est censée se gérer selon sa localisation géographique, et
--   donc les jours fériés, les mesures fiscales etc. Les entreprises sont
--   censées avoir un modèle de leur pays déjà appliqué par défaut. Elles
--   peuvent modifier leur modèle et se le personnaliser. »
--
-- CE QUI ÉTAIT FAUX, PROUVÉ PAR UN TÉMOIN
-- ────────────────────────────────────────────────────────────────────────────
-- Le seul déclencheur du chargement était `initEnterpriseFromCountry()`, appelé
-- par le NAVIGATEUR dans `Entreprises.jsx`. Aucun trigger en base ne le faisait.
--
-- Témoin créé par SQL le 24/10/2026, pays `CM`, sans aucun passage par l'écran :
--
--   cotisations reçues ....... 0   (attendu : 4)
--   barèmes reçus ............ 0   (attendu : 4)
--
-- Donc : une entreprise camerounaise peut exister en production sans AUCUNE
-- cotisation et sans AUCUN barème. Son impôt sort à zéro et rien ne le dit.
--
-- TROIS TROUS, PAS UN
-- ────────────────────────────────────────────────────────────────────────────
--   1. création hors navigateur (SQL, import, correction manuelle) → 0 modèle ;
--   2. changement de pays à la main en base → l'ancien modèle reste en place,
--      donc une entreprise passe du Sénégal au Cameroun en gardant le barème
--      sénégalais. C'est pire que « pas de modèle » : c'est un modèle FAUX ;
--   3. si le navigateur échoue (onglet fermé, réseau coupé), l'erreur est
--      affichée mais l'entreprise existe déjà et reste sans modèle.
--
-- CE QUE CETTE MIGRATION FAIT
-- ────────────────────────────────────────────────────────────────────────────
--   · une fonction `encheck_appliquer_modele_pays(uuid)` qui copie les défauts
--     du pays vers les deux tables de l'entreprise ;
--   · elle NE TOUCHE À RIEN si l'entreprise a déjà une configuration ou des
--     barèmes — c'est la clause qui protège la personnalisation, décision
--     explicite du fondateur ;
--   · un trigger AFTER INSERT OU UPDATE OF country_code sur `enterprises` ;
--   · un rattrapage : les entreprises existantes qui n'ont rien reçoivent
--     leur modèle. Mesuré avant : 1 entreprise dans ce cas (ANN-TEST, `CM`).
--
-- ⚠️ CE QUE CE MODÈLE N'EST PAS
--    Ce sont des POINTS DE DÉPART fiscaux, jamais des règles de temps de
--    travail validées. Les taux de majoration d'heures supplémentaires restent
--    `INCONNU` pour les 22 pays (`src/lib/reglesPays.js`) : cette migration ne
--    charge AUCUN taux légal.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. La fonction ─────────────────────────────────────────────────────────
create or replace function public.encheck_appliquer_modele_pays(p_entreprise uuid)
returns table (charge boolean, motif text)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_pays        varchar(3);
  v_pays_modele varchar(3);
  v_nb_contrib  int;
  v_nb_baremes  int;
begin
  select e.country_code into v_pays from public.enterprises e where e.id = p_entreprise;
  if v_pays is null then
    return query select false, 'entreprise introuvable ou sans pays';
    return;
  end if;

  --  La configuration pays. `country_code` peut être en 2 OU 3 lettres selon
  --  l'état des données : on cherche les deux, plutôt que de supposer.
  select c.country_code into v_pays_modele
    from public.countries_payroll_config c
   where c.is_active is not false
     and (c.country_code = v_pays or c.country_code = upper(v_pays))
   limit 1;

  if v_pays_modele is null then
    return query select false, format('aucune configuration pays pour %s', v_pays);
    return;
  end if;

  --  ⚠️ LA CLAUSE QUI PROTÈGE LA PERSONNALISATION.
  --  Si l'entreprise a déjà quelque chose, on ne remplace RIEN. Ce n'est pas
  --  un oubli : recharger écraserait un barème réglé à la main, ce qui est une
  --  perte sèche et exactement ce que le fondateur ne veut pas.
  select count(*) into v_nb_contrib
    from public.enterprise_payroll_contributions x where x.enterprise_id = p_entreprise;
  select count(*) into v_nb_baremes
    from public.enterprise_tax_brackets b where b.enterprise_id = p_entreprise;

  if v_nb_contrib > 0 or v_nb_baremes > 0 then
    return query select false,
      format('déjà personnalisé (%s cotisation(s), %s barème(s)) — rien écrasé',
             v_nb_contrib, v_nb_baremes);
    return;
  end if;

  --  1. Les cotisations. Le JSON du pays utilise `code`, `name`, `type` ;
  --  la table attend `contribution_code`, `contribution_name`,
  --  `contribution_type`. On accepte les deux écritures, comme le fait déjà
  --  `initializeEnterpriseFromCountry()` — la leçon avait coûté une erreur
  --  23502 (not-null).
  insert into public.enterprise_payroll_contributions (
    enterprise_id, contribution_type, contribution_code, contribution_name,
    paid_by, calculation_method, rate_employee, rate_employer, fixed_amount,
    calculation_base, min_base, max_base, is_mandatory, is_active, display_order
  )
  select
    p_entreprise,
    coalesce(x->>'contribution_type', x->>'type', 'social'),
    coalesce(x->>'contribution_code', x->>'code'),
    coalesce(x->>'contribution_name', x->>'name',
             x->>'contribution_code', x->>'code'),
    x->>'paid_by',
    coalesce(x->>'calculation_method', 'percentage'),
    coalesce((x->>'rate_employee')::numeric, 0),
    coalesce((x->>'rate_employer')::numeric, 0),
    coalesce((x->>'fixed_amount')::numeric, 0),
    coalesce(x->>'calculation_base', 'gross_salary'),
    (x->>'min_base')::numeric,
    (x->>'max_base')::numeric,
    coalesce((x->>'is_mandatory')::boolean, false),
    true,
    coalesce((x->>'display_order')::int, (row_number() over ())::int)
  from public.countries_payroll_config c,
       jsonb_array_elements(coalesce(c.default_contributions, '[]'::jsonb)) x
  where c.country_code = v_pays_modele
    --  Une cotisation sans code ou sans « à la charge de » ferait refuser la
    --  base (NOT NULL). On l'écarte ICI plutôt que de faire échouer toute la
    --  création de l'entreprise.
    and coalesce(x->>'contribution_code', x->>'code') is not null
    and coalesce(x->>'paid_by', '') <> '';

  --  2. Les barèmes.
  insert into public.enterprise_tax_brackets (
    enterprise_id, bracket_name, min_amount, max_amount, tax_rate,
    fixed_deduction, tax_type, bracket_order, is_active
  )
  select
    p_entreprise,
    coalesce(x->>'bracket_name', 'Tranche'),
    coalesce((x->>'min_amount')::numeric, 0),
    (x->>'max_amount')::numeric,
    coalesce((x->>'tax_rate')::numeric, 0),
    coalesce((x->>'fixed_deduction')::numeric, 0),
    coalesce(x->>'tax_type', 'irpp'),
    coalesce((x->>'bracket_order')::int, 0),
    true
  from public.countries_payroll_config c,
       jsonb_array_elements(coalesce(c.default_tax_brackets, '[]'::jsonb)) x
  where c.country_code = v_pays_modele;

  select count(*) into v_nb_contrib
    from public.enterprise_payroll_contributions x where x.enterprise_id = p_entreprise;
  select count(*) into v_nb_baremes
    from public.enterprise_tax_brackets b where b.enterprise_id = p_entreprise;

  return query select true,
    format('modèle %s appliqué : %s cotisation(s), %s barème(s)',
           v_pays_modele, v_nb_contrib, v_nb_baremes);
end;
$$;

comment on function public.encheck_appliquer_modele_pays(uuid) is
  'Copie le modèle fiscal du pays de l''entreprise si elle n''a encore AUCUNE
   configuration. Ne remplace jamais une personnalisation. Décision du
   24/10/2026 : le pays s''applique par défaut, l''entreprise peut le modifier.';

-- ── 2. Le trigger ──────────────────────────────────────────────────────────
create or replace function public.encheck_trigger_modele_pays()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  --  On ne charge que si le pays est renseigné. On laisse la fonction décider
  --  de ne rien faire si une configuration existe déjà.
  if new.country_code is not null then
    perform public.encheck_appliquer_modele_pays(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_modele_pays on public.enterprises;

create trigger trg_modele_pays
  after insert or update of country_code on public.enterprises
  for each row execute function public.encheck_trigger_modele_pays();

-- ── 3. Rattrapage : les entreprises existantes sans aucun modèle ───────────
--  On passe par la fonction, qui refuse d'écraser. Aucune ne perd donc rien.
do $$
declare
  r record;
  bilan text;
begin
  for r in
    select e.id, e.code
      from public.enterprises e
     where e.country_code is not null
       and not exists (select 1 from public.enterprise_payroll_contributions c
                        where c.enterprise_id = e.id)
       and not exists (select 1 from public.enterprise_tax_brackets b
                        where b.enterprise_id = e.id)
  loop
    select string_agg(m.motif, ' | ') into bilan
      from public.encheck_appliquer_modele_pays(r.id) m;
    raise notice 'Rattrapage % : %', r.code, bilan;
  end loop;
end $$;

-- ── 4. Contrôle : plus aucune entreprise active sans modèle, si son pays en a
do $$
declare
  orphelines int;
begin
  select count(*) into orphelines
    from public.enterprises e
   where e.is_active is not false
     and e.country_code is not null
     and exists (select 1 from public.countries_payroll_config c
                  where c.country_code = e.country_code
                    and jsonb_array_length(coalesce(c.default_contributions,'[]'::jsonb)) > 0)
     and not exists (select 1 from public.enterprise_payroll_contributions x
                      where x.enterprise_id = e.id);

  if orphelines > 0 then
    raise exception
      '% entreprise(s) active(s) ont un pays avec cotisations mais AUCUNE cotisation chargée', orphelines;
  end if;
  raise notice 'OK — aucune entreprise active ne manque son modèle pays.';
end $$;
