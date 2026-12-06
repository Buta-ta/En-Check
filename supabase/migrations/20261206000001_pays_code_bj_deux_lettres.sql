-- ═══════════════════════════════════════════════════════════════════════════
-- 🇧🇯 LE BÉNIN S'ÉCRIT `BJ`, PAS `BEN` — alignement sur ISO 3166-1 alpha-2
--
-- DÉCISION DU FONDATEUR (24/10/2026) : « le Bénin doit être en BJ et pas en BEN ».
--
-- CE QUI ÉTAIT CASSÉ
-- ────────────────────────────────────────────────────────────────────────────
-- La base parlait DEUX langues en même temps, et personne ne s'en apercevait :
--
--   public_holidays.country_code ............ BJ  (11 lignes)  ← 2 lettres
--   connection_logs.country_code ............. BJ  (161 lignes) ← 2 lettres
--   landing_page_visits.country_code ......... BJ  (210 lignes) ← 2 lettres
--   enterprises.country_code ................. BEN (1 ligne)    ← 3 lettres
--   countries_payroll_config.country_code .... BEN (1 ligne)    ← 3 lettres
--
-- Le code applicatif ne contenait AUCUN `'BEN'` en dur (vérifié : `grep`
-- sur src/ → 0 hors tests). Le problème était donc PUREMENT en données.
--
-- LA CONSÉQUENCE MÉTIER
-- ────────────────────────────────────────────────────────────────────────────
-- `modelesFeries.js` (le modèle de jours fériés) est indexé par clé à DEUX
-- lettres : `BJ`. `modeleFeries('BEN')` renvoie `null`.
--
-- Sur la page « Jours fériés », la liste des pays proposés est construite
-- ainsi (JoursFeries.jsx:467) :
--
--     ...globalHolidays.map(h => h.country_code).filter(Boolean),
--     ...paysAvecModele().map(m => m.code),
--
-- `BEN` (venu des fériés) et `BJ` (venu du modèle) s'y affichaient donc comme
-- DEUX pays distincts, dont un seul savait proposer les fêtes.
--
-- CE QUE CETTE MIGRATION FAIT — ET NE FAIT PAS
-- ────────────────────────────────────────────────────────────────────────────
--   FAIT : `countries_payroll_config` BEN → BJ  (la liste de la page paie)
--   FAIT : `enterprises`             BEN → BJ  (le pays de l'entreprise)
--   NE FAIT PAS : `country_currency_reference`, `connection_logs`,
--                 `landing_page_visits`, `allowance_type_templates`,
--                 `deduction_type_templates`
--
--   Raison : `country_currency_reference` n'est lu par AUCUN code applicatif
--   (vérifié : `grep -rn "country_currency_reference" src/` → seulement un
--   commentaire dans currencyService.js). Les trois autres tables portent
--   déjà des codes à deux lettres, et les modèles de primes/retenues sont
--   indexés sur `ALL`. Les toucher n'apporterait rien et créerait un risque.
--
-- AUCUNE CLÉ ÉTRANGÈRE NE LIE CES TABLES (vérifié sur information_schema) :
-- la réécriture ne peut donc pas produire d'orphelin.
--
-- ⚠️ CE QUE CETTE MIGRATION NE PROUVE PAS : elle ne valide AUCUN taux, AUCUNE
--    durée légale, AUCUN régime. Elle aligne une nomenclature. La fiche
--    « BEN → BJ » de temps de travail reste `A_CONFIRMER` côté métier.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. La liste des pays de la page paie ────────────────────────────────────
-- `country_code` porte une contrainte UNIQUE : la garde `NOT EXISTS` évite
-- l'échec si une ligne `BJ` était déjà présente dans un autre environnement.
update public.countries_payroll_config
   set country_code = 'BJ',
       updated_at   = now()
 where country_code = 'BEN'
   and not exists (
     select 1 from public.countries_payroll_config where country_code = 'BJ'
   );

-- ── 2. Le pays déclaré par l'entreprise ─────────────────────────────────────
-- Aucune contrainte d'unicité sur ce pays : deux entreprises peuvent être au
-- Bénin. La réécriture est donc directe.
update public.enterprises
   set country_code = 'BJ'
 where country_code = 'BEN';

-- ── 2 bis. ⚠️ NE PAS MIGRER LES AUTRES PAYS ────────────────────────────────
--
-- LE PIÈGE, RENCONTRÉ EN PRODUCTION LE 24/10/2026
-- ────────────────────────────────────────────────────────────────────────────
-- Après avoir migré le Bénin, j'ai voulu « faire propre » et aligner les quatre
-- autres entreprises sur deux lettres (`CMR`→`CM`, `SEN`→`SN`, `COG`→`CG`).
-- Résultat mesuré : ces QUATRE entreprises ont perdu leur configuration
-- fiscale — `countries_payroll_config` ne contient que `BJ` en deux lettres,
-- les autres pays y restent en TROIS lettres. La jointure
-- `enterprises.country_code = countries_payroll_config.country_code` ne
-- trouvait plus rien :
--
--   ANN-TEST / PHAR050 / PICE480 / TECH406 → nom_pays = (CONFIG INTROUVABLE)
--
-- Réparation appliquée immédiatement (retour aux trois lettres), puis vérifiée :
-- 5 entreprises, 0 sans configuration.
--
-- LA LEÇON
-- ────────────────────────────────────────────────────────────────────────────
-- Le Bénin n'était pas un cas isolé d'une convention « trois lettres » :
-- c'était le SEUL pays dont la liste paie et les jours fériés divergeaient.
-- La migration correcte ne réécrit donc QUE le Bénin. Un alignement
-- « tout en deux lettres » exige d'abord de migrer `countries_payroll_config`
-- pour les 21 autres pays — chantier distinct, non demandé, non fait.
--
-- ⚠️ Si un jour ce chantier est ouvert, l'ordre est :
--      1. migrer `countries_payroll_config` ENTIÈREMENT ;
--      2. puis migrer `enterprises` ;
--      3. jamais l'inverse, jamais partiellement.
--
-- Ce commentaire reste ici pour que personne ne refasse l'erreur.

-- ── 3. Contrôle : plus aucun BEN dans le périmètre paie ─────────────────────
do $$
declare
  restant_config int;
  restant_entre  int;
begin
  select count(*) into restant_config
    from public.countries_payroll_config where country_code = 'BEN';
  select count(*) into restant_entre
    from public.enterprises where country_code = 'BEN';

  if restant_config > 0 or restant_entre > 0 then
    raise exception
      'Réécriture incomplète : % ligne(s) BEN dans countries_payroll_config, % dans enterprises',
      restant_config, restant_entre;
  end if;

  raise notice 'Bénin aligné sur BJ — 0 BEN restant dans le périmètre paie.';
end $$;
