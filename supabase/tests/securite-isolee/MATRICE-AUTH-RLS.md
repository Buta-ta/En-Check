# Matrice de vérification Auth/RLS — RPC planning, fiche et pauses par jeton

Statut global : **PREUVE NON DISPONIBLE** (environnement Auth/RLS isolé absent). Aucune ligne ci-dessous n'a de preuve. Rien ici n'est validé en production.
Référence de code : `3a6fc8d` (migrations) et `main` pour `fiche_horaire_lecture` et les migrations de pointage
(identiques entre les deux, vérifié par `git diff`).

## 1. Périmètre et grants (source : migrations)

| RPC | Grants annoncés par la migration | Garde principale (source) |
|---|---|---|
| `encheck_fiche_horaire_lire(uuid,uuid)` | `revoke ... from public, anon` ; `grant ... to authenticated` (`20261215212551`) | `current_admin_id()`, `encheck_admin_channel_allowed()`, `encheck_mfa_access_allowed()`, `admin_has_access_to_enterprise(p_enterprise)`, rôle personnalisé, employé de l'entreprise → sinon `42501 Planning indisponible.` |
| `encheck_semaine_prototype_ecrire(...)` | `revoke ... from public, anon, authenticated` (`20261217220000`) | `current_admin_id()`, `encheck_fiche_planning_autorise` read/create/update, employé de l'entreprise |
| `encheck_semaine_reprendre_general(...)` | `revoke ... from public, anon, authenticated` (`20261217230000`) | idem + horaire général existant |
| `encheck_semaine_pause_session_salarie(text)` | `revoke ... from public, anon, authenticated` puis `grant ... to anon, authenticated` (`20261217183544`, répété en `20261217212049`) | jeton via `encheck_employe_profil(p_jeton)` ; employé actif ; mode pause `session` |
| `encheck_semaine_pause_session_borne(text,uuid)` | idem | jeton via `encheck_borne_scope(p_jeton)` ; employé actif **de l'entreprise du jeton** ; mode `session` |

Lecture : `encheck_semaine_*_ecrire` et `_reprendre_general` ne sont exécutables par aucun client ; leur retrait est
à confirmer comme intentionnel par le propriétaire. Les deux fonctions « pause_session » sont **exposées à `anon`** :
elles doivent être testées en premier.

## 2. Rôles et jetons (fictifs, à créer dans le projet isolé)

| Code | Identité | Attendu |
|---|---|---|
| `ANON` | aucune clé utilisateur (clé anon seule) | pas de JWT |
| `ADM-A` | admin de l'entreprise A, canal autorisé, MFA AAL2 | accès à A |
| `ADM-A-SANS-MFA` | admin de A, sans MFA | refus |
| `ADM-A-CANAL` | admin de A, canal non autorisé | refus |
| `ADM-B` | admin de l'entreprise B uniquement | refus sur A |
| `EMP-A` | employé de A, non admin | refus sur fonctions admin |
| `JETON-SAL-A` | jeton salarié valide (A), produit par le flux réel | accès à son propre contexte |
| `JETON-SAL-A-INACTIF` | même jeton, salarié désactivé | `{"ok": false}` |
| `JETON-BORNE-A` | jeton borne valide de A | accès au contexte A |
| `JETON-INVALIDE` | chaîne fictive | `{"ok": false}` |

Chaque jeton doit provenir du flux produit (création de session/borne), jamais d'un jeton inventé dans le SQL.

## 3. Cas de test

