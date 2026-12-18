# Matrice de vérification Auth/RLS — RPC planning, fiche et pauses par jeton

Statut global : **NON EXÉCUTÉ**. Aucune ligne ci-dessous n'a de preuve. Rien ici n'est validé en production.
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
| F1 | fiche_horaire_lire | ANON | (A, emp_A) | erreur de privilège (pas de grant) | grant `authenticated` seul | NON EXÉCUTÉ |
| F2 | fiche_horaire_lire | ADM-A | (A, emp_A) | JSON `enabled` + affectations | corps de la fonction | NON EXÉCUTÉ |
| F3 | fiche_horaire_lire | ADM-B | (A, emp_A) | `42501 Planning indisponible.` | `admin_has_access_to_enterprise` | NON EXÉCUTÉ |
| F4 | fiche_horaire_lire | ADM-A-SANS-MFA | (A, emp_A) | `42501` | `encheck_mfa_access_allowed` | NON EXÉCUTÉ |
| F5 | fiche_horaire_lire | ADM-A-CANAL | (A, emp_A) | `42501` | `encheck_admin_channel_allowed` | NON EXÉCUTÉ |
| F6 | fiche_horaire_lire | ADM-A | (A, emp_B) | `42501` (employé d'une autre entreprise) | clause `employees` | NON EXÉCUTÉ |
| F7 | fiche_horaire_lire | EMP-A | (A, emp_A) | `42501` (pas d'admin) | `current_admin_id()` null | NON EXÉCUTÉ |
| E1 | semaine_prototype_ecrire | ANON | arguments valides | privilège refusé | revoke `anon` | NON EXÉCUTÉ |
| E2 | semaine_prototype_ecrire | ADM-A | arguments valides | privilège refusé (EXECUTE retiré à `authenticated`) | revoke `authenticated` | NON EXÉCUTÉ |
| E3 | semaine_reprendre_general | ADM-A | arguments valides | privilège refusé | revoke `authenticated` | NON EXÉCUTÉ |
| P1 | pause_session_salarie | ANON | JETON-SAL-A | `{"ok": true,...}` si mode `session`, sinon `{"ok": false}` | grant `anon` | NON EXÉCUTÉ |
| P2 | pause_session_salarie | ANON | JETON-INVALIDE | `{"ok": false}` | `encheck_employe_profil` | NON EXÉCUTÉ |
| P3 | pause_session_salarie | authenticated | JETON-SAL-A-INACTIF | `{"ok": false}` | `e.is_active` | NON EXÉCUTÉ |
| P4 | pause_session_salarie | ANON | jeton d'un salarié de B | ne renvoie que B, jamais A | `v_enterprise` du jeton | NON EXÉCUTÉ |
| B1 | pause_session_borne | ANON | JETON-BORNE-A + emp_B | `{"ok": false}` | `e.enterprise_id = v_enterprise` | NON EXÉCUTÉ |
| B2 | pause_session_borne | ANON | JETON-INVALIDE | `{"ok": false}` | `encheck_borne_scope` | NON EXÉCUTÉ |
| B3 | pause_session_borne | ANON | JETON-BORNE-A + emp_A | contexte A uniquement | corps | NON EXÉCUTÉ |

Attention : les résultats `{"ok": ...}` ne sont pas des preuves tant que le mode `session` et les autres
prérequis ne sont pas réunis dans le projet isolé. Une ligne `NON EXÉCUTÉ` ne doit pas être lue comme un échec.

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

## 7. Contre-vérification du SHA d'ensemble (à faire quand A publie)

Pour le SHA publié par A : relancer cette matrice dans le projet isolé, joindre pour chaque ligne la sortie SQL et la
réponse HTTP/RPC réelle, puis remplir la colonne « Statut » avec `RÉUSSI`, `ÉCHEC` ou `PREUVE NON DISPONIBLE`.
