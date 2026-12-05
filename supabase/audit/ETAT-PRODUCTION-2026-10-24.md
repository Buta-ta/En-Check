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
| `20261205000002_droits_destructurants_retires` | ✅ **appliquée** (voir §5) |
| `20261205000003_lecture_anonyme_trois_tables` | ❌ non appliquée (remplacée par la 4) |
| `20261205000004_anon_ferme_ecritures_et_donnees_personnelles` | ✅ **appliquée** (voir §6) |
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
| Sauvegarde automatique | ✅ **quotidienne depuis le 24/10/2026** (voir §8) |

---

## 5. `TRUNCATE` / `REFERENCES` / `TRIGGER` retirés — 24/10/2026

Reproduit `20261205000002_droits_destructurants_retires.sql`. Seconde migration
**réellement appliquée** en production.

**Avant (mesuré) :**

| Point | Valeur |
|---|---|
| Tables dans `public` | 129 |
| `TRUNCATE` pour `anon` **et** `authenticated` | **60** |
| `TRUNCATE` pour `authenticated` seul | **33** |
| `REFERENCES` / `TRIGGER` accordés | **95** tables |
| Séquences où `anon` a `USAGE` | **11 / 11** |

> Le commentaire de la migration annonçait 61 / 33 / 35. La mesure donne
> **60 / 33 / 36** : l'écart d'une table est `overtime_settings`, déjà corrigée
> au tour précédent. Les chiffres se recoupent.

**Après (mesuré) :**

| Point | Avant | Après |
|---|---|---|
| `TRUNCATE` accordé à `anon` / `authenticated` | 93 tables | **0 / 129** |
| `REFERENCES` accordé | 95 tables | **0 / 129** |
| `TRIGGER` accordé | 95 tables | **0 / 129** |
| `anon` : `USAGE` sur séquence | 11 / 11 | **0 / 11** |
| `anon` : `UPDATE` sur séquence | 11 / 11 | **0 / 11** |
| `anon` : `SELECT` sur séquence | 11 | **11 — conservé** |
| `postgres` garde `TRUNCATE` | 129 | **129 — intact** |
| `service_role` garde `TRUNCATE` | 129 | **129 — intact** |

**Les droits utilisés par l'application sont intacts :**

| Rôle | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `authenticated` | 100 / 129 | 89 / 129 | 90 / 129 | 89 / 129 |
| `anon` | 62 / 129 | — | — | — |

**Un risque que la migration ne couvrait pas, trouvé et fermé :**

Retirer `USAGE` sur les séquences casse toute insertion qui tire son `id` d'une
séquence. Une seule table était dans ce cas : `encheck_sauvegarde_rechargement`
(`anon` avait encore `INSERT`). **Aucune référence à cette table dans `src/`** —
jamais utilisée par l'application. `INSERT/UPDATE/DELETE` révoqués pour `anon`.
Contrôle final : **0 table** où `anon` peut insérer sur une séquence.

**Marche arrière** : `grant truncate, references, trigger on <table> to anon;`
table par table — **non recommandée**, aucun usage applicatif ne le justifie.

**Vérifications faites après application :**

- Suite ciblée : 3 fichiers / 51 tests — OK
- `vite build` : **succès**, service worker généré
- Aucun `TRUNCATE` dans `src/` (seulement `preferences` trouvé, faux positif)

---

## 6. `anon` : écritures et données personnelles fermées — 24/10/2026

Troisième migration **réellement appliquée**. Elle ferme une faille qui n'était
pas un droit latent : **n'importe quel visiteur sans session pouvait lire et
supprimer des données.**

### Méthode

Les droits ont été mesurés **en se plaçant réellement sous le rôle `anon`**
(`set local role anon`), pas en lisant les politiques. Pour les écritures,
chaque test utilisait `where 1=0` : **aucune ligne n'a jamais été touchée**,
et chaque transaction était annulée.

### Ce qui fuyait (mesuré, avec les valeurs)

| Ce que `anon` voyait sans session | Détail |
|---|---|
| `employees` | **14 lignes** — nom, prénom, email, téléphone, poste |
| numéro CNPS | **`23536363`** |
| dates de naissance | 1 |
| identifiants portail employé | **2** |
| `enterprises` | 4 lignes |
| `work_schedules` | 17 lignes |
| `public_holidays` | 92 lignes |
| `enterprise_holiday_overrides` | 218 lignes |

Et surtout — **écritures réellement testées** :

