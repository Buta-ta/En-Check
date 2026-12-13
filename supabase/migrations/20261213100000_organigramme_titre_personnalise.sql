-- ═══════════════════════════════════════════════════════════════════════════
--  LE TITRE DE L'ORGANIGRAMME PEUT SE RÉÉCRIRE (13/12/2026)
--
--  Demande : « je veux la possibilité de changer ces titres “Chef d'équipe”
--  etc. que tu attribues auto ».
--
--  ⚠️ POURQUOI UNE COLONNE, ET PAS UNE SIMPLE PRÉFÉRENCE D'ÉCRAN
--     Le titre décrit une personne à un moment donné : « Direction »,
--     « Chef d'équipe », « Responsable de site » ne se déduisent pas
--     toujours du nombre d'étages. S'il ne vivait que dans le navigateur,
--     il disparaîtrait au changement de poste, et le PDF envoyé en réunion
--     porterait le titre automatique pendant que l'écran afficherait le bon.
--     Il vit donc avec la personne.
--
--  ⚠️ NULL = PAS DE TITRE CHOISI, DONC TITRE AUTOMATIQUE.
--     On n'écrit pas « Direction » par défaut : le calcul actuel
--     (`libelleNiveau(profondeur)`) continue de répondre, et il suit la
--     hiérarchie quand elle change. Écrire une valeur figée ferait mentir
--     la carte le jour où la personne change d'étage.
--
--  ⚠️ LA LONGUEUR EST BORNÉE. Un titre se lit SUR UNE CARTE de 208 px.
--     60 caractères tiennent sur deux lignes ; au-delà, il est tronqué à
--     l'affichage et ne sert plus à rien. On refuse à l'écriture plutôt
--     que de laisser entrer une valeur qui ne s'affichera jamais.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.employees
  add column if not exists org_title varchar(60);

comment on column public.employees.org_title is
  'Titre affiché sur la carte de l''organigramme. NULL = titre déduit de la profondeur (libelleNiveau).';

--  Une chaîne vide n'est pas un titre : c'est un effacement déguisé. On la
--  ramène à NULL pour que « pas de titre » n'ait qu'une seule écriture.
alter table public.employees
  drop constraint if exists employees_org_title_non_vide;
alter table public.employees
  add constraint employees_org_title_non_vide
  check (org_title is null or length(btrim(org_title)) > 0);

--  Le titre se modifie depuis l'organigramme, par la fiche : la policy
--  d'écriture existante sur `employees` suffit, aucune n'est ajoutée ici.
--  On rappelle seulement que la lecture est déjà couverte — pas de policy
--  en double, qui se contredirait le jour où l'une change.
