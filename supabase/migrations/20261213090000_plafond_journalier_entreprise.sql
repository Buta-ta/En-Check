-- ═══════════════════════════════════════════════════════════════════════════
-- 🚧 ROUND 185 — LE PLAFOND JOURNALIER DE L'ENTREPRISE
-- ═══════════════════════════════════════════════════════════════════════════
--
-- POURQUOI CETTE COLONNE
--
--   Le produit appliquait `overtime_settings.daily_threshold` (8 h au Bénin)
--   comme un SEUIL DE DÉCLENCHEMENT des heures supplémentaires. Or l'article
--   146 de la loi 98-004 ne fixe pas un seuil de déclenchement : il fixe un
--   PLAFOND — « ni plus de douze heures par jour ». Ce sont deux notions
--   différentes, et les confondre a produit ceci sur les données réelles :
--
--     Hippo BIYOKILA, 10/12/2026, 16 h 52 min 46 s pointées
--       → présenté comme « 8 h 52 d'heures sup, dont 6 h 52 à +35 % »
--       → alors que la loi dit : dépassement du plafond de 12 h = 4 h 53
--
--   `daily_threshold` RESTE : c'est le seuil de l'entreprise pour le calcul
--   au jour des pays qui décomptent au jour. On ne le réutilise pas pour le
--   plafond, parce qu'un plafond ne se relève pas alors qu'un seuil, si.
--
-- ⚠️ NULL = « l'entreprise n'a rien fixé ». Elle hérite alors du plafond du
--    pays (12 h au Bénin). NULL n'est PAS zéro : un plafond à zéro
--    signalerait toutes les journées comme illégales.
--
-- ⚠️ LA VALEUR PEUT ÊTRE PLUS BASSE QUE CELLE DU PAYS, JAMAIS PLUS HAUTE.
--    Le contrôle est fait dans `src/services/plafondJournalierPays.js`, pas
--    ici : une contrainte SQL ne connaît pas la fiche pays, qui vit dans le
--    code (`src/data/pays/bj.js`). La base stocke la demande, l'application
--    applique la règle et DIT quand elle refuse de relever le plafond.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.overtime_settings
  add column if not exists plafond_journalier_heures numeric(5, 2);

comment on column public.overtime_settings.plafond_journalier_heures is
  'Plafond journalier fixé par l''entreprise, en heures. NULL = hérite du '
  'plafond du pays (art. 146 du Code du travail béninois : 12 h). Peut être '
  'plus BAS que le plafond légal, jamais plus haut. Distinct de '
  'daily_threshold, qui est un seuil de déclenchement et non un plafond.';

--  Garde-fou de bon sens : un plafond journalier négatif ou nul n'a pas de
--  sens. On ne borne PAS le haut ici (la fiche pays le fait, et elle peut
--  évoluer sans migration).
alter table public.overtime_settings
  drop constraint if exists overtime_settings_plafond_journalier_positif;
alter table public.overtime_settings
  add constraint overtime_settings_plafond_journalier_positif
  check (plafond_journalier_heures is null or plafond_journalier_heures > 0);
