# Audit ciblé — accès à `employee_payslips_archive`

**Dernière inspection :** 2026-10-15 (UTC)
**Projet Supabase inspecté :** `cxggndvhwdolbtyezjde`
**Branche :** `arena/bfd9d01b-en-check`

## Conclusion

La configuration SQL live présente toujours un risque de confidentialité sur `public.employee_payslips_archive` : `authenticated` a `SELECT`, et la politique permissive historique autorise chaque ligne (`USING (true)`). Aucune politique restrictive d’archive n’a été trouvée. Cela décrit les privilèges et règles RLS, pas une exploitation observée : aucune requête PostgREST avec un JWT utilisateur n’a été faite, aucune valeur d’archive n’a été lue et aucun incident n’est établi.

Le correctif autonome est dans `supabase/migrations/20261219033300_employee_payslips_archive_access_hardening.sql`. **Il n’a pas été appliqué au projet live.** La migration Planning/Paie complète ne l’a pas été non plus. La liste live consultée s’arrête à `20261219033200_planning_titre_carte_permissions`.

## Configuration live constatée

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

## Correctif autonome proposé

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
- Les migrations n’ont pas été appliquées au projet live et aucune donnée de bulletin n’a été affichée.

## Suite recommandée

1. Appliquer, après approbation explicite, le correctif autonome séparément de la migration Planning complète.
2. Après déploiement, tester avec des comptes synthétiques : `anon` (refus), utilisateur sans admin actif (refus), admin sans accès à l’entreprise (refus), manager (refus), admin autorisé selon les obligations MFA existantes (accès attendu).
3. Faire une revue dédiée de la politique de lecture de `admins`, notamment de l’accès à `password_hash`, sans exporter de données réelles.
