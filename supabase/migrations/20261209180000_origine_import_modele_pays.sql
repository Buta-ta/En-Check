-- ═══════════════════════════════════════════════════════════════════════════
-- 🏷️ QUAND ON CHARGE LE MODÈLE DU PAYS, LE MODÈLE DOIT DIRE « PAYS »
--
-- LE DÉFAUT, MESURÉ LE 9 DÉCEMBRE 2026, APRÈS LE CORRECTIF PRÉCÉDENT
-- ─────────────────────────────────────────────────────────────────────────
-- La migration `20261209120000` a eu raison de changer le défaut de colonne :
--
--     enterprise_payroll_contributions.origine  DEFAULT 'personnalisee'
--     enterprise_tax_brackets.origine           DEFAULT 'personnalisee'
--
-- « Si l'on ne dit rien, c'est la ligne de l'entreprise : elle survit. »
-- C'est le bon défaut pour une ligne ÉCRITE PAR L'ÉCRAN.
--
-- Mais il a un revers qu'on n'a pas mesuré : les fonctions qui CHARGENT le
-- modèle du pays n'écrivent pas `origine` non plus. Elles n'ont pas été
-- mises à jour. Elles héritent donc du nouveau défaut, et le modèle importé
-- se déclare « personnalisé » alors qu'il vient du pays.
--
-- Contre-épreuve exécutée en transaction annulée, le 9/12/2026 :
--
--     begin;
--     -- charger le modèle du Sénégal comme le fait taxationService
--     insert into enterprise_payroll_contributions (...) select ...
--       from countries_payroll_config, jsonb_array_elements(default_contributions)
--      where country_code = 'SN';
--     -- → css_employee, css_employer, ipm, cfce : origine = 'personnalisee'
--     rollback;
--
-- CONSÉQUENCE, EXACTEMENT L'INVERSE DU DÉFAUT RÉPARÉ AU 133 :
--
--     encheck_remplacer_par_modele_pays()
--       → delete ... where origine = 'pays'   ⇒ ne supprime RIEN
--       → les cotisations et tranches de l'ANCIEN pays restent
--
--   Une entreprise sénégalaise passée au Bénin garderait `css_employee`,
--   `ipm` et `cfce` — les cotisations du Sénégal — en plus de la CNSS
--   béninoise, et sans qu'aucun écran ne le signale. C'est précisément le
--   défaut « crtv/fne » du Cameroun, revenu par l'autre bout.
--
-- ─── CE QUE CETTE MIGRATION FAIT ─────────────────────────────────────────
--
--   ① `paie_remplacer_configuration` écrit `origine` :
--        · la valeur fournie par l'appelant quand elle est légitime
--          ('pays', 'surcharge', 'personnalisee') ;
--        · 'pays' quand l'appelant n'en fournit pas ET que le code existe
--          VRAIMENT dans le modèle du pays de l'entreprise ;
--        · 'personnalisee' sinon — jamais une prétention de pays non vérifiée.
--      (Le trigger `trg_origine_contributions` vérifie déjà la prétention ;
--       on ne fait que lui donner une valeur juste au lieu d'un défaut muet.)
--
--   ② `taxationService.initializeEnterpriseFromCountry` envoie `origine`.
--      C'est un changement de code, pas de schéma : il est dans le même lot.
--
--   ③ Une fonction de RÉPARATION pour les lignes déjà écrites depuis le 133.
--      Elle ne devine pas : elle marque 'pays' une ligne qui (a) est
--      aujourd'hui 'personnalisee', (b) a le même code qu'une ligne du
--      modèle du pays de son entreprise, et (c) a EXACTEMENT les mêmes
--      valeurs que ce modèle. Une ligne touchée par l'entreprise ne bouge pas.
--
--   ⚠️ La réparation n'écrit que sur des lignes PROUVÉES identiques au pays.
--      Le 9/12/2026 en base, cela ne concerne aucune ligne : les 20
--      cotisations et 28 tranches sont déjà toutes 'pays'. Elle existe pour
--      les bases qui auraient importé entre le 133 et maintenant.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. LE REMPLACEMENT CONNAÎT L'ORIGINE ─────────────────────────────────

create or replace function public.paie_remplacer_configuration(
  p_enterprise_id uuid, p_contributions jsonb, p_tranches jsonb, p_rules jsonb,
  p_country_code text default null, p_currency text default null, p_fiscal_label text default null
) returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  row_id uuid;
  item jsonb;
  v_pays text;
begin
  if not coalesce(public.admin_has_access_to_enterprise(p_enterprise_id), false) then
    raise exception 'Accès administratif refusé' using errcode = '42501';
  end if;
  if jsonb_typeof(p_contributions) is distinct from 'array'
     or jsonb_typeof(p_tranches) is distinct from 'array'
     or jsonb_typeof(p_rules) is distinct from 'object' then
    raise exception 'Configuration invalide';
  end if;
  perform 1 from public.enterprises where id = p_enterprise_id for update;
  if not found then raise exception 'Entreprise inaccessible' using errcode = '42501'; end if;

  --  ⚠️ Le pays qui servira de référence est celui qui RESTE après l'appel :
  --     `p_country_code` s'il est fourni (c'est un changement de pays),
  --     sinon le pays actuel. Lire l'ancien pays alors qu'on en change
  --     ferait marquer « pays » les lignes du NOUVEAU modèle contre
  --     l'ancien référentiel.
  v_pays := coalesce(p_country_code, (select e.country_code from public.enterprises e where e.id = p_enterprise_id));

  --  Tous les contrôles de forme AVANT suppression. Toute exception après
  --  celle-ci annule quand même la totalité de la fonction dans PostgreSQL.
  for item in select value from jsonb_array_elements(p_contributions) loop
    if coalesce(item->>'contribution_code', item->>'code', '') = ''
      or coalesce(item->>'paid_by', '') not in ('employee','employer','both') then
      raise exception 'Cotisation incomplète';
    end if;
    if coalesce((item->>'rate_employee')::numeric,0) < 0
      or coalesce((item->>'rate_employer')::numeric,0) < 0
      or coalesce((item->>'fixed_amount')::numeric,0) < 0 then
      raise exception 'Cotisation négative';
    end if;
  end loop;
  for item in select value from jsonb_array_elements(p_tranches) loop
    if coalesce((item->>'min_amount')::numeric,0) < 0
      or coalesce((item->>'tax_rate')::numeric,0) not between 0 and 100
      or ((item->>'max_amount')::numeric < coalesce((item->>'min_amount')::numeric,0)) then
      raise exception 'Tranche invalide';
    end if;
  end loop;
  delete from public.enterprise_payroll_contributions where enterprise_id = p_enterprise_id;
  delete from public.enterprise_tax_brackets where enterprise_id = p_enterprise_id;
  --  Si une politique RLS a caché des lignes, ne pas prétendre avoir
  --  remplacé la configuration.
  if exists(select 1 from public.enterprise_payroll_contributions where enterprise_id = p_enterprise_id)
    or exists(select 1 from public.enterprise_tax_brackets where enterprise_id = p_enterprise_id) then
    raise exception 'Suppression refusée' using errcode = '42501';
  end if;

  --  ⚠️ L'ORIGINE SE DÉDUIT ICI AUSSI.
  --     · l'appelant fournit 'pays' | 'surcharge' | 'personnalisee' ⇒ on le croit,
  --       le trigger vérifiera la prétention « pays » ;
  --     · l'appelant ne fournit rien ⇒ on regarde si le code existe dans le
  --       modèle du pays. Si oui, c'est une ligne du pays ; sinon, c'est une
  --       création de l'entreprise. On ne met JAMAIS le défaut de colonne
  --       en aveugle : c'est exactement le trou qu'on referme.
  insert into public.enterprise_payroll_contributions(
    enterprise_id, contribution_type, contribution_code, contribution_name, paid_by,
    calculation_method, rate_employee, rate_employer, fixed_amount, calculation_base,
    min_base, max_base, is_mandatory, is_active, display_order, notes, origine, valeur_pays
  )
  select p_enterprise_id,
    coalesce(x->>'contribution_type', x->>'type', 'social'),
    coalesce(x->>'contribution_code', x->>'code'),
    coalesce(x->>'contribution_name', x->>'name', x->>'contribution_code', x->>'code'),
    x->>'paid_by',
    coalesce(x->>'calculation_method', 'percentage'),
    coalesce((x->>'rate_employee')::numeric, 0),
    coalesce((x->>'rate_employer')::numeric, 0),
    coalesce((x->>'fixed_amount')::numeric, 0),
    coalesce(x->>'calculation_base', 'gross_salary'),
    (x->>'min_base')::numeric,
    (x->>'max_base')::numeric,
    coalesce((x->>'is_mandatory')::boolean, false),
    coalesce((x->>'is_active')::boolean, true),
    coalesce((x->>'display_order')::integer, 0),
    x->>'notes',
    case
      when x->>'origine' in ('pays', 'surcharge', 'personnalisee') then x->>'origine'
      when v_pays is not null and exists (
        select 1
          from public.countries_payroll_config c,
               jsonb_array_elements(coalesce(c.default_contributions, '[]'::jsonb)) y
         where c.country_code = v_pays
           and coalesce(y->>'contribution_code', y->>'code')
               = coalesce(x->>'contribution_code', x->>'code')
      ) then 'pays'
      else 'personnalisee'
    end,
    case when x->>'origine' in ('surcharge') then x->'valeur_pays' else null end
    from jsonb_array_elements(p_contributions) x;

  insert into public.enterprise_tax_brackets(
    enterprise_id, bracket_name, min_amount, max_amount, tax_rate,
    fixed_deduction, tax_type, bracket_order, is_active, origine, valeur_pays
  )
  select p_enterprise_id,
    coalesce(x->>'bracket_name', 'Tranche'),
    coalesce((x->>'min_amount')::numeric, 0),
    (x->>'max_amount')::numeric,
    coalesce((x->>'tax_rate')::numeric, 0),
    coalesce((x->>'fixed_deduction')::numeric, 0),
    coalesce(x->>'tax_type', 'irpp'),
    coalesce((x->>'bracket_order')::integer, 0),
    coalesce((x->>'is_active')::boolean, true),
    --  Une tranche n'a pas de « code » : le critère est l'existence d'un
    --  barème pour ce pays. Si le pays n'en fournit aucun, la tranche est
    --  forcément une décision de l'entreprise.
    case
      when x->>'origine' in ('pays', 'surcharge', 'personnalisee') then x->>'origine'
      when v_pays is not null and exists (
        select 1 from public.countries_payroll_config c
         where c.country_code = v_pays
           and jsonb_array_length(coalesce(c.default_tax_brackets, '[]'::jsonb)) > 0
      ) then 'pays'
      else 'personnalisee'
    end,
    case when x->>'origine' = 'surcharge' then x->'valeur_pays' else null end
    from jsonb_array_elements(p_tranches) x;

  if p_country_code is not null then
    update public.enterprises set country_code = p_country_code, currency = p_currency,
      fiscal_country_label = p_fiscal_label where id = p_enterprise_id;
    if not found then raise exception 'Écriture entreprise refusée' using errcode = '42501'; end if;
  end if;
  select id into row_id from public.payroll_settings where enterprise_id = p_enterprise_id for update;
  if row_id is null then
    insert into public.payroll_settings(enterprise_id, custom_tax_rules, created_at, updated_at)
      values(p_enterprise_id, p_rules, now(), now());
  else
    update public.payroll_settings set custom_tax_rules = p_rules, updated_at = now() where id = row_id;
    if not found then raise exception 'Écriture règles refusée' using errcode = '42501'; end if;
  end if;
  return true;
