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
