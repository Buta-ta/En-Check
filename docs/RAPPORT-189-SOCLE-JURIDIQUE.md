# Round 189 — R1 + R2 : le socle juridique modifiable sans code

> **Ce qui a été livré.** Le socle que le fondateur a demandé — une base de
> règles légales datées, sourcées, modifiables par un super-administrateur
> **sans toucher au code** — et l'écran qui permet de le faire.
>
> **Ce qui n'a pas été fait, et volontairement :** il n'est **pas branché** aux
> calculs. Une valeur modifiée ici ne change aucun bulletin. C'est le lot
> suivant, et l'écran le dit à l'utilisateur.

---

## 1. R1 — la base : `20261215090000_socle_juridique_versionne.sql`

### Pourquoi ce n'est pas un second socle

Il en existait déjà un, et il fonctionne : `encheck_regles_temps_travail`
(round 184), versionné, chaîné, verrouillé, écrit par RPC. À côté, une table
`encheck_pays_config_versions` dort **sans être lue** par le code.

Le fondateur a demandé « un socle solide ». La réponse est **étendre le modèle
existant**, pas en inventer un troisième — trois socles, c'est trois vérités qui
se contredisent.

### Ce que la migration ajoute

| Objet | Rôle |
|---|---|
| `encheck_socle_sources` | un texte **enregistré** : référence, URL, éditeur, niveau de preuve, **date de lecture** |
| `encheck_socle_regles` | une règle **datée** : pays, domaine, clé, valeur, unité, article, source, motif, chaînage |
| `encheck_socle_a_la_date()` | quelle valeur s'applique, **et depuis quand on ne l'a pas relue** |
| `encheck_socle_lignes()` | toutes les règles en vigueur d'un pays, avec l'âge de leur preuve |
| `encheck_socle_historique()` | la suite des décisions d'une clé — rien n'est jamais réécrit |
| `encheck_socle_ecrire()` | **la seule porte d'écriture**, réservée au super-admin |
| `encheck_socle_source_ecrire()` | enregistrer une source ; sa date de lecture **ne peut pas reculer** |

### Les trois natures, séparées à la racine

C'est le cœur de la demande. Aujourd'hui, une seule table porte des choses qui
n'ont rien en commun :

| Nature | Exemple | Qui écrit | Dérogeable ? |
|---|---|---|---|
| **légale** | 40 h, 12 %, temps partiel à 1/5 | **super-admin seulement** | **jamais** |
| **entreprise** | repos choisi à 11 h, alerte à 44 h | le client | oui, dans les bornes |
| **nominative** | un salarié à 35 h | l'admin | oui, verrou super-admin |

Les mélanger est exactement ce qui a produit un `daily_threshold: 8` traité
comme un réglage client pendant 185 rounds. La contrainte `nature_regle` le
rend désormais impossible à réintroduire par accident.

### Les quatre conditions d'une écriture

Une règle légale ne s'écrit que si les quatre preuves sont là :