| Verbe | Tables où `anon` était autorisé |
|---|---|
| **SUPPRIMER** | **9** : `work_schedules`, `leave_requests`, `public_holidays`, `employee_schedules`, `task_comments`, `enterprise_holiday_overrides`, `landing_page_visits`, `task_activity_logs`, `task_attachments` |
| **MODIFIER** | **6** : `work_schedules`, `leave_requests`, `public_holidays`, `employee_schedules`, `enterprise_holiday_overrides`, `landing_page_visits` |
| Droits d'écriture portés | **53 tables**, dont paie, congés et réglages |

Cause : des politiques `FOR ALL ... TO public USING (true) WITH CHECK (true)` —
ouvertes à tout le monde, sans aucune condition.

### Pourquoi c'était sûr de fermer

Aucune page publique n'écrit directement. Tout passe par des `RPC` marquées
`SECURITY DEFINER` — **mesuré : 5 sur 5**. Une telle fonction s'exécute avec
les droits de son créateur : elle n'a besoin d'aucun droit pour `anon`.

| Page publique | Accès à la base |
|---|---|
| `/poste` | 3 `RPC SECURITY DEFINER` uniquement |
| `/login` | lit `enterprises` **après** connexion |
| `/` (accueil) | **aucun** accès |
| espace employé | vraie session (`signInWithPassword`) → `authenticated` |

### Après

| Point | Avant | Après |
|---|---|---|
| `anon` peut SUPPRIMER | 9 tables | **0** |
| `anon` peut MODIFIER | 6 tables | **0** |
| `anon` lit `employees` | 14 lignes | **REFUSÉ** |
| `anon` lit `face_enrollments` | oui | **REFUSÉ** |
| `anon` lit `abonnements` | oui | **REFUSÉ** |
| `anon` lit `payroll_profiles_view` | oui | **REFUSÉ** |
| `anon` lit `audit_logs` | oui | **REFUSÉ** |
| `anon` lit `attendances` | 0 ligne | 0 ligne — **conservé** |
| `anon` lit `enterprises` | 4 lignes | 4 lignes — **conservé** |
| `anon` lit `work_schedules` | 17 lignes | 17 lignes — **conservé** |
| RPC publiques appelables | 5 / 5 | **5 / 5** |

### ⚠️ Une erreur corrigée en cours de route

La première tentative ne retirait la lecture que sur `employees`, et sa
vérification utilisait `has_table_privilege`. **Cette fonction ne voit pas les
droits accordés colonne par colonne** : `employees` n'a pas de droit de table,
seulement **33 droits de colonne**. La vérification a donc échoué et
**annulé toute la migration**. C'est exactement son rôle.

Correctif : utiliser `has_any_column_privilege` en plus.

### ⚠️ Ce qui n'est PAS fermé

| Sujet | État |
|---|---|
| `anon` lit `enterprises` (4 lignes) | **ouvert** — pas pu prouver qu'aucun écran public n'en dépend |
| `anon` lit `work_schedules` (17 lignes) | **ouvert** — même raison |
| 62 tables avec des droits `SELECT` niveau colonne | **partiellement traité** |
| Les données déjà exposées | **à considérer comme connues** |

**Fermer ne nettoie pas.** Les 4 entreprises, les 14 employés, le numéro CNPS
et les 2 identifiants de portail ont été lisibles sans session. Il faut partir
du principe qu'ils ont pu être collectés.

---

## 7. Les trois dernières tables lisibles — fermées le 24/10/2026

`enterprises` et `work_schedules` étaient laissés ouverts au §6 *faute de
preuve*. La preuve a été faite.

### La preuve : le parcours public n'utilise aucun accès direct

| Page publique | Appels `.from()` |
|---|---|
| `/` — `LandingPage` | **0** |
| `/poste` — `PostePointage` | **0** |
| `/employee/login` | **0** |
| `/dashboard-preview` | **0** |

Ce parcours appelle **5 fonctions**, toutes `SECURITY DEFINER` (**mesuré 5/5**) :

`encheck_entreprise_par_code` · `encheck_pointages_historique` · `encheck_punch`
· `encheck_employee_login_qr` · `encheck_pauses_bandeau`

### La preuve après fermeture

Sous le rôle `anon`, mesuré :

```
RPC encheck_entreprise_par_code ...... OK (répond)
LECTURE DIRECTE enterprises .......... REFUSÉE
LECTURE DIRECTE work_schedules ....... REFUSÉE
LECTURE DIRECTE employees ............ REFUSÉE
```

**C'est la démonstration complète** : la fonction qui a besoin de lire `enterprises`
répond toujours, alors que la lecture directe est refusée. `SECURITY DEFINER` fait
exactement son travail.

### Ce qui reste lisible sans session : 3 tables, 0 donnée personnelle

| Table | Lignes | Contenu |
|---|---|---|
| `absence_motifs` | 7 | `code`, `label`, `emoji`, `color` — des libellés |
| `enterprise_holiday_overrides` | 218 | quels jours fériés sont travaillés, par entreprise |
| `public_holidays` | 92 | `name`, `date`, `country_code`, `overtime_rate` — un calendrier |

