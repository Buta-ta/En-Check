# Critères de test D — garde serveur des lectures historiques

Statut : **critères seulement**. Mécanisme non défini par A à ce jour ; aucun test exécuté ; environnement Supabase isolé absent.
Aucune production, aucun GRANT ajouté ici.

## Constats vérifiés (lecture du SHA `186afd6`)

- `encheck_planning_cases` (`supabase/preparations/horaires/20261217235900_cases_planning_existant.sql`) : RLS activée, `REVOKE ALL` à `public`, `anon`, `authenticated`. Une lecture directe échoue donc avec une erreur de privilège, pas avec zéro ligne. Ce fichier est hors de la chaîne `supabase/migrations`.
- `work_schedules` et `employee_schedules` : `anon` est révoqué en lecture (`20261205000003`, `20261205000004`). `authenticated` n'a **aucune révocation** dans la chaîne, et aucune RLS n'est visible pour ces tables dans le dépôt. Leur comportement réel en production est donc **inconnu depuis le dépôt**.
- Conséquence : un filtre RLS qui masque des lignes sur une lecture directe d'`authenticated` produirait zéro résultat, donc un repli silencieux. C'est le risque que A doit écarter.

## Cas à tester une fois le mécanisme défini (environnement isolé uniquement)

| ID | Lecture directe | Attendu |
|---|---|---|
| G1 | `authenticated` sur table historique, entreprise autorisée | erreur explicite (privilège ou exception), jamais un jeu vide |
| G2 | `authenticated`, entreprise sans ligne historique | même erreur explicite, pas `[]` |
| G3 | `authenticated`, requête couvrant deux entreprises | erreur explicite |
| G4 | `anon` | erreur explicite |
| G5 | rôle propriétaire ou `service_role` (contournement RLS possible) | comportement documenté et testé, à décider par le propriétaire |
| G6 | état ou valeur de type inconnu dans une ligne | refus explicite, pas de lecture par défaut |
| G7 | client hors ligne au format ancien | non arrêtable côté serveur ; exclusion par version à documenter avant activation |

## Règles d'acceptation

- Un test « zéro ligne » ne compte jamais comme preuve de garde : il faut distinguer erreur explicite et résultat vide.
- Chaque cas se joue sur un projet Supabase isolé, avec jetons issus du flux réel et deux entreprises fictives.
- Sans projet isolé : statut `PREUVE NON DISPONIBLE`. PGlite et les stubs ne comptent pas.
- Toute modification de GRANT ou de RLS relève de la décision du propriétaire et d'A, pas de cette matrice.

## Revue D du test `898d1aa` (`scripts/test-postgrest-coupure-lectures.mjs`, branche `arena/329875d3-en-check`)

Statut : **revue par lecture, non rejouée** (binaire PostgREST et module `pg` absents de la sandbox après réinitialisation de `/tmp`).

Ce que le test prouve :
- La logique de la RPC fictive `garde_test_horaire` : acteur sans accès refusé (42501) ; entreprise `historique` relue ;
  `nouveau` et `état inconnu` refusés explicitement. Cela vaut pour la logique de la fonction, dans une fixture.

Ce que le test ne prouve pas :
1. **Les 403 des lectures directes viennent de l'absence de GRANT**, pas d'une garde. La fixture crée les tables sans aucun
   GRANT au rôle client (le commentaire l.103-104 le reconnaît). Le test ne distingue donc pas une garde d'un privilège
   par défaut. Les cas « périmètre mixte » et « relation imbriquée » tombent pour la même raison.
2. **Aucune RLS n'est activée** sur les tables de la fixture. Le test n'exerce donc aucun mécanisme RLS, alors que la
   question posée était précisément de savoir si une politique peut faire échouer explicitement une lecture.
3. **Le « contre-exemple G5 » repose sur la propriété de la table**, pas sur `BYPASSRLS` : sans RLS, n'importe quel rôle
   disposant de SELECT lirait. Le commentaire l.97 et la sortie l.145 mélangent les deux mécanismes.
4. **La base réelle est inconnue depuis le dépôt** : aucune révocation de SELECT à `authenticated` n'apparaît dans la
   chaîne. Si `authenticated` a SELECT en production, les 403 de la fixture ne disent rien de la production.
5. L'identité est simulée par un JWT signé localement ; ce n'est pas Supabase Auth.

Ce qui manque pour une preuve utilisable :
- un jeu de privilèges reproduisant la base réelle (lecture seule du schéma et des GRANT réellement appliqués,
  sur un environnement isolé) ;
- des cas avec RLS **activée** sur les tables, avec une politique qui lève une exception explicite (et non qui masque) ;
- la décision sur le rôle propriétaire et `service_role` (G5), testée avec RLS forcée si nécessaire ;
- la révocation de SELECT, si retenue, n'est pas testable sans migrer d'abord les anciens clients : décision A/propriétaire.

Statut des cas G1 à G7 après revue : **toujours PREUVE NON DISPONIBLE** ; G1 à G4 sont seulement cohérents avec la fixture.