| ID | RPC | Rôle / jeton | Entrée fictive | Résultat attendu | Source du résultat attendu | Statut |
|---|---|---|---|---|---|---|
| F1 | fiche_horaire_lire | ANON | (A, emp_A) | erreur de privilège (pas de grant) | grant `authenticated` seul | PREUVE NON DISPONIBLE |
| F2 | fiche_horaire_lire | ADM-A | (A, emp_A) | JSON `enabled` + affectations | corps de la fonction | PREUVE NON DISPONIBLE |
| F3 | fiche_horaire_lire | ADM-B | (A, emp_A) | `42501 Planning indisponible.` | `admin_has_access_to_enterprise` | PREUVE NON DISPONIBLE |
| F4 | fiche_horaire_lire | ADM-A-SANS-MFA | (A, emp_A) | `42501` | `encheck_mfa_access_allowed` | PREUVE NON DISPONIBLE |
| F5 | fiche_horaire_lire | ADM-A-CANAL | (A, emp_A) | `42501` | `encheck_admin_channel_allowed` | PREUVE NON DISPONIBLE |
| F6 | fiche_horaire_lire | ADM-A | (A, emp_B) | `42501` (employé d'une autre entreprise) | clause `employees` | PREUVE NON DISPONIBLE |
| F7 | fiche_horaire_lire | EMP-A | (A, emp_A) | `42501` (pas d'admin) | `current_admin_id()` null | PREUVE NON DISPONIBLE |
| E1 | semaine_prototype_ecrire | ANON | arguments valides | privilège refusé | revoke `anon` | PREUVE NON DISPONIBLE |
| E2 | semaine_prototype_ecrire | ADM-A | arguments valides | privilège refusé (EXECUTE retiré à `authenticated`) | revoke `authenticated` | PREUVE NON DISPONIBLE |
| E3 | semaine_reprendre_general | ADM-A | arguments valides | privilège refusé | revoke `authenticated` | PREUVE NON DISPONIBLE |
| P1 | pause_session_salarie | ANON | JETON-SAL-A | `{"ok": true,...}` si mode `session`, sinon `{"ok": false}` | grant `anon` | PREUVE NON DISPONIBLE |
| P2 | pause_session_salarie | ANON | JETON-INVALIDE | `{"ok": false}` | `encheck_employe_profil` | PREUVE NON DISPONIBLE |
| P3 | pause_session_salarie | authenticated | JETON-SAL-A-INACTIF | `{"ok": false}` | `e.is_active` | PREUVE NON DISPONIBLE |
| P4 | pause_session_salarie | ANON | jeton d'un salarié de B | ne renvoie que B, jamais A | `v_enterprise` du jeton | PREUVE NON DISPONIBLE |
| B1 | pause_session_borne | ANON | JETON-BORNE-A + emp_B | `{"ok": false}` | `e.enterprise_id = v_enterprise` | PREUVE NON DISPONIBLE |
| B2 | pause_session_borne | ANON | JETON-INVALIDE | `{"ok": false}` | `encheck_borne_scope` | PREUVE NON DISPONIBLE |
| B3 | pause_session_borne | ANON | JETON-BORNE-A + emp_A | contexte A uniquement | corps | PREUVE NON DISPONIBLE |

Attention : les résultats `{"ok": ...}` ne sont pas des preuves tant que le mode `session` et les autres
prérequis ne sont pas réunis dans le projet isolé. Une ligne `PREUVE NON DISPONIBLE` ne doit pas être lue comme un échec ni comme un succès.

## 3 bis. Éditeur de recette et fiches planning (ajout après `6a9cecd`)

Sources : `6a9cecd9c055133232aee0d30070e812047ed6ef`. Les fonctions `…_editeur` et `…_annuler` ont **deux définitions** :
celle de la chaîne `supabase/migrations/20261217212049` (révocations à `authenticated`) et celles de
`supabase/preparations/horaires/` (hors chaîne, 47 fichiers non appliqués par la chaîne de 156 migrations),
qui révoquent aussi `authenticated`. Les deux versions donnent le même grant.

Décision non prise ici : si l'éditeur doit fonctionner pour un admin connecté, c'est un changement de grant à
décider par le propriétaire. Aucun GRANT n'est proposé ni appliqué dans cette matrice.

| ID | RPC | Rôle | Entrée fictive | Résultat attendu | Source (grant / garde) | Statut |
|---|---|---|---|---|---|---|
| ED1 | semaine_prototype_editeur | ADM-A (authenticated) | (A, emp_A) | refus de privilège (état actuel) | revoke `authenticated` (`20261217212049`:343) | PREUVE NON DISPONIBLE |
| ED2 | semaine_prototype_editeur | ANON | (A, emp_A) | refus de privilège | revoke `anon` (`20261217212049`:343) | PREUVE NON DISPONIBLE |
| ED3 | exception_prototype_editeur | ADM-A | (A, emp_A, date) | refus de privilège (état actuel) | revoke `authenticated` (`20261217212049`:365) | PREUVE NON DISPONIBLE |
| ED4 | exception_prototype_annuler | ADM-A | (A, emp_A, date, id) | refus de privilège (état actuel) | revoke `authenticated` (`20261217212049`:210) | PREUVE NON DISPONIBLE |
| ED5 | fiche_planning_catalogue | ADM-A | (A, emp_A) | JSON avec `can_create` / `can_update` selon les droits réels | grant `authenticated` (`20261215234304`:90) ; garde `autorise(read)` | PREUVE NON DISPONIBLE |
| ED6 | fiche_planning_catalogue | ADM-B | (A, emp_A) | `42501 Planning indisponible.` | garde `autorise(read)` | PREUVE NON DISPONIBLE |
| ED7 | fiche_planning_catalogue | EMP-A | (A, emp_A) | `42501` | `current_admin_id()` null | PREUVE NON DISPONIBLE |
| ED8 | fiche_planning_catalogue | ANON | (A, emp_A) | refus de privilège | revoke `anon` (`20261215234304`:89) | PREUVE NON DISPONIBLE |
| ED9 | fiche_planning_affecter | ADM-A sans droit `update` | (A, emp_A, …) | `42501 Modification du planning non autorisée.` | garde `autorise(read)` + `update`/`create` | PREUVE NON DISPONIBLE |
| ED10 | fiche_planning_affecter | ADM-B | (A, emp_A, …) | `42501` | garde `autorise` | PREUVE NON DISPONIBLE |
| ED11 | fiche_planning_modele_creer | ADM-A sans droit `create` | (A, modèle valide) | `42501 Création non autorisée.` | garde `autorise(create)` | PREUVE NON DISPONIBLE |
| ED12 | fiche_planning_modele_creer | ADM-A | (A, modèle invalide : nom vide) | `22023` (valeur invalide) | validation du corps | PREUVE NON DISPONIBLE |
| ED13 | fiche_planning_autorise | ADM-A (appel direct) | (A, 'read') | refus de privilège (revoke `authenticated`, `20261215234304`:13) | revoke | PREUVE NON DISPONIBLE |

Éditeur côté client : pour ED1/ED3/ED4, l'interface reçoit une erreur que `editeurSemaine.js` remplace par
« Planning indisponible ». Le résultat réel n'est pas observé ; c'est le comportement attendu selon les grants.

## 4. Prérequis manquants (à fournir par le propriétaire, aucun n'a été créé ici)

1. **Projet Supabase isolé**, distinct de la production, sans données réelles, avec Auth activé. Ce projet n'existe pas
   dans les accès de cette session.
2. **Schéma `admins` avec `user_id`** tel que le produit l'attend. Non inventé ici : le squelette `outils-sql` ne
   le fournit pas et casse `20261025000009` sur `column "user_id" does not exist`.
3. **Migrations d'identité** (`20261025000009`, `20261025000010`) appliquées sur ce schéma, puis le moteur
   (`20261217212049`) et les migrations de pointage (`20261025000015`, `20261026000016`).
4. **Utilisateurs Auth réels** (`ADM-A`, `ADM-B`, `EMP-A`, etc.) avec leurs lignes `admins`/`employees`, et les
   facteurs MFA pour AAL2 si `encheck_mfa_access_allowed` le exige.
5. **Jetons salarié et borne** produits par le flux réel de l'application, pour deux entreprises fictives A et B.
6. **Entreprise avec `module_planning = true`** (A) et une entreprise B pour l'isolation.
7. **Accès réseau et identifiants de test** fournis par le propriétaire, transmis hors dépôt.

## 5. Points à confirmer par le propriétaire (non tranchés ici)

- Le moteur `20261217212049` : son en-tête indique « installée en production » et « CANDIDAT LOCAL : ne pas déployer ».
  Les deux ne peuvent pas être vrais en même temps sans précision. Ce point conditionne toute conclusion sur la production.
- Le retrait d'EXECUTE à `authenticated` sur `semaine_prototype_ecrire` et `reprendre_general` : intentionnel ?
- L'exposition de `pause_session_salarie` et `_borne` à `anon` : voulue (accès par jeton) ?

## 6. Ce qui ne compte pas comme preuve

- `src/services/__tests__/ficheHoraireLectureSql.test.js` (PGlite) : il remplace `current_admin_id`,
  `encheck_mfa_access_allowed`, `admin_has_access_to_enterprise` par des fonctions stub. C'est un test de logique,
  pas une preuve Auth/RLS.
- `auth.uid()` ou `auth.jwt()` simulés (`boot.sql`) : pas Supabase Auth.
- Les échecs sur substrat jetable (`D6-semaine-fiche-rapport.md`) : prouvent les prérequis manquants, pas le
  comportement attendu.
- Un SHA d'ensemble non publié : rien ne peut être contre-vérifié tant que A ne l'a pas établi.

## 7. Contre-vérification du SHA d'ensemble

Décompte : **30 cas** (17 initiaux : F1–F7, E1–E3, P1–P4, B1–B3 ; 13 ajoutés : ED1–ED13). Aucun cas supplémentaire.

Deux niveaux distincts, à ne pas confondre :

1. **Vérification statique (faite)** : grants, migrations et gardes du SHA `6a9cecd9c055133232aee0d30070e812047ed6ef`
   sont documentés dans `CONTRE-VERIFICATION-6a9cecd.md` (commit `d1f1dfdf`). Cette vérification ne prouve aucun
   comportement à l'exécution.
2. **Exécution Auth/RLS réelle (non disponible)** : relancer les 30 cas dans un projet Supabase isolé, avec jetons
   du flux réel et entreprises fictives. Pour chaque ligne : sortie SQL ou réponse RPC réelle, puis statut
   `RÉUSSI`, `ÉCHEC` ou `PREUVE NON DISPONIBLE`. Tant que ce projet manque, les 30 cas restent `PREUVE NON DISPONIBLE`.

Aucun GRANT n'est ajouté par cette matrice. La décision sur l'accès de l'éditeur versionné appartient au propriétaire.
