# Supervision des bornes — consignation pour dev-1

Deux migrations existent **en base** mais pas dans ce dépôt. Ce document dit ce qu'elles ont produit, vérifié par lecture directe du catalogue PostgreSQL le 7 décembre 2026, pour que dev-1 puisse les rejouer sans deviner.

## 1. `enterprises_grant_anon_fix_20261205`

### Ce que la base montre

| Contrôle | Résultat |
|---|---|
| Droit `SELECT` de `anon` sur `public.enterprises` | **présent** |
| Policy publique | `Allow public read access to enterprises`, `SELECT`, rôle `public`, condition `is_active = true` |
| Commentaire sur la table | *« Contrat tablette : la lecture anon (lignes is_active=true via la policy publique) sert l ecran de connexion par code. Ne pas revoquer SELECT pour anon sans remplacer ce flux. »* |

### Le piège que cette migration répare

La livraison du 5 décembre (`20261205000004_anon_ferme_ecritures_et_donnees_personnelles.sql`) ferme les écritures anonymes. En faisant cela, il est facile de retirer aussi le `SELECT` d'`anon` sur `enterprises` — or **l'écran de connexion de la tablette lit cette table pour résoudre un code d'entreprise avant toute authentification**. Le flux casserait silencieusement : la tablette afficherait « code invalide » pour un code valide.

La migration rétablit donc uniquement ce `SELECT`, et le commentaire posé sur la table empêche qu'on le retire une troisième fois. **Le commentaire fait partie du correctif, pas de la décoration.**

### Ce que cette migration ne fait pas

- Elle ne rouvre **aucune** écriture anonyme : `INSERT`, `UPDATE` et `DELETE` restent hors de portée d'`anon`.
- Elle ne desserre pas la condition `is_active = true` : une entreprise désactivée reste invisible de la table.
- Elle ne change rien aux droits d'`authenticated`, qui gardent `SELECT`, `INSERT`, `UPDATE`, `DELETE` sous leurs policies de contrôle.

### Vérification à rejouer après déploiement

```sql
select grantee, privilege_type
  from information_schema.role_table_grants
 where table_name = 'enterprises' and grantee in ('anon', 'authenticated')
 order by grantee, privilege_type;
-- attendu : anon → SELECT seulement

select policyname, cmd, roles::text, qual
  from pg_policies where tablename = 'enterprises'
 order by policyname;
-- attendu : la policy publique porte bien (is_active = true)
```

**Test de non-régression fonctionnel** : ouvrir `/poste` sur une tablette non authentifiée et saisir un code d'entreprise valide. Si la lecture anonyme était tombée, l'écran refuserait un code qui existe.

## 2. `bornes_telemetrie_20261206`

### Ce que la base montre

`public.pointage_bornes` porte onze colonnes. Les quatre dernières sont la télémétrie :

| Colonne | Type | Rôle |
|---|---|---|
| `dernier_heartbeat` | `timestamptz` | dernière manifestation de la tablette |
| `version_app` | `text` | version de l'app installée, rapportée par elle |
| `derniere_synchro` | `timestamptz` | dernière synchronisation des données |
| `batterie_pct` | `smallint` | niveau de batterie, rapporté par elle |

**Aucune de ces quatre colonnes n'est `NOT NULL`** — et c'est délibéré : une tablette qui n'a jamais parlé laisse `NULL`, ce qui se lit « non vérifié » et non « zéro ».

### Les fonctions qui les alimentent

| Fonction | Accès | Ce qu'elle fait |
|---|---|---|
| `encheck_borne_rapport(p_jeton_borne text, p_version_app text, p_derniere_synchro timestamptz, p_batterie_pct integer)` | `anon`, `authenticated` | la tablette rapporte sa télémétrie ; doit rester joignable **avant** connexion admin |
| `encheck_borne_authentifier(p_device_id text, p_secret text)` | `anon`, `authenticated` | échange le secret contre un jeton de borne |
| `encheck_bornes_etat(p_enterprise_id uuid)` | `anon`, `authenticated` (SECURITY DEFINER) | **la lecture de l'écran de supervision** ; vérifie `auth.uid()` puis `is_super_admin() OR admin_has_access_to_enterprise()` |

