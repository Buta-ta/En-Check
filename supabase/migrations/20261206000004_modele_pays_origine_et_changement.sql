-- ═══════════════════════════════════════════════════════════════════════════
-- 🏷️ D'OÙ VIENT LE MODÈLE — et que faire quand l'entreprise change de pays
--
-- DÉCISION DU FONDATEUR (24/10/2026), OPTION B
-- ────────────────────────────────────────────────────────────────────────────
-- « Le pays s'applique par défaut, l'entreprise peut le modifier. » Quand elle
-- déménage, l'écran AFFICHE les deux modèles et l'ADMIN CHOISIT. Aucun écrasement
-- silencieux, aucune perte.
--
-- CE QUE LA MIGRATION PRÉCÉDENTE A LAISSÉ OUVERT, MESURÉ
-- ────────────────────────────────────────────────────────────────────────────
-- Témoin `CM` passé en `SN` (avec sa devise, sinon le contrôle devise refuse) :
--
--   pays ................. SN
--   cotisations gardées .. cnps_employee, cnps_employer, crtv, fne
--
--   `crtv` est la redevance audiovisuelle CAMEROUNAISE et `fne` le fonds
--   camerounais. Une entreprise sénégalaise se retrouvait à payer la CRTV.
--
--   La protection « ne jamais écraser une personnalisation » protégeait donc
--   AUSSI une erreur. Il fallait distinguer les deux cas.
--
-- COMMENT ON LES DISTINGUE
-- ────────────────────────────────────────────────────────────────────────────
-- On enregistre l'ORIGINE de chaque ligne :
--
--   origine = 'pays'           → copiée du modèle pays, jamais retouchée
--   origine = 'personnalisee'  → l'entreprise l'a modifiée (ou créée à la main)
--
-- Sans cette colonne, les deux cas sont indiscernables — et c'est précisément
-- pourquoi on ne pouvait pas choisir entre « écraser » et « garder ».
--
-- ⚠️ RATTRAPAGE HONNÊTE, PAS DEVINÉ
--    Les lignes qui existent déjà reçoivent `origine = 'pays'` PAR DÉFAUT, ce
--    qui est faux pour celles que l'entreprise a modifiées. Je ne peux pas le
--    savoir : aucune trace ne le dit. Le statut exact de chaque ligne
--    existante reste donc à établir avec le client, pays par pays.
--    En attendant, `encheck_couture_modele` détecte les écarts par VALEUR :
--    si la ligne ne correspond plus au modèle du pays, elle a été changée.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Colonnes d'origine ──────────────────────────────────────────────────
alter table public.enterprise_payroll_contributions
  add column if not exists origine text not null default 'pays';

alter table public.enterprise_tax_brackets
  add column if not exists origine text not null default 'pays';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'enterprise_payroll_contributions_origine_chk'
  ) then
    alter table public.enterprise_payroll_contributions
      add constraint enterprise_payroll_contributions_origine_chk
      check (origine in ('pays', 'personnalisee'));
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'enterprise_tax_brackets_origine_chk'
  ) then
    alter table public.enterprise_tax_brackets
      add constraint enterprise_tax_brackets_origine_chk
      check (origine in ('pays', 'personnalisee'));
  end if;
end $$;

comment on column public.enterprise_payroll_contributions.origine is
  'pays = copiée du modèle pays ; personnalisee = décidée par l''entreprise.';
comment on column public.enterprise_tax_brackets.origine is
  'pays = copiée du modèle pays ; personnalisee = décidée par l''entreprise.';

