# Contre-vérification statique de la matrice Auth/RLS sur le SHA d'ensemble `6a9cecd9c055133232aee0d30070e812047ed6ef`

Portée : **statique uniquement**. Aucune exécution SQL, aucun appel RPC, aucun projet Supabase, aucune production.
Matrice contrôlée : `MATRICE-AUTH-RLS.md` (commit `b0441477`, branche `arena/a92316b2-en-check`).
Statut global : **PREUVE NON DISPONIBLE** pour les 17 cas (environnement Auth/RLS isolé absent).

## 1. Intégrité des migrations sources

Les neuf migrations pertinentes sont **identiques** entre `3a6fc8d` et `6a9cecd` (`git diff --quiet`) :
identité admin (`20261025000009`, `…000010`), pointage (`20261025000015`, `20261026000016`), fiche
(`20261215212551`), pauses par jeton (`20261217183544`), moteur (`20261217212049`), semaine (`20261217220000`, `20261217230000`).
Le SHA contient 156 migrations.

## 2. Grants vérifiés dans le SHA

| RPC | Grant / revoke (fichier:ligne) | Conforme à la matrice |
|---|---|---|
| `encheck_fiche_horaire_lire` | revoke public, anon ; grant `authenticated` (`20261215212551`:37-38) | oui (F1–F7) |
| `encheck_semaine_prototype_ecrire` | revoke public, anon, authenticated (`20261217220000`:56 ; aussi `20261217212049`:168) | oui (E1–E2) |
| `encheck_semaine_reprendre_general` | revoke public, anon, authenticated (`20261217230000`:29) | oui (E3) |
| `encheck_semaine_pause_session_salarie` / `_borne` | grant `anon`, `authenticated` (`20261217183544`:46-47 ; `20261217212049`:1146) | oui (P1–P4, B1–B3) |

## 3. Prérequis de garde présents dans la chaîne du SHA

`current_admin_id`, `admin_has_access_to_enterprise`, `encheck_admin_channel_allowed` (`20261025000009`) ;
`encheck_custom_role_id`, `encheck_custom_has_permission` (`20261025000010`, `20261214090000`) ;
`encheck_mfa_access_allowed` (`20261026000019_admin_mfa_obligation`) ;
`encheck_fiche_planning_autorise` (`20261215234304`) ; `encheck_employe_profil` (`20261025000015`) ;
`encheck_borne_scope` (`20261026000016`) ; `encheck_mode_pause_interne` (`20261217170550`, `20261217171338`).
Définitions présentes dans la chaîne, **non exécutées** : la présence statique ne prouve pas le comportement.

## 4. Constat nouveau : éditeur de recette et RPC révoquées

- `supabase/preparations/horaires/editeurSemaine.js` appelle `client.rpc('encheck_semaine_prototype_ecrire')`
  et `client.rpc('encheck_semaine_reprendre_general')`. Ces deux RPC sont **révoquées pour `authenticated`**.
  Un client connecté recevrait donc un refus de privilège, que l'éditeur transforme en « Planning indisponible ».
- Les appels de l'éditeur sont montés seulement quand le drapeau `semaineVersionneeInterne` est actif :
  `PlanningDepuisFiche.jsx` (l.34, l.95) et `Planning.jsx` (l.6240). Le mode est limité à la recette interne.
- L'éditeur appelle aussi `encheck_semaine_prototype_editeur`, `encheck_exception_prototype_editeur` et
  `encheck_exception_prototype_annuler`, qui ne figurent **pas** dans la matrice.
- Lecture : soit les RPC d'écriture doivent être appelables par un rôle précis (décision propriétaire), soit
  l'éditeur ne peut pas réussir par le chemin client actuel. **Aucun grant n'a été modifié ici.**

## 5. Points de la matrice à compléter

- Ajouter les cas de l'éditeur (`…_editeur`, `…_annuler`) avec leurs grants réels.
- Ajouter un cas « éditeur recette avec `authenticated` » attendu en refus, pour que le constat soit testé.
- Les appels `encheck_fiche_planning_*` (catalogue, affectation, modèle) ne figurent pas dans la matrice.

## 6. Prérequis Auth/RLS toujours bloquants (inchangés)

Projet Supabase isolé avec Auth ; schéma `admins.user_id` fourni par le propriétaire ; jetons issus du flux réel ;
deux entreprises fictives. Aucun de ces éléments n'est disponible dans cette session. PGlite et les stubs
de `ficheHoraireLectureSql.test.js` ne sont pas des preuves Auth/RLS.
