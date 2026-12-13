-- ═══════════════════════════════════════════════════════════════════════════
-- 🕰️ DES RÈGLES DE PAIE DATÉES — pour que janvier ne se calcule pas avec la
--    loi de novembre
--
-- LE DÉFAUT, MESURÉ LE 9 DÉCEMBRE 2026
-- ─────────────────────────────────────────────────────────────────────────
-- `countries_payroll_config` porte `effective_date`, `version`, `source`.
-- Et le moteur de paie ne les lit NULLE PART :
--
--     grep "effective_date|\.version" src/services/taxationService.js → 0
--
-- Conséquence, concrète : un bulletin de JANVIER rectifié en NOVEMBRE est
-- calculé avec le barème de novembre. Si la loi a changé entre les deux, le
-- rectificatif est faux — et faux en silence. Un rappel, une régularisation,
-- un contrôle : tous les recalculs d'un mois passé portent ce défaut.
--
-- CE QUE FONT LES ÉDITEURS QUI SAVENT FAIRE
-- ─────────────────────────────────────────────────────────────────────────
-- Une paie de mai utilise les taux de mai ; une correction de mars utilise
-- ceux de mars, la même semaine. Jamais « les derniers ». La règle est
-- sélectionnée par la PÉRIODE DE PAIE, pas par la date du jour.
--
-- ─── CE QUE CETTE MIGRATION FAIT ───────────────────────────────────────────
--
--   ① Une table de versions de la configuration pays, avec une date d'effet
--      et un numéro de version. Chaque version garde sa copie complète :
--      barème, cotisations, règles. Aucune version n'écrase la précédente.
--
--   ② Une fonction `encheck_config_pays_a_la_date(pays, date)` qui rend la
--      version en vigueur POUR CETTE DATE. Règle de résolution ci-dessous.
--
--   ③ Un remplissage initial : la configuration ACTUELLE de chaque pays est
--      enregistrée comme version `1.0`, prenant effet le 1970-01-01
--      (c'est-à-dire « depuis toujours »). Ainsi, dès l'installation,
--      toute date passée résout vers la config d'aujourd'hui — ce qui est
--      exactement le comportement actuel. **Aucun calcul ne change.**
--
-- ─── CE QUE CETTE MIGRATION NE FAIT PAS, ET POURQUOI ──────────────────────
--
--   · Elle ne branche RIEN dans le calcul. `taxationService` continue de lire
--     la config courante. Le branchement est le lot suivant, et il se fera
--     sous garantie : la fonction de résolution rendra, pour « aujourd'hui »,
--     exactement ce que le moteur lit déjà — c'est vérifiable et vérifié.
--   · Elle ne devine pas d'historique. On ne SAIT PAS quelle version
--     s'appliquait en mars 2026 : les colonnes `effective_date` sont vides
--     pour 19 pays sur 22, et « 1.0 » pour tous. Inventer un passé serait
--     pire que l'absence : cela donnerait une fausse preuve. On déclare la
--     version actuelle valable depuis l'origine, et l'on dit que le passé
--     antérieur n'est pas couvert.
--
-- ─── RÈGLE DE RÉSOLUTION (écrite ici, pas dans une tête) ──────────────────
--
--   Pour un pays et une date D :
--     · toutes les versions dont `effective_date <= D` ;
--     · gagne la `effective_date` la plus grande ;
--     · à égalité, la `version` la plus grande (comparaison de texte :
--       « 1.10 » > « 1.9 » serait faux, on compare donc par partie) ;
--     · à égalité, la plus récemment écrite ;
--     · aucune version ⇒ on NE DEVINE PAS : la fonction rend zéro ligne, et
--       c'est à l'appelant de décider et de le dire.
--
--   ⚠️ « Aucune version » n'est pas « la version actuelle ». Confondre les
--     deux ferait exactement le défaut qu'on répare.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. LA TABLE DES VERSIONS ─────────────────────────────────────────────

create table if not exists public.encheck_pays_config_versions (
  id uuid primary key default gen_random_uuid(),
  country_code varchar(3) not null,
  version text not null,
  effective_date date not null,
  --  La copie COMPLÈTE de ce qui s'appliquait. Sans elle, on ne saurait pas
  --  reconstituer un calcul passé : c'est le même principe que l'instantané
  --  gardé dans chaque bulletin, mais au niveau du pays.
  tax_brackets jsonb not null default '[]'::jsonb,
  contributions jsonb not null default '[]'::jsonb,
  calculation_rules jsonb not null default '{}'::jsonb,
  currency varchar(3) null,
  source text null,
  --  ⚠️ Une version ne se réécrit pas : on en ajoute une. La contrainte
  --     empêche un écrasement silencieux par un second import.
  cree_le timestamptz not null default now(),
  cree_par uuid null,
  commentaire text null,
  constraint encheck_pays_version_unique unique (country_code, version, effective_date)
);

comment on table public.encheck_pays_config_versions is
  'Versions datées de la configuration de paie d''un pays. Une version ne se réécrit jamais : on en ajoute une.';

create index if not exists idx_pays_config_versions_resolution
  on public.encheck_pays_config_versions (country_code, effective_date desc);

-- ─── 2. LA RÉSOLUTION PAR DATE ────────────────────────────────────────────

create or replace function public.encheck_config_pays_a_la_date(
  p_pays varchar,
  p_date date
)
returns table (
  version text,
  effective_date date,
  tax_brackets jsonb,
  contributions jsonb,
  calculation_rules jsonb,
  currency varchar(3),
  source text,
  regle_id uuid
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select v.version, v.effective_date, v.tax_brackets, v.contributions,
         v.calculation_rules, v.currency, v.source, v.id
    from public.encheck_pays_config_versions v
   where v.country_code = p_pays
     and v.effective_date <= coalesce(p_date, current_date)
   order by
     v.effective_date desc,
     --  Comparaison de version par PARTIES NUMÉRIQUES : « 1.10 » doit
     --  gagner contre « 1.9 ». Une comparaison de texte dirait le contraire,
     --  et une version 1.10 passerait pour plus ancienne que 1.9.
     string_to_array(v.version, '.')::int[] desc nulls last,
     v.cree_le desc
   limit 1;
$$;

comment on function public.encheck_config_pays_a_la_date(varchar, date) is
  'La configuration de paie en vigueur pour un pays À CETTE DATE. Zéro ligne = on ne sait pas (ne pas inventer de défaut).';

-- ─── 3. LE REMPLISSAGE INITIAL ────────────────────────────────────────────
--
--  ⚠️ ON N'INVENTE AUCUN PASSÉ. On enregistre la configuration ACTUELLE comme
--     version 1.0 valable « depuis l'origine ». C'est la seule affirmation
--     qu'on puisse faire sans mentir : on ne sait pas ce qui s'appliquait
--     avant, mais on sait que le moteur a toujours lu cette config-là.
--     Conséquence : pour toute date passée, la résolution rend exactement
--     ce que le moteur lit aujourd'hui. Aucun calcul ne change.

insert into public.encheck_pays_config_versions (
  country_code, version, effective_date,
  tax_brackets, contributions, calculation_rules, currency, source, commentaire
)
select c.country_code,
       coalesce(nullif(c.version, ''), '1.0'),
       '1970-01-01'::date,
       coalesce(c.default_tax_brackets, '[]'::jsonb),
       coalesce(c.default_contributions, '[]'::jsonb),
       coalesce(c.calculation_rules, '{}'::jsonb),
       c.currency,
       c.source,
       'Remplissage initial du 9/12/2026 : configuration courante déclarée valable depuis l''origine. Le passé antérieur n''est pas couvert.'
  from public.countries_payroll_config c
 where c.is_active is not false
on conflict (country_code, version, effective_date) do nothing;

-- ─── 4. LA GARDE : UNE VERSION NE SE RÉÉCRIT PAS ──────────────────────────
--
--  ⚠️ Même raisonnement que pour les règlements de temps de travail : une
--     version publiée est une preuve de ce qui s'appliquait. La corriger en
--     place réécrirait le passé des bulletins déjà calculés. Pour changer
--     une règle, on AJOUTE une version avec une date d'effet.

create or replace function public.encheck_pays_version_immuable()
returns trigger
language plpgsql
as $function$
begin
  if tg_op = 'UPDATE' then
    --  Seul le commentaire et la source peuvent être précisés après coup :
    --  ce sont des notes, pas la règle elle-même.
    if new.tax_brackets is distinct from old.tax_brackets
       or new.contributions is distinct from old.contributions
       or new.calculation_rules is distinct from old.calculation_rules
       or new.effective_date is distinct from old.effective_date
       or new.version is distinct from old.version then
      raise exception
        'Une version de configuration pays ne se réécrit pas : ajoutez une nouvelle version avec sa date d''effet.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_pays_version_immuable on public.encheck_pays_config_versions;
create trigger trg_pays_version_immuable
  before update on public.encheck_pays_config_versions
  for each row execute function public.encheck_pays_version_immuable();
