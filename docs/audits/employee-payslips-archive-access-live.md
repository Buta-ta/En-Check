# Audit ciblé — accès à `employee_payslips_archive`

**Inspection initiale :** 2026-10-15 (UTC)
**Projet Supabase inspecté :** `cxggndvhwdolbtyezjde`
**Branche :** `arena/bfd9d01b-en-check`

## Réconciliation live la plus récente — lecture seule

Le registre de production contient maintenant les migrations `20261219171916_employee_payslips_archive_access_hardening`, `20261219172413_planning_exception_dates_et_protection_bulletins` et `20261219172452_planning_protections_cases_horaires`. L'archive `employee_payslips_archive` a RLS activée, conserve la politique permissive historique et comporte aussi la politique restrictive `employee_payslips_archive_admin_only`; `anon` n'a pas de privilège `SELECT`. Cela confirme le durcissement côté catalogue, mais aucun JWT/PostgREST utilisateur n'a été testé et aucune ligne d'archive n'a été lue.

Cet état live supersède les conclusions de l'inspection initiale ci-dessous qui disaient que le correctif d'archive n'était pas appliqué. Aucune migration n'a été appliquée pendant cette passe. La table distincte `employee_payslips` conserve des privilèges directs CRUD pour `authenticated`; des triggers de verrouillage Planning Paie avant/après écriture et d'archivage sont présents. Ce risque et les parcours d'envoi historiques doivent rester suivis séparément.

## Conclusion lors de l'inspection initiale (historique)

La configuration SQL live présentait alors un risque de confidentialité sur `public.employee_payslips_archive` : `authenticated` avait `SELECT`, et la politique permissive historique autorisait chaque ligne (`USING (true)`). Aucune politique restrictive d’archive n’avait été trouvée dans ce relevé initial. Cela décrivait les privilèges et règles RLS, pas une exploitation observée : aucune requête PostgREST avec un JWT utilisateur n’avait été faite, aucune valeur d’archive n’avait été lue et aucun incident n’était établi.

Le correctif autonome se trouve dans `supabase/migrations/20261219171916_employee_payslips_archive_access_hardening.sql` et est enregistré en production sous cette version.

## Configuration live constatée lors de l'inspection initiale

| Contrôle | Résultat |
|---|---|
| Propriétaire de l’archive | `postgres` |
| RLS | activée, non forcée |
| Politique permissive | `employee_payslips_archive_lecture`, `SELECT TO authenticated`, `USING (true)` |
| Politique restrictive d’archive | aucune trouvée au moment de l’inspection |
| Privilèges table `authenticated` | `SELECT=true`; `INSERT`, `UPDATE`, `DELETE=false`; `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN` accordés |
| Privilèges table `anon` | `SELECT=false`, `INSERT=false`; `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN` accordés |
| Nombre de lignes | 4, compté sans lire les valeurs |

Le privilège `TRUNCATE` n’est pas filtré par RLS. Les privilèges `REFERENCES`, `TRIGGER` et `MAINTAIN` sont également superflus pour les clients. `service_role` et le propriétaire restent privilégiés; le correctif client ne remplace donc pas la maîtrise des accès opérationnels.

La table `public.employee_payslips` a par ailleurs une politique RLS distincte pour ses propres accès. La migration Planning candidate ne donne pas au Planning la lecture des archives : elle utilise un registre séparé de périodes.

## Correctif autonome désormais enregistré en production

Le correctif :

- vérifie en préflight la table, la colonne `ligne jsonb`, les helpers de sécurité et la politique permissive historique attendue;
- révoque les privilèges de table de `PUBLIC`, `anon` et `authenticated`, puis n’accorde que `SELECT` à `authenticated`;
- ajoute une politique RLS **restrictive** exigeant une identité admin active de rôle `admin`/`super_admin`, l’accès à l’entreprise de la ligne, l’absence de rôle personnalisé, un canal admin valide et le helper MFA existant;
- contrôle après migration que les privilèges qui contournent RLS (`TRUNCATE`, `TRIGGER`, etc.) ne sont plus accordés aux clients.

La politique permissive historique est conservée comme socle; la nouvelle politique restrictive est combinée par `AND` avec elle. Ainsi, `USING (true)` ne suffit plus à autoriser une ligne après application du correctif.

### MFA

Le correctif appelle `encheck_mfa_access_allowed()` et préserve le modèle actuel : MFA/AAL2 est exigé quand une obligation existe et les contrôles existants de session/récupération restent en vigueur. Il **n’impose pas universellement** le MFA à tous les admins.

## Vérification connexe de `public.admins`

Cette table a fait l’objet d’une revue dédiée dans [`admins-access-live.md`](./admins-access-live.md). Résumé : RLS est activée, mais la politique permissive de lecture ne filtre pas la ligne; les ACL donnent à `authenticated` `SELECT` sur les 21 colonnes, y compris `password_hash`. Le helper restrictif laisse passer toute ligne lorsqu’il n’y a pas de rôle personnalisé. C’est un chemin de lecture potentiellement trop large derrière les barrières de session/MFA, déduit du catalogue — pas un accès JWT/PostgREST reproduit.

Aucune ligne de `admins` ni aucune valeur de `password_hash` n’a été lue. Le client de `src/pages/Admins.jsx` a été réduit dans cette branche à une sélection explicite sans `password_hash`, mais cela ne corrige pas les privilèges/politiques live. Aucune migration `admins` n’a été appliquée.

## Validation et limites

- La politique et l’ACL du correctif autonome sont comparées à celles embarquées dans la candidate Planning par `supabase/preparations/planning-regles/paie_rpc_candidate.test.js`.
- Le test PGlite simule les helpers de session/MFA; il ne remplace pas un test PostgREST avec de vrais JWT Auth et RLS de production.
- Le registre live actuel contient le correctif d'archive sous `20261219171916`; aucune donnée de bulletin n'a été lue et aucun DDL/DML n'a été exécuté pendant la passe de réconciliation.

## Suite recommandée

1. Valider la politique avec des comptes synthétiques via PostgREST : `anon` (refus), utilisateur sans admin actif (refus), admin sans accès à l'entreprise (refus), manager (refus) et admin autorisé selon les obligations MFA existantes (accès attendu).
2. Examiner séparément les privilèges CRUD directs de `authenticated` sur `employee_payslips` et les parcours d'envoi historiques; le durcissement de l'archive ne couvre pas cette table source.
3. Faire une revue dédiée de la politique de lecture de `admins`, notamment de l'accès à `password_hash`, sans exporter de données réelles.