1. **la valeur** — un nombre, pas zéro (zéro supprimerait le contrôle) ;
2. **la date d'effet** — depuis quand elle s'applique ;
3. **la source** — enregistrée, **lue** (`NON_LU` est refusé), et du bon pays
   (une source supranationale, sans pays, fonde n'importe lequel) ;
4. **le motif** — 10 caractères au moins, parce qu'un changement sans raison
   est indistinguable d'une faute de frappe.

Plus une cinquième, sur la citation : **l'article doit se nommer comme un
article** (`art. 147`, pas `147` ni `voir le code`).

### 🔴 Mon erreur, et ce qu'elle m'a appris

J'ai d'abord exigé que l'article cité **apparaisse dans la référence du texte** :
que « art. 147 » soit une sous-chaîne de « Loi n° 98-004 du 27 janvier 1998
portant Code du travail ». **Aucune référence réelle ne contient ses propres
numéros d'articles.** Ce contrôle aurait refusé **chaque** règle du Bénin.

Un garde-fou qui refuse tout n'est pas un garde-fou, c'est une panne. Corrigé :
on vérifie que l'article **est bien un article**, et on ne prétend **pas**
prouver qu'il dit ce qu'on croit. Ça, seul un humain qui a lu le texte peut le
dire — d'où `lu_le` sur la source et `motif_maj` obligatoire.

### Les deux autres pièges corrigés en chemin

- **La RLS ne donne pas le droit de lire.** Une politique dit *quelles lignes*
  sont visibles ; elle ne donne pas le privilège `select`. Sans `grant select`,
  un super-admin recevait `permission denied` malgré sa politique. C'est le
  même piège que le 403 du 12/12/2026.
- **Le banc de test doit avoir les droits de la production.** Mes fonctions
  factices n'étaient pas `security definer`, contrairement aux vraies : la
  policy échouait pour une raison qui n'existait pas en production.

---

## 2. R2 — l'écran : `/socle-juridique`

**Super-administrateur uniquement** — et pas seulement par le routeur : les RPC
refusent tout autre rôle. Une page qu'on oublierait de garder resterait
inutilisable côté base.

### Ce que l'écran montre

| Colonne | Ce qu'elle dit |
|---|---|
| Règle | le domaine, la clé, le libellé |
| **Fiche** | la valeur du code (`bj.js`), avec son article |
| **Base** | la valeur enregistrée, et **depuis quand** |
| Source et preuve | la référence, **et l'âge de la lecture** en mots |
| État | identique · absente de la base · absente de la fiche · valeurs différentes · **unités différentes** |
| Action | « Nouvelle version » (une par ligne) |

### Le chiffre que personne n'affiche

`ageDeLaPreuve()` transforme une date de lecture en phrase : *« relue il y a
4 mois »* ou *« non revérifiée depuis 1 an et 2 mois »*.

Silae a une équipe légale qui relit 900 conventions chaque semaine. Nous ne
l'avons pas — mais nous pouvons **rendre le doute visible**. C'est plus honnête
que la plupart des concurrents, et c'est calculable dès aujourd'hui.

### Le panneau d'écriture

Cinq champs (D-020 : 560 px, deux boutons) : valeur, date d'effet, article,
source, motif. Le refus s'affiche **avant** l'aller-retour, avec le motif exact
pour chaque champ manquant.

---

## 3. Le lien entre le code et la base : mesuré, jamais corrigé

`src/lib/socleVersionne.js` compare `bj.js` et la base. **Il ne corrige rien.**

Cinq états, et aucun ne se déguise en un autre :

| État | Signification |
|---|---|
| `identique` | même valeur, même unité |
| `code_seul` | le code a la règle, la base pas encore |
| `base_seule` | la base a une valeur que la fiche ne connaît pas |
| `divergent` | même clé, valeurs différentes — quelqu'un doit trancher |
| **`unite_differente`** | même chiffre, **unités différentes** |

⚠️ Le cinquième est le plus important : **40 heures par semaine n'est pas
40 heures par mois**. Les dire « identiques » parce que le nombre est le même
serait la faute de calcul la plus coûteuse du produit.

Le module **lit la vraie fiche** : 41 règles numériques, mesurées, aucune clé
dupliquée. Les règles non numériques (`verbal_ou_ecrit`, `hebdomadaire`, les
listes de mentions) **restent dans la fiche** : elles n'ont pas d'unité, ne se
comparent pas par ordre, et une colonne `numeric` les dénaturerait.

---

## 4. Ce qui n'est pas fait

| Point | Pourquoi |
|---|---|
| **Le branchement aux calculs** | Lot distinct. Le socle enregistre et prouve ; il ne paie rien encore. L'écran l'écrit noir sur blanc. |
| **Les captures clair + sombre** | Playwright a échoué (téléchargement du navigateur bloqué dans la sandbox). La fiche de page déclare la dette. |
| **L'import automatique de `bj.js` vers la base** | Volontairement absent : un import qui écrase la base effacerait une mise à jour faite à la main. L'écran montre l'écart, un humain décide. |
| **`encheck_pays_config_versions`** | Toujours dormante. Elle recouvre le même besoin ; il faudra décider si on la migre ou on la supprime — **pas dans ce round**. |

---

## 5. Les nombres

| Mesure | Valeur |
|---|---|
| Tests ajoutés | **59** (27 en Postgres réel + 32 purs) |
| Suite complète | **396 fichiers / 5 663 tests verts** |
| ESLint | 0 sur les 6 fichiers touchés |
| `npm run charte` | aucun FAIL imputable à ce lot |
| Build de production | vert (20,99 s) |

---

## 6. Ce que je retiens de la demande

> « un socle solide + mise à jour du socle par un superadmin quand la loi
> évolue, SANS toucher au code »

Le point n'est pas la base de données. C'est que la mise à jour soit **tracée,
sourcée et datée** — sans quoi on aurait gagné en vitesse ce qu'on aurait perdu
en preuve. Un super-admin qui passe la majoration de 12 % à 15 % en trois clics
doit laisser derrière lui : quelle valeur, depuis quand, d'après quel texte,
et **pourquoi**.

C'est ce que les quatre conditions de `encheck_socle_ecrire` garantissent — et
c'est aussi la seule chose que cette migration ne laisse pas contourner.
