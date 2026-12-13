-- supabase/migrations/20261212090000_pays_obligatoire_entreprise.sql
-- ═══════════════════════════════════════════════════════════════════════════
--  🌍 LE PAYS EST LA RACINE — IL DEVIENT OBLIGATOIRE
--
--  DÉCISION DU FONDATEUR (round 148) :
--    « il faut d'abord des règles pays pour tout. Et il doit être obligatoire
--      chez En-Check qu'une entreprise se réfère à un pays car c'est de là que
--      va découler toutes les règles légales de fonctionnement. »
--
--  CE QUI ÉTAIT FAUX AVANT CETTE MIGRATION (mesuré sur la base de production
--  le 24/10/2026) :
--    · `enterprises.country_code` était NULLABLE ;
--    · son DÉFAUT était `'CMR'` (Cameroun) ;
--    · aucune clé étrangère ne le reliait au référentiel des pays.
--
--  Conséquence mesurée : une entreprise créée sans choisir de pays devenait
--  camerounaise SANS QUE PERSONNE NE L'AIT DÉCIDÉ. Le barème fiscal, la
--  devise, les majorations d'heures supplémentaires et les jours fériés
--  étaient alors ceux du Cameroun. Un pays par défaut n'est pas une règle :
--  c'est un pari.
--
--  ⚠️ `'CMR'` n'est même pas le format utilisé ailleurs : le référentiel
--     emploie `CM` (ISO 3166-1 alpha-2). Le défaut désignait un pays
--     INEXISTANT dans `countries_payroll_config`. Le produit normalise
--     (`normaliserPays` / `memePays`), le défaut de la base, non.
--
--  CE QUE FAIT CETTE MIGRATION — DANS CET ORDRE, ET RIEN DE PLUS
--    1. reprendre les devises manquantes depuis le référentiel pays ;
--    2. supprimer le défaut `'CMR'` (ne plus jamais deviner) ;
--    3. rendre la colonne NOT NULL ;
--    4. rattacher le pays au référentiel par clé étrangère.
--
--  CE QU'ELLE NE FAIT PAS — ET POURQUOI
--    · Elle NE TOUCHE PAS aux règles de temps de travail
--      (`src/lib/reglesPays.js`). Le Bénin y est `CONFLIT` (35 % ou 30 % au
--      delà de la 48e heure) et AUCUN pays n'est `VERIFIE`. Rendre le pays
--      obligatoire ne suppose pas que sa règle soit validée : cela garantit
--      seulement qu'on sait DE QUEL PAYS on parle. Les deux chantiers sont
--      distincts, et les confondre bloquerait tous les bulletins.
--    · Elle N'IMPOSE AUCUNE VALEUR aux entreprises existantes : un pays ne
--      se déduit pas d'une adresse. Si une ligne n'a pas de pays, la
--      migration ÉCHOUE avec la liste des coupables plutôt que d'en inventer
--      un.
-- ═══════════════════════════════════════════════════════════════════════════

do $$
declare
  sans_pays text;
  nb_sans_pays integer;
begin
  -- ⚠️ AUCUN PAYS PAR DÉFAUT, JAMAIS. On refuse plutôt que de deviner.
  select
    count(*),
    coalesce(string_agg(name, ', ' order by name), '')
  into nb_sans_pays, sans_pays
  from public.enterprises
  where country_code is null or btrim(country_code) = '';

  if nb_sans_pays > 0 then
    raise exception
      'PAYS MANQUANT : % entreprise(s) sans pays (%). Le pays conditionne le barème, la devise, les majorations et les jours fériés : il ne peut pas être déduit. Renseignez-le avant de rejouer cette migration.',
      nb_sans_pays, sans_pays;
  end if;
end $$;

-- ── 1. LA DEVISE SE DÉDUIT DU PAYS, PAS L'INVERSE ───────────────────────────
--  Une entreprise dont la devise contredit son pays produirait des bulletins
--  dans la mauvaise monnaie. On ne corrige QUE le cas vide : une devise
--  délibérément différente (dollarisation, par exemple) reste un choix.
update public.enterprises e
   set currency = c.currency
  from public.countries_payroll_config c
 where c.country_code = e.country_code
   and (e.currency is null or btrim(e.currency) = '');

-- ── 2. PLUS AUCUN PAYS PAR DÉFAUT ───────────────────────────────────────────
alter table public.enterprises
  alter column country_code drop default;

-- ── 3. LE PAYS DEVIENT OBLIGATOIRE ──────────────────────────────────────────
alter table public.enterprises
  alter column country_code set not null;

comment on column public.enterprises.country_code is
  'Pays de rattachement légal (ISO 3166-1 alpha-2). OBLIGATOIRE depuis le '
  'round 148 : toutes les règles légales (fiscalité, devise, majorations, '
  'jours fériés, temps de travail) découlent de ce pays. Aucun défaut : un '
  'pays ne se devine pas.';

-- ── 4. LE PAYS DOIT EXISTER DANS LE RÉFÉRENTIEL ─────────────────────────────
--  Une entreprise ne peut pas se rattacher à un pays dont le produit ne
--  connaît ni le barème ni la devise.
alter table public.enterprises
  add constraint enterprises_country_code_fkey
  foreign key (country_code)
  references public.countries_payroll_config (country_code)
  on update cascade
  on delete restrict;