**Laissées ouvertes volontairement** : un calendrier de jours fériés n'identifie
personne. Risquer une panne pour fermer un calendrier public serait un mauvais
échange.

### Bilan de la session

| | Avant | Après |
|---|---|---|
| Tables rendant des lignes à un visiteur | **37** | **3** |
| Tables contenant des données **personnelles** lisibles | **≥ 2** | **0** |
| Tables où `anon` peut supprimer | 9 | **0** |
| Tables où `anon` peut modifier | 6 | **0** |
| RPC du parcours public fonctionnelles | 5 / 5 | **5 / 5** |
| Fonctions d'audit temporaires restantes | — | **0** (nettoyées) |

---

## 8. Sauvegarde automatique — 24/10/2026

### Le problème

L'offre gratuite de Supabase **n'a aucune sauvegarde automatique** (vérifié).
Et `pg_dump`, l'outil standard, demande un accès direct à la machine qui n'est
pas disponible ici.

### La solution trouvée : `pg_cron` était déjà installé

| Constat | Valeur |
|---|---|
| PostgreSQL | **17.6** |
| Extension `pg_cron` | **1.6.4 — déjà active** |
| Tâches déjà programmées | 3 (`radar-run-all`, `encheck-alertes-scan`, `encheck-cloture-pivotable`) |

`pg_cron` est un planificateur **à l'intérieur de la base** : il exécute du SQL
à heure fixe, même si personne n'ouvre le site. **Gratuit, sans service
extérieur, insensible à un redéploiement.**

### Ce qui a été créé

| Objet | Rôle |
|---|---|
| `encheck_sauvegardes` | Registre — une ligne par sauvegarde |
| `encheck_sauvegarde_tables` | Contenu — une ligne par table et par sauvegarde, en JSON |
| `encheck_sauvegarde_executer()` | Effectue la copie complète |
| `encheck_sauvegarde_restaurer_table()` | Restaure **une** table |
| `encheck_sauvegarde_purger()` | Garde 14 sauvegardes |
| Tâche `0 2 * * *` | Sauvegarde — 03:00 à Cotonou |
| Tâche `30 2 * * *` | Purge — 03:30 à Cotonou |

### Ce qui a été mesuré

| Point | Valeur |
|---|---|
| Tables copiées | **131** |
| Lignes copiées | **8 368** |
| Taille d'une sauvegarde | **8 Mo** |
| Durée | **960 ms**, puis 798 ms |
| Sauvegardes réussies | **3 / 3** avant purge |
| Contenu relisible | **oui** — `donnees->0->>'first_name'` → « Reine » |

### Ce qui a été prouvé par l'épreuve

**1. La restauration marche vraiment.** Sur une table de test, jamais sur les
données réelles :

```
3 lignes créées (alpha 10.50, beta 20.75, gamma 30.00)
→ sauvegardées
→ TOUT EFFACÉ (0 ligne)
→ restaurées
→ 3 lignes revenues, valeurs ET types identiques
```

**2. La purge ne laisse rien derrière.** Avec une limite de 1 : 3 sauvegardes
→ 1, 262 lignes de détail → 131, **0 orphelin**.

### ⚠️ Une faille que j'ai créée en croyant en fermer une

`REVOKE ALL ON FUNCTION ... FROM anon` **ne suffit pas**.

PostgreSQL accorde `EXECUTE` à **`PUBLIC`** par défaut sur toute fonction
créée. `anon` hérite de `PUBLIC`. Mesure après mon premier `REVOKE` :
**`anon` pouvait toujours exécuter la restauration** — donc effacer et
réécrire n'importe quelle table.

Correctif : `FROM public, anon, authenticated`. Vérifié après : `false` × 3.

### ⚠️ Ce que cette sauvegarde ne protège PAS

**Elle vit dans la même base que les données qu'elle protège.**

| Protège contre | Ne protège PAS contre |
|---|---|
| ✅ suppression accidentelle de lignes | ❌ suppression du projet Supabase |
| ✅ mauvaise manipulation en migration | ❌ perte du mot de passe du compte |
| ✅ corruption d'une table | ❌ facture impayée |

**Une copie hors de la base reste nécessaire.** Elle ne demande plus
`pg_dump` : `encheck_sauvegarde_tables` contient du JSON directement
exportable.

---

## 9. La surveillance de la sauvegarde — 24/10/2026

**Une sauvegarde qui échoue en silence est pire qu'une absence de sauvegarde**,
parce qu'on **croit** être protégé. La tâche de 3h peut ne plus tourner
(désactivée, renommée, base saturée) et personne ne le verrait avant le jour
où l'on a besoin de restaurer.