end $function$;

revoke all on function public.paie_remplacer_configuration(uuid, jsonb, jsonb, jsonb, text, text, text) from public;
revoke all on function public.paie_remplacer_configuration(uuid, jsonb, jsonb, jsonb, text, text, text) from anon;
grant execute on function public.paie_remplacer_configuration(uuid, jsonb, jsonb, jsonb, text, text, text) to authenticated;

comment on function public.paie_remplacer_configuration(uuid, jsonb, jsonb, jsonb, text, text, text) is
  'Remplace la configuration fiscale d''une entreprise en une transaction. Depuis
   le 9/12/2026, écrit `origine` : la valeur fournie, sinon « pays » si la règle
   existe vraiment dans le modèle du pays, sinon « personnalisee ». Sans cela,
   le modèle importé héritait du défaut de colonne et survivait à tort au
   changement de pays.';

-- ─── 2. RÉPARER LES LIGNES ÉCRITES ENTRE LE 133 ET MAINTENANT ─────────────
--
--  ⚠️ CRITÈRE STRICT : même code ET mêmes valeurs que le modèle du pays.
--     Une ligne modifiée par l'entreprise a changé une valeur ; elle n'est
--     pas touchée. Le but est de rendre effaçable ce qui EST une copie,
--     pas de rattraper des décisions.
--
--  ⚠️ SECURITY INVOKER : la réparation passe par les RLS de l'appelant.