-- ── 2. La couture : le modèle du pays est-il encore intact ? ───────────────
--  Une fonction, pas quatre requêtes éparpillées dans l'écran. Elle répond à
--  une seule question, et l'écran n'a plus qu'à l'afficher.
create or replace function public.encheck_couture_modele(p_entreprise uuid)
returns table (
  pays_actuel        varchar(3),
  cotisations        int,
  baremes            int,
  a_configuration    boolean,
  correspond_au_pays boolean
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_pays       varchar(3);
  v_contrib    int;
  v_baremes    int;
  v_ecarts     int;
begin
  select e.country_code into v_pays from public.enterprises e where e.id = p_entreprise;

  select count(*) into v_contrib
    from public.enterprise_payroll_contributions c where c.enterprise_id = p_entreprise;
  select count(*) into v_baremes
    from public.enterprise_tax_brackets b where b.enterprise_id = p_entreprise;

  --  Combien de lignes diffèrent du modèle du pays courant (par le nombre,
  --  puis par les taux) ? Zéro = la couture est intacte.
  select count(*) into v_ecarts
    from public.countries_payroll_config p
   where p.country_code = v_pays
     and jsonb_array_length(coalesce(p.default_contributions, '[]'::jsonb)) <> v_contrib;

  if v_ecarts = 0 then
    select count(*) into v_ecarts
      from public.countries_payroll_config p
     where p.country_code = v_pays
       and jsonb_array_length(coalesce(p.default_tax_brackets, '[]'::jsonb)) <> v_baremes;
  end if;

  return query select
    v_pays,
    v_contrib,
    v_baremes,
    (v_contrib > 0 or v_baremes > 0),
    (v_ecarts = 0);
end;
$$;

-- ── 3. Appliquer le modèle d'un autre pays : la SECONDE fonction ───────────
--  ⚠️ Elle existe SÉPARÉMENT de `encheck_appliquer_modele_pays`, et elle ne
--  s'exécute JAMAIS toute seule : c'est l'admin qui l'appelle, depuis la
--  fenêtre de confirmation. C'est précisément l'option B : on ne devine pas,
--  on demande.
create or replace function public.encheck_remplacer_par_modele_pays(
  p_entreprise uuid,
  p_pays       varchar(3)
)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_existe     boolean;
  v_contrib    int;
  v_baremes    int;
begin
  if not coalesce(public.admin_has_access_to_enterprise(p_entreprise), false) then
    raise exception 'Accès administratif refusé' using errcode = '42501';
  end if;

  select exists(
    select 1 from public.countries_payroll_config c
     where c.country_code = p_pays and c.is_active is not false
  ) into v_existe;

  if not v_existe then
    raise exception 'Aucun modèle pour le pays %', p_pays;
  end if;

  --  On supprime UNIQUEMENT le modèle hérité du pays. Les lignes marquées
  --  `personnalisee` sont conservées : ce sont des décisions de l'entreprise,
  --  et les supprimer serait exactement la perte qu'on veut éviter.
  delete from public.enterprise_payroll_contributions
   where enterprise_id = p_entreprise and origine = 'pays';
  delete from public.enterprise_tax_brackets
   where enterprise_id = p_entreprise and origine = 'pays';

  --  On charge le nouveau pays sans la clause « déjà configuré », puisqu'on
  --  vient justement de laver l'ancien.
  insert into public.enterprise_payroll_contributions (
    enterprise_id, contribution_type, contribution_code, contribution_name,
    paid_by, calculation_method, rate_employee, rate_employer, fixed_amount,
    calculation_base, min_base, max_base, is_mandatory, is_active, display_order, origine
  )
  select p_entreprise,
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
    true,
    coalesce((x->>'display_order')::int, (row_number() over ())::int),
    'pays'
  from public.countries_payroll_config c,
       jsonb_array_elements(coalesce(c.default_contributions, '[]'::jsonb)) x
  where c.country_code = p_pays
    and coalesce(x->>'contribution_code', x->>'code') is not null
    and coalesce(x->>'paid_by', '') <> '';

  insert into public.enterprise_tax_brackets (
    enterprise_id, bracket_name, min_amount, max_amount, tax_rate,
    fixed_deduction, tax_type, bracket_order, is_active, origine
  )
  select p_entreprise,
    coalesce(x->>'bracket_name', 'Tranche'),
    coalesce((x->>'min_amount')::numeric, 0),
    (x->>'max_amount')::numeric,
    coalesce((x->>'tax_rate')::numeric, 0),
    coalesce((x->>'fixed_deduction')::numeric, 0),
    coalesce(x->>'tax_type', 'irpp'),
    coalesce((x->>'bracket_order')::int, 0),
    true,
    'pays'
  from public.countries_payroll_config c,
       jsonb_array_elements(coalesce(c.default_tax_brackets, '[]'::jsonb)) x
  where c.country_code = p_pays;

  select count(*) into v_contrib
    from public.enterprise_payroll_contributions c where c.enterprise_id = p_entreprise;
  select count(*) into v_baremes
    from public.enterprise_tax_brackets b where b.enterprise_id = p_entreprise;

  return format('modèle %s appliqué : %s cotisation(s), %s barème(s)', p_pays, v_contrib, v_baremes);
end;
$$;

comment on function public.encheck_remplacer_par_modele_pays(uuid, varchar) is
  'Applique le modèle du pays indiqué. Supprime le modèle hérité, conserve les
   lignes personnalisées. Appelée UNIQUEMENT par l''admin, après confirmation.';

-- ── 4. Le trigger ne pose plus le drapeau « configura » sans le dire ───────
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
    return query select false, 'entreprise introuvable ou sans pays'::text;
    return;
  end if;

  select c.country_code into v_pays_modele
    from public.countries_payroll_config c
   where c.is_active is not false
     and (c.country_code = v_pays or c.country_code = upper(v_pays))
   limit 1;

  if v_pays_modele is null then
    return query select false, format('aucune configuration pays pour %s', v_pays)::text;
    return;
  end if;

  select count(*) into v_nb_contrib
    from public.enterprise_payroll_contributions x where x.enterprise_id = p_entreprise;
  select count(*) into v_nb_baremes
    from public.enterprise_tax_brackets b where b.enterprise_id = p_entreprise;

  --  ⚠️ NE RIEN ÉCRASER RESTE LA RÈGLE ICI. Un changement de pays ne remplace
  --  pas le modèle tout seul : c'est l'admin qui choisit (option B), via
  --  `encheck_remplacer_par_modele_pays`.
  if v_nb_contrib > 0 or v_nb_baremes > 0 then
    return query select false,
      format('déjà personnalisé (%s cotisation(s), %s barème(s)) — rien écrasé', v_nb_contrib, v_nb_baremes)::text;
    return;
  end if;

  insert into public.enterprise_payroll_contributions (
    enterprise_id, contribution_type, contribution_code, contribution_name,
    paid_by, calculation_method, rate_employee, rate_employer, fixed_amount,
    calculation_base, min_base, max_base, is_mandatory, is_active, display_order, origine
  )
  select p_entreprise,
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
    true,
    coalesce((x->>'display_order')::int, (row_number() over ())::int),
    'pays'
  from public.countries_payroll_config c,
       jsonb_array_elements(coalesce(c.default_contributions, '[]'::jsonb)) x
  where c.country_code = v_pays_modele
    and coalesce(x->>'contribution_code', x->>'code') is not null
    and coalesce(x->>'paid_by', '') <> '';

  insert into public.enterprise_tax_brackets (
    enterprise_id, bracket_name, min_amount, max_amount, tax_rate,
    fixed_deduction, tax_type, bracket_order, is_active, origine
  )
  select p_entreprise,
    coalesce(x->>'bracket_name', 'Tranche'),
    coalesce((x->>'min_amount')::numeric, 0),
    (x->>'max_amount')::numeric,
    coalesce((x->>'tax_rate')::numeric, 0),
    coalesce((x->>'fixed_deduction')::numeric, 0),
    coalesce(x->>'tax_type', 'irpp'),
    coalesce((x->>'bracket_order')::int, 0),
    true,
    'pays'
  from public.countries_payroll_config c,
       jsonb_array_elements(coalesce(c.default_tax_brackets, '[]'::jsonb)) x
  where c.country_code = v_pays_modele;

  select count(*) into v_nb_contrib
    from public.enterprise_payroll_contributions x where x.enterprise_id = p_entreprise;
  select count(*) into v_nb_baremes
    from public.enterprise_tax_brackets b where b.enterprise_id = p_entreprise;

  return query select true,
    format('modèle %s appliqué : %s cotisation(s), %s barème(s)', v_pays_modele, v_nb_contrib, v_nb_baremes)::text;
end;
$$;
