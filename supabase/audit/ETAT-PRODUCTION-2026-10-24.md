# État de la production — 24 octobre 2026

> Ce fichier consigne ce qui a été **réellement mesuré** dans la base
> `cxggndvhwdolbtyezjde`, et ce qui y a été **réellement appliqué**.
> Il sépare toujours les deux : une migration dans le dépôt n'est pas une
> migration appliquée.

---

## 1. Ce qui a été appliqué en production

### `overtime_settings` — accès fermé (24/10/2026)

Reproduit exactement `20261205000001_overtime_settings_acces_ferme.sql`,
exécuté dans une transaction unique avec vérification interne.

**Avant :**

| Point | Valeur |
|---|---|
| ACL de la table | `anon=arwdDxtm/postgres` — **tous les droits** |
| `anon` peut lire | `true` |
| `anon` peut insérer / modifier / supprimer | `true` |
| `anon` peut `TRUNCATE` | `true` |
| `authenticated` peut `TRUNCATE` | `true` |
| Politiques | 10, dont **4 PERMISSIVE `to public` avec `using (true)`** |

**Après :**

| Point | Valeur |
|---|---|
| ACL de la table | `{postgres=arwdDxtm, authenticated=arwdm, service_role=arwdDxtm}` |
| `anon` peut lire / écrire / `TRUNCATE` | **`false` / `false` / `false`** |
| `authenticated` peut `TRUNCATE` | **`false`** |
| `authenticated` peut lire | `true` (nécessaire à l'écran) |
| `service_role` peut lire | `true` |
| RLS | active |
| Politiques | **7**, dont **0 permissive ouverte au rôle `public`** |
| Politiques restrictives existantes | 6, **inchangées** |
| Lignes dans la table | 2, **intactes** |

**Marche arrière** (une seule requête) :
```sql
grant all on table public.overtime_settings to anon;
```

**Ce que cette fermeture ne fait pas** : elle ne vérifie pas que chaque
administrateur d'entreprise voit toujours *ses* lignes. Le cloisonnement repose
sur `public.admin_has_access_to_enterprise(enterprise_id)`, présente et
référencée par la politique. **À confirmer par un test réel dans l'écran** :
un administrateur de l'entreprise A ouvre Ses heures supplémentaires et
sauvegarde.

---

## 2. Ce qui n'a PAS été appliqué

| Migration | État |
|---|---|
| `20261205000001_overtime_settings_acces_ferme` | ✅ **appliquée** (voir ci-dessus) |
| `20261205000002_droits_destructurants_retires` | ❌ non appliquée |
| `20261205000003_lecture_anonyme_trois_tables` | ❌ non appliquée |
| `20261205000010_overtime_settings_creation` | ❌ non appliquée — **no-op** : la table existe |

---

## 3. Corrections de code (dépôt seulement, sans effet en base)

| Commit | Objet |
|---|---|
| `e45821c` | Seuil hebdomadaire appliqué + anti-double-comptage |
| `dda4348` | Une option payante exige **les deux** sources |

**Aucun de ces deux commits ne change la paie aujourd'hui** : le calcul
hebdomadaire n'est branché dans aucun écran, et la règle « les deux » ferme
l'accès à deux entreprises qui ne l'avaient pas payée.

---

## 4. Points ouverts, mesurés

| Sujet | Mesure |
|---|---|
| Tables absentes du dépôt | **91** sur 129 |
| Pointages orphelins | **49** (24 entrées doublées, 25 sorties doublées) |
| Journées > 16 h | **95**, dont une à **796 h** |
| Heures au-delà du seuil hebdo | **355,5 h** — dues à personne en l'état (module inactif) |
| Employés sans profil de paie | **7** sur 12 — normal si l'option paie n'est pas activée |
| `TRUNCATE` accordé à `anon` | **61** tables |
| `TRUNCATE` accordé à `authenticated` | **94** tables |
| Sauvegarde automatique | **aucune** (offre gratuite) |