create or replace function public.encheck_repare_origine_imports(p_entreprise uuid)
returns table (cotisations_reparees integer, tranches_reparees integer)
language plpgsql
security invoker
set search_path to public, pg_temp
as $function$
declare
  v_pays text;
  n_c int := 0;
  n_t int := 0;
begin
  if not coalesce(public.admin_has_access_to_enterprise(p_entreprise), false) then
    raise exception 'Accès administratif refusé' using errcode = '42501';
  end if;

  select e.country_code into v_pays from public.enterprises e where e.id = p_entreprise;
  if v_pays is null then
    raise exception 'Entreprise inconnue';
  end if;

  with modele as (
    select
      coalesce(y->>'contribution_code', y->>'code') as code,
      coalesce(y->>'contribution_name', y->>'name', y->>'contribution_code', y->>'code') as nom,
      coalesce(y->>'paid_by', '') as paid_by,
      coalesce((y->>'rate_employee')::numeric, 0) as rate_employee,
      coalesce((y->>'rate_employer')::numeric, 0) as rate_employer,
      coalesce((y->>'fixed_amount')::numeric, 0) as fixed_amount,
      coalesce(y->>'calculation_method', 'percentage') as calculation_method,
      coalesce(y->>'calculation_base', 'gross_salary') as calculation_base
    from public.countries_payroll_config c,
         jsonb_array_elements(coalesce(c.default_contributions, '[]'::jsonb)) y
    where c.country_code = v_pays
  )
  update public.enterprise_payroll_contributions l
     set origine = 'pays'
    from modele m
   where l.enterprise_id = p_entreprise
     and l.origine = 'personnalisee'
     and l.contribution_code = m.code
     and coalesce(l.contribution_name, '') = m.nom
     and coalesce(l.paid_by, '') = m.paid_by
     and coalesce(l.rate_employee, 0) = m.rate_employee
     and coalesce(l.rate_employer, 0) = m.rate_employer
     and coalesce(l.fixed_amount, 0) = m.fixed_amount
     and coalesce(l.calculation_method, 'percentage') = m.calculation_method
     and coalesce(l.calculation_base, 'gross_salary') = m.calculation_base;
  get diagnostics n_c = row_count;

  --  Tranche : on exige la même borne basse, la même borne haute, le même
  --  taux et le même ordre. C'est une copie exacte, ou ce n'est pas une copie.
  with modele as (
    select
      coalesce((y->>'min_amount')::numeric, 0) as min_amount,
      (y->>'max_amount')::numeric as max_amount,
      coalesce((y->>'tax_rate')::numeric, 0) as tax_rate,
      coalesce((y->>'fixed_deduction')::numeric, 0) as fixed_deduction,
      coalesce((y->>'bracket_order')::integer, 0) as bracket_order
    from public.countries_payroll_config c,
         jsonb_array_elements(coalesce(c.default_tax_brackets, '[]'::jsonb)) y
    where c.country_code = v_pays
  )
  update public.enterprise_tax_brackets b
     set origine = 'pays'
    from modele m
   where b.enterprise_id = p_entreprise
     and b.origine = 'personnalisee'
     and coalesce(b.min_amount, 0) = m.min_amount
     and b.max_amount is not distinct from m.max_amount
     and coalesce(b.tax_rate, 0) = m.tax_rate
     and coalesce(b.fixed_deduction, 0) = m.fixed_deduction
     and coalesce(b.bracket_order, 0) = m.bracket_order;
  get diagnostics n_t = row_count;

  return query select n_c, n_t;
end;
$function$;

revoke all on function public.encheck_repare_origine_imports(uuid) from public;
revoke all on function public.encheck_repare_origine_imports(uuid) from anon;
grant execute on function public.encheck_repare_origine_imports(uuid) to authenticated;

comment on function public.encheck_repare_origine_imports(uuid) is
  'Remet origine = ''pays'' sur les lignes importées du modèle pays qui portent
   encore le défaut « personnalisee ». Ne touche qu''une copie EXACTE (même
   code, mêmes valeurs). Rend le nombre de lignes réparées par table.';

-- ─── 3. CONSTAT, PAS CORRECTION AUTOMATIQUE ───────────────────────────────
--
--  On ne lance PAS la réparation ici. Écrire dans les données métier d'une
--  entreprise demande une décision explicite (règle du 133) ; et en base au
--  9/12/2026, aucune ligne n'est concernée. La fonction existe pour le jour
--  où elle servira, avec une contre-épreuve en transaction annulée.
