-- ═══════════════════════════════════════════════════════════════════════════
-- ⚖️ ROUGE 4 — LA PÉRIODE D'ESSAI, ENREGISTRÉE
-- ═══════════════════════════════════════════════════════════════════════════
--
-- POURQUOI CES DEUX COLONNES
--
--   `controlerEssai` (src/lib/contratTravail.js) savait depuis R1 confronter
--   une durée d'essai aux trois limites de la CCT 2005 (art. 9 : 15 jours pour
--   les occasionnels, 30 pour les employés et ouvriers, 90 pour les cadres et
--   agents de maîtrise). Il n'existait AUCUNE colonne pour l'emmagasiner.
--
--   La fiche salarié enregistrait le type de contrat, la date d'embauche, la
--   date de fin : tout ce qu'il faut pour un CDD. Rien pour l'essai. Un
--   contrôle dont la donnée ne peut pas exister ne s'exécute jamais — c'est
--   précisément ce qui s'est produit.
--
-- ⚠️ `essai_jours` NULL ≠ 0
--    NULL = « personne n'a renseigné la durée ». 0 voudrait dire « il n'y a
--    pas d'essai », ce qui est une affirmation, pas une absence. Le contrôle
--    doit pouvoir distinguer les deux : sur NULL il ne dit rien, sur 0 il
--    constate l'absence d'essai.
--
-- ⚠️ `essai_renouvele` DÉFAUT FALSE, ET PAS NULL
--    L'article 9 de la CCT interdit le renouvellement d'un essai de CDD. Un
--    booléen à trois états (vrai / faux / inconnu) aurait obligé le contrôle à
--    traiter un troisième cas qu'aucun écran ne sait saisir. La fiche pose
--    « non » par défaut ; c'est une donnée de saisie, pas une vérité légale.
--
-- ⚠️ CE N'EST PAS UNE COLONNE DE PAIE
--    Elle ne change aucun bulletin. Elle rend seulement le contrôle possible.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.employees
  add column if not exists essai_jours integer,
  add column if not exists essai_renouvele boolean not null default false;

comment on column public.employees.essai_jours is
  'Durée de la période d''essai, en jours. NULL = non renseignée (le produit '
  'ne contrôle rien) ; 0 = pas d''essai. Confrontée par controlerEssai() aux '
  'limites de la CCT 2005 art. 9 : 15 j (occasionnel), 30 j (exécution), '
  '90 j (maîtrise).';

comment on column public.employees.essai_renouvele is
  'L''essai a-t-il été renouvelé ? Un essai de CDD n''est PAS renouvelable '
  '(CCT 2005 art. 9) : le contrôle le signale même si la durée totale reste '
  'sous la limite.';

--  Une durée d'essai négative n'a pas de sens ; au-delà de 365 jours elle ne
--  relève plus d'un essai mais d'un autre contrat. On borne à la saisie, pas
--  au droit : le droit est dit par le contrôle, avec son article.
alter table public.employees
  drop constraint if exists employees_essai_jours_bornes;
alter table public.employees
  add constraint employees_essai_jours_bornes
  check (essai_jours is null or (essai_jours >= 0 and essai_jours <= 365));

-- ⚠️ PAS DE `grant` ICI : les colonnes d'une table déjà lue par
--    `authenticated` héritent des privilèges de la table. En ajouter un
--    laisserait croire à une règle d'accès nouvelle, et le prochain lecteur
--    chercherait la politique RLS qui va avec — elle n'existe pas, parce que
--    la politique de `employees` couvre déjà ces colonnes.