`encheck_sauvegarde_surveiller()` compare la dernière sauvegarde **réussie** à
l'heure actuelle. Au-delà de **48 h**, elle crée une alerte de gravité
**`critique`** dans `encheck_alertes` — le système d'alertes que l'application
affiche déjà. Une seule alerte par jour.

### Tâches programmées (vérifiées actives)

| Heure Cotonou | Tâche |
|---|---|
| **03:00** | Sauvegarde complète |
| **03:30** | Purge (garde 14) |
| **04:00** | Surveillance |

### Épreuve réelle du cas d'échec

Registre reculé de 5 jours (rien d'autre touché), puis appel :

> **ALERTE CRÉÉE**, gravité « critique » — *« La dernière sauvegarde réussie
> date du 30/11/2026 à 21:52 — plus de 48 h. La tâche quotidienne ne tourne
> plus. »*

Puis : date réelle rétablie, alerte de test supprimée, **vérifié : 0 alerte de
test restante**.

### `pg_cron` exécute réellement

Mesuré dans `cron.job_run_details` : les tâches existantes tournent toutes les
5 et 10 minutes, statut **`succeeded`**. Le planificateur est vivant.

---

## 10. Export hors de la base — 24/10/2026

### Le problème qui restait

La sauvegarde de 3 h vit **dans la base qu'elle protège**. Si le projet
Supabase disparaît, données **et** sauvegardes disparaissent ensemble.

Et je ne pouvais pas simplement « sortir un fichier » de mon côté : **8 Mo de
données**, alors que mes outils ne peuvent en lire qu'une petite fraction.

### La solution : un bouton dans l'application

`/export-sauvegarde`, sous `<AdminRoute requireSuperAdmin>`.

C'est **votre navigateur**, avec **votre session**, qui télécharge le fichier.
Les données vont de la base à votre ordinateur **sans passer par aucun
intermédiaire** — ni par moi, ni par un service tiers.

### Ce qui a été créé

| Objet | Rôle |
|---|---|
| `encheck_export_complet()` (SQL) | Rend les 131 tables en JSON |
| `src/pages/ExportSauvegarde.jsx` | Le bouton et le téléchargement |
| `src/pages/ExportSauvegarde.css` | La mise en page |
| Route `/export-sauvegarde` | `AdminRoute requireSuperAdmin` |
| `src/services/__tests__/exportSauvegarde.test.jsx` | **8 tests** |

### Double verrou

| Verrou | État mesuré |
|---|---|
| `anon` peut exécuter l'export | **`false`** |
| `authenticated` peut exécuter l'export | `true` |
| Écran | `AdminRoute requireSuperAdmin` |
| `anon` peut restaurer | **`false`** |
| `anon` peut lancer la surveillance | **`false`** |

### Ce qui est prouvé

| Preuve | Résultat |
|---|---|
| La fonction rend bien tout | **131 tables, 8 368 lignes** |
| Le fichier contient **toutes** les tables renvoyées | 8 tests, dont un qui compare la liste exacte |
| Aucune requête réseau | `fetch` **jamais appelé** |
| Nom du fichier daté | `encheck_export_2026-10-24.json.gz` |
| Un échec serveur est **affiché** | oui — et **aucun fichier produit** |
| Contre-épreuve | bug remis → **4 tests tombent** |

### ⚠️ Un vrai bug trouvé par les tests

Mon premier code utilisait `Blob.stream()`. **jsdom ne l'implémente pas**, et
`CompressionStream` existait malgré tout : la compression levait
« `.stream is not a function` », et **l'export ne produisait rien, sans le
moindre message**.

Correctif : vérifier **les deux** (`CompressionStream` **et**
`Blob.prototype.stream`), et à défaut produire le JSON non compressé.

**Sans ces tests, le bouton aurait échoué en silence chez vous.**

### ⚠️ Le fichier contient les mots de passe

`pin_hash`, `password_hash`, `qr_token`, `machine_pin`. C'est **nécessaire**
pour qu'une restauration rende les comptes utilisables — mais cela rend le
fichier **aussi sensible que la base elle-même**.

Le fichier a la même valeur qu'un trousseau de clés : ni Git, ni messagerie,
ni dossier partagé. `.gitignore` couvre déjà `backups/`.

### Un test du dépôt m'a attrapé

`cablageRpc.test.js` exige que **tout** appel `rpc()` soit soit déclaré dans une
migration du dépôt, soit inscrit sur une liste assumée. Mon nouvel appel a fait
échouer la suite complète (**1 échec sur 3 465**). J'ai écrit la migration
`20261205000006_export_sauvegarde.sql` — c'est la voie honnête, pas la liste.