### Le point sensible : `encheck_borne_rapport` est ouverte à `anon` — et elle tient

C'est nécessaire : la tablette rapporte **avant** d'avoir une session d'administrateur. C'est donc la surface la plus exposée du dispositif. Vérifié dans la définition, le 7 décembre 2026 — **elle résiste** :

| Contrôle | Ce que fait la fonction |
|---|---|
| Le jeton est-il validé ? | Oui. `encheck_borne_scope` exige **68 caractères et le préfixe `bk1_`**, retrouve la session par `sha256(jeton)`, et refuse si la session ou la borne est révoquée, expirée, ou si l'entreprise est inactive. |
| Peut-on écrire sur une autre borne ? | Non. L'`UPDATE` cible `v_borne`, l'identifiant **retrouvé par le jeton** — jamais un identifiant fourni par l'appelant. |
| La batterie est-elle bornée ? | Oui, deux fois. Côté écriture : `least(100, greatest(0, p_batterie_pct))`, et `NULL` reste `NULL`. Côté affichage, l'écran reborne encore pour ne jamais peindre une valeur aberrante. |
| La version est-elle bornée ? | Oui : `left(trim(...), 40)`, et une chaîne vide devient `NULL` — donc « non rapportée », pas « version vide ». |
| `dernier_heartbeat` peut-il être antidaté ? | Non : la fonction écrit `now()`, jamais une valeur fournie. Une tablette ne peut pas se déclarer en ligne à une heure choisie. |

**Ce que cette consignation ne prouve pas**, et qui reste à vérifier si le modèle de menace l'exige : la **rotation** des jetons (durée de vie d'une session `pointage_borne_sessions`) et le **débit** d'appels sur cette fonction. Ces deux points relèvent des réglages Supabase, pas du corps de la fonction.

### La révocation ferme bien les jetons

`encheck_borne_revoquer` pose `revoque_le` sur la borne **et** sur toutes ses sessions. `encheck_borne_scope` refuse ensuite avec `appareil_revoque` avant même de lire la télémétrie. Une tablette révoquée ne peut donc plus écrire — c'est ce que l'état « Révoquée » de l'écran signifie.

### Remarque sur `encheck_bornes_etat` : elle ne rend pas d'« état »

La fonction rend huit champs par borne — `device_id`, `cree_le`, `expire_le`, `revoque_le`, `dernier_heartbeat`, `version_app`, `derniere_synchro`, `batterie_pct`, `en_ligne` — mais **pas** de champ « état ». L'écran le déduit :

- `revoque_le` renseigné → **Révoquée** (prime sur tout) ;
- `expire_le` dépassé → **Bail expiré** ;
- sinon → **Active**, avec une alerte si la fin tombe dans moins de 24 h ;
- date illisible → **état inconnu**, jamais « expirée » par défaut.

Si dev-1 préfère que le serveur tranche lui-même, ajouter un champ `etat` à la fonction est la bonne façon de le faire — l'écran suivra sans réécriture, tant que le contrat reste le même.

## 3. Ce que cette livraison ne touche pas

- **Aucune migration n'est ajoutée au dépôt par cette PR.** Les deux migrations restent administrées côté base ; ce document les consigne, il ne les rejoue pas.
- **Aucun geste d'écriture** n'est ajouté : créer, révoquer, renouveler le secret et supprimer restent dans l'écran super-admin `AdminBornes`, protégé par MFA.
- **Aucun secret ni empreinte de jeton** n'est lu ni affiché par l'écran de supervision. Un test vérifie la forme de ce qui est rendu, pas seulement l'intention.
