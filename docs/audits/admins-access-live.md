# Audit — RLS et privilèges de `public.admins`

- **Inspection :** 2026-10-15 (UTC)
- **Projet Supabase :** `cxggndvhwdolbtyezjde`
- **Branche :** `arena/bfd9d01b-en-check`

## Conclusion

Les catalogues live montrent un chemin de lecture potentiellement trop large pour une session d’admin authentifiée qui satisfait les contrôles de canal/session et de MFA : la politique permissive `encheck_admins_lecture_connectee` ne filtre pas la ligne cible. Pour les comptes sans rôle personnalisé, le helper restrictif de lecture renvoie `true` avant tout contrôle de ligne. L’ACL `SELECT` couvre aussi la colonne `password_hash`.

**Aucune valeur de `password_hash`, ni aucune ligne de `admins`, n’a été lue.** L’existence d’un compte actif sans rôle personnalisé n’a pas été vérifiée. Aucun JWT réel ni appel PostgREST n’a été testé. Le constat décrit donc une possibilité déduite des politiques et privilèges catalogués, et non un accès utilisateur reproduit ou un incident constaté.

## Configuration observée en lecture seule

| Contrôle | Résultat catalogue |
|---|---|
| Propriétaire / RLS | propriétaire `postgres`; RLS activée; `FORCE ROW LEVEL SECURITY` désactivé |
| Rôle `authenticated` | `BYPASSRLS=false`; il reste donc soumis aux politiques RLS |
| Privilèges table `authenticated` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` accordés |
| `SELECT` sur `anon` / `PUBLIC` | non accordé |
| Privilèges de colonnes | `authenticated` a `SELECT` sur les 21 colonnes, y compris `password_hash`; aucune exclusion de colonne n’a été constatée |
| Type de `password_hash` | `character varying(255)` — le contenu n’a pas été interrogé |

Politiques de lecture/authentification cataloguées :

- `encheck_admins_lecture_connectee` est **PERMISSIVE SELECT** pour `authenticated`, avec `current_admin_id() IS NOT NULL` comme seul prédicat; ce prédicat n’exprime aucune condition sur la ligne `admins` consultée.
- `encheck_admins_super_admin` est une autre politique **PERMISSIVE ALL**, basée sur `is_super_admin()`.
- `encheck_admin_session_restrictive` et `encheck_mfa_obligation` sont **RESTRICTIVE ALL** : le canal/session et les obligations MFA restent des barrières communes.
- `encheck_custom_read` est **RESTRICTIVE SELECT** et appelle `encheck_custom_row_allowed('admins','read',to_jsonb(admins.*))`.

Les politiques permissives se combinent par `OR`; les restrictives s’appliquent ensuite par `AND`. La définition live de `encheck_custom_row_allowed` commence par renvoyer `true` lorsqu’aucun rôle personnalisé n’est associé. Avec un rôle personnalisé, sa branche de lecture `admins` limite la ligne à l’identifiant de l’admin courant. Ainsi, pour une session admin valide **sans** rôle personnalisé, le prédicat permissif « admin courant non nul » et le helper restrictif ne limitent pas la lecture aux seules lignes propres. Comme `authenticated` possède `SELECT` sur chaque colonne, le catalogue n’exclut pas non plus `password_hash` de cette lecture possible.

`current_admin_id()` est une fonction `SECURITY DEFINER` avec `search_path = pg_catalog, public`; elle recherche une identité Auth active et non ambiguë, puis vérifie le canal admin. Les contrôles de session et MFA sont présents, mais ils ne remplacent pas un périmètre de ligne ni une ACL de colonne.

## Vérifications côté application

L’écran `src/pages/Admins.jsx` utilisait `select('*')` pour sa liste et `.select()` après insertion, ce qui demandait au client toutes les colonnes autorisées. Dans cette branche, ces deux retours ont été réduits :

- la liste utilise `ADMIN_LIST_FIELDS`, une liste explicite sans `password_hash`;
- la réponse d’insertion ne demande que `id`.

Un test statique dédié vérifie ces deux contrats. Les autres sélections examinées pour `admins` utilisent des colonnes explicites; notamment `ADMIN_FIELDS` n’inclut pas `password_hash`, et `Pointages.jsx` ne demande que les identifiants/noms/courriels. Cette réduction protège ces chemins de l’application, **mais ne corrige pas l’ACL ou les politiques du serveur** : un client `authenticated` pourrait encore formuler sa propre requête si les conditions RLS s’appliquent à son JWT.

## Limites — catalogue contre accès effectif

Les requêtes live ont inspecté les colonnes, `pg_policies`, les privilèges de table/colonnes et les définitions des helpers. Elles n’ont pas utilisé de JWT, n’ont pas envoyé de requête à PostgREST et n’ont pas essayé de lire même une colonne non sensible avec un compte de test. L’accès effectif d’un JWT donné, l’existence de comptes sans rôle personnalisé et l’exploitabilité opérationnelle restent donc à confirmer dans un environnement synthétique isolé.

La table n’impose pas `FORCE ROW LEVEL SECURITY`; son propriétaire et les rôles privilégiés peuvent contourner les règles ordinaires. L’audit ne traite pas ces accès opérationnels.

## Suite recommandée — sans changement live

Avant toute migration, faire valider le besoin métier de découverte d’autres admins : `Admins.jsx`, les pointages et certains écrans de messagerie n’ont pas tous le même besoin de portée.

1. Pour les lectures ordinaires, envisager une politique limitée à `id = current_admin_id()`; conserver une portée super-admin distincte si elle est requise.
2. Révoquer le `SELECT` table-level avant d’accorder aux clients uniquement les colonnes nécessaires, explicitement sans `password_hash`. Un simple `REVOKE SELECT(password_hash)` ne neutraliserait pas le `SELECT` table-level existant.
3. Si d’autres écrans doivent afficher des noms d’admins, fournir une RPC/projection contrôlée plutôt que réouvrir l’accès à tous les champs de `admins`.
4. Vérifier séparément les écritures `INSERT`/`UPDATE`/`DELETE`, puis tester les rôles et politiques avec des comptes synthétiques et de vrais JWT/PostgREST sur une branche de base jetable.

Aucune correction RLS n’a été exécutée sur le projet live. La dernière migration live consultée reste `20261219033200_planning_titre_carte_permissions`; la politique `admins` observée n’est donc pas modifiée par cette branche.
