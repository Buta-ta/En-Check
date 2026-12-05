# 💾 Sauvegarder la base En-Check — gratuitement, sans rien installer

> **Pour qui ?** Toute personne qui gère En-Check et veut une sauvegarde réelle
> de la base. Aucune connaissance technique n'est nécessaire : il n'y a que
> des clics et des copier-coller.

---

## 1. Ce qu'il faut savoir d'abord (et qui n'est pas rassurant)

**Sur l'offre gratuite de Supabase, il n'y a AUCUNE sauvegarde automatique.**

Texte officiel de Supabase :

> « Est-ce que Supabase sauvegarde automatiquement ma base sur l'offre
> gratuite ? **Non**, mais vous pouvez faire des sauvegardes manuelles.
> Les sauvegardes quotidiennes et la restauration à un instant précis sont
> réservées aux offres Pro, Team et Enterprise. »

Et, plus grave :

> « Lorsque vous supprimez un projet, **nous retirons définitivement toutes les
> données associées, y compris les sauvegardes.** Cette action est
> irréversible. »

**Conséquence concrète :** aujourd'hui, si ce projet Supabase est supprimé ou
subit un incident, **il n'existe aucun moyen de le reconstruire.** Ni les
données, ni même la structure.

---

## 2. La bonne nouvelle : votre base est petite

Mesuré le 24/10/2026 :

| | |
|---|---|
| Taille totale de la base | **13 Mo** |
| Tables | 129 |
| Plus grosse table | `attendances` — 3 059 lignes, 1,4 Mo |

**13 Mo**, c'est le poids d'une photo. Une sauvegarde complète (structure
**et** données) tient dans un fichier compressé de quelques mégaoctets, qu'on
peut conserver n'importe où.

---

## 3. Pourquoi vous n'y arriviez peut-être pas

L'adresse de connexion directe de Supabase
(`db.<référence>.supabase.co`) **n'accepte que l'IPv6** sur l'offre gratuite.
Beaucoup de connexions internet n'ont pas d'IPv6 — d'où l'erreur
`Network is unreachable`, ou un simple « ça ne se connecte pas ».

**La solution : le *Session pooler*.** C'est une autre porte d'entrée, en IPv4,
qui parle à **la même base**. Même contenu, autre guichet.

Vous la trouverez dans Supabase : **Connect** (bouton en haut) → onglet
**Session pooler** → l'adresse ressemble à :

```
postgresql://postgres.cxggndvhwdolbtyezjde:[VOTRE-MOT-DE-PASSE]@aws-0-eu-west-2.pooler.supabase.com:5432/postgres
```

---

## 4. La sauvegarde automatique, gratuite, sans rien installer

On fait tourner `pg_dump` (l'outil officiel de PostgreSQL) **sur GitHub**, dans
le cloud. Votre ordinateur ne fait rien.

### Étape 1 — Récupérer votre mot de passe de base

Supabase → **Project Settings** → **Database** → **Database password**.
Si vous ne l'avez plus, cliquez **Reset database password** et notez-le.

### Étape 2 — Créer un dépôt PRIVÉ pour les sauvegardes

⚠️ **Ce dépôt doit être PRIVÉ.** Il contiendra vos données réelles : noms,
pointages, bulletins de paie.

### Étape 3 — Y ajouter le fichier de sauvegarde

Copiez le contenu de [`sauvegarde-github-actions.yml`](./sauvegarde-github-actions.yml)
dans un fichier `.github/workflows/sauvegarde.yml` de ce dépôt privé.

### Étape 4 — Enregistrer le secret

Dans le dépôt privé : **Settings** → **Secrets and variables** → **Actions** →
**New repository secret**.

| Nom | Valeur |
|---|---|
| `SUPABASE_DB_URL` | l'adresse *Session pooler* complète, mot de passe remplacé |

### Étape 5 — Lancer

Onglet **Actions** → **Sauvegarde de la base En-Check** → **Run workflow**.

Au bout de quelques minutes, la sauvegarde est téléchargeable dans les
**Artifacts** de l'exécution, et elle est conservée **90 jours**.

Par défaut, elle tourne **tous les jours à 3 h du matin**.

---

## 5. Ce que la sauvegarde contient — et ce qu'elle ne contient pas

### ✅ Contient

- **la structure complète** : les 129 tables, colonnes, types, contraintes,
  index, politiques de sécurité — y compris les 91 tables absentes du dépôt ;
- **les données** : tous les enregistrements ;
- **les rôles** de la base.

### ❌ Ne contient PAS

- **les fichiers du Storage** (photos de profil, justificatifs). La base ne
  contient que leur *adresse*, pas leur contenu. Il faut les exporter à part,
  depuis Supabase → Storage.
- **les utilisateurs d'authentification** (`auth.users`). Ils se sauvegardent
  séparément.
- **la clé racine du Vault**, si vous utilisez Vault. À conserver à part.

**Pour une sauvegarde complète**, il faudra ajouter ces trois éléments. La
structure et les données sont le plus gros morceau — et c'est ce que fait ce
fichier.

---

## 6. Le point le plus important : tester la restauration

**Une sauvegarde jamais testée n'est pas une sauvegarde.** C'est un fichier
dont on *espère* qu'il marche.

Une fois la première sauvegarde obtenue :

1. téléchargez le fichier `.dump` depuis les Artifacts ;
2. sur un ordinateur avec Docker, lancez une base vide :
   ```bash
   docker run --rm -e POSTGRES_PASSWORD=test -p 5433:5432 -d postgres:17
   ```
3. restaurez :
   ```bash
   pg_restore --no-owner --no-privileges -d postgresql://postgres:test@localhost:5433/postgres fichier.dump
   ```
4. vérifiez que `attendances` contient bien 3 059 lignes.

**Si ça restaure, vous avez une vraie sauvegarde.** Sinon, vous le savez
maintenant — pas le jour du sinistre.

---

## 7. Ce qui reste à faire ensuite

Une sauvegarde protège. Elle ne **corrige** pas. Une fois la sauvegarde en
place, il reste :

1. **les failles de sécurité** — 4 migrations écrites et testées, jamais
   appliquées ;
2. **les 91 tables absentes du dépôt** — le dépôt ne peut pas reconstruire
   l'environnement ;
3. **le corps des 322 fonctions** — non capturé ;
4. **la clé racine du Vault**, si Vault est utilisé.

L'ordre importe peu maintenant que la sauvegarde existe : on peut se tromper
sans tout perdre.
