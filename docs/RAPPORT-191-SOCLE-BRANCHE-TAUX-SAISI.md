# RAPPORT 191 — Le socle branché, le taux saisi

**Branche** `arena/723c0479-en-check` · **PR** #563 · **Date** 2026-10-24

---

## Ce que le fondateur avait demandé

Deux dettes déclarées, « qui ne doivent pas être crues faites » :

1. **le taux des heures complémentaires** doit devenir un paramètre d'entreprise
   avec les garde-fous de R1 : valeur + date d'effet + source + motif, refusé
   sans source ;
2. **le socle juridique n'est toujours pas branché aux calculs** — l'écran le
   dit, et c'est encore vrai.

Ce rapport dit ce qui est fait, et — c'est la partie utile — **ce qui ne l'est
pas**.

---

## 1. Le socle est branché

### Le verrou, d'abord

Avant d'écrire une ligne de branchement, il fallait comprendre pourquoi
personne n'en avait écrit. Deux obstacles, tous deux réels :

| Obstacle | Constat |
|---|---|
| `encheck_socle_lignes` levait `42501` pour tout non-super-admin | Un client ordinaire n'aurait lu **aucune** règle. « Brancher » aurait rendu zéro partout. |
| `construireSemaine` est **synchrone** (`hoursCalculator.js` l. 2369) | Un `await` glissé dedans rend une promesse à la place d'un barème : la paie aurait compté zéro. |

### Ce qui a été ouvert, et exactement

`supabase/migrations/20261217090000_socle_lecture_entreprise.sql`

- `encheck_lecteur_du_socle()` = super-administrateur **ou** administrateur
  identifié ;
- politique de lecture sur `encheck_socle_regles` : `nature_regle = 'legale'`
  **et** `encheck_lecteur_du_socle()` — la nature est dans la politique, pas
  seulement dans la RPC. Une politique qui n'aurait filtré que par fonction
  aurait laissé passer les natures `entreprise` / `nominative` par un `select`
  direct ;
- sources lisibles par les mêmes, `anon` sans aucune politique ;
- `insert` / `update` / `delete` révoqués ; `encheck_socle_historique` et la RPC
  d'écriture **intacts** ;
- l'ouverture des deux RPC de lecture se fait par **substitution vérifiée de
  `pg_get_functiondef`** — jamais par recopie du corps.

**Pourquoi la substitution, et pas une recopie.** La première tentative avait
recopié `encheck_socle_a_la_date` pour n'en changer qu'une ligne. La copie avait
perdu `source_url` et inventé une origine `'socle'` alors que R1 rend
`'legale'`. Le banc SQL l'a vu. La règle est désormais : compter les
occurrences de l'ancre, remplacer, lever si l'ancre manque, et vérifier que le
compteur vaut +1.

### Le branchement, dans la page

`src/pages/HeuresSupplementaires.jsx`

- `socleBareme` est lu par `baremeDuSocle({ pays, reglesPays, date })` dans un
  `useEffect`, **avant** le calcul ;
- `decompteHebdoPays` prend le barème du socle dès qu'il existe — pas celui de
  la fiche. Reprendre la fiche écraserait la décision déjà prise par
  `valeurQuiSApplique` ;
- la condition `source === 'pays'` **reste** : elle dit que le pays déclare
  vraiment ses taux. Un pays muet garde son formulaire complet ;
- l'écran montre la provenance, et **dit quand le socle n'a pas été lu**.
  Un repli muet ferait passer le barème de la fiche pour un barème vérifié.

**Ce que ça change concrètement.** Fiche à 25 %, socle à 30 % fondé sur une
source lue → le barème rend **30 %** et nomme le désaccord. Source non lue ou
abrogée → la valeur du socle est **écartée**, la fiche reste, et rien ne prétend
le contraire. C'est prouvé dans `socleBrancheAuBareme.test.jsx`.

---

## 2. Le taux des heures complémentaires

### La table, et pourquoi elle est à part

`supabase/migrations/20261217100000_taux_heures_complementaires.sql`

Le socle **ne peut pas** porter une règle d'entreprise : il n'a ni
`entreprise_id` ni `employee_id`, et sa RPC filtre `legale`. Le taux a donc sa
propre table, à côté — c'est un choix, pas un oubli.

Invariants **dans la base** (un client peut appeler PostgREST sans passer par
l'écran ; ce qui n'existe que dans le navigateur n'existe pas) :

- `nature in ('convention', 'entreprise')` — `legale` est refusée avec un
  message qui explique qu'aucun texte national ne fixe ce taux ;
- `source_preuve in ('LU', 'LU_PARTIELLEMENT')` ;
- `taux between 0 and 200` ;
- motif ≥ 10 caractères pour une décision d'entreprise ;
- `article_cite ~* '(article|art\.?)[[:space:]]*[0-9]'`.

L'écriture passe **uniquement** par `encheck_taux_hc_ecrire(...)`, qui vérifie
l'accès (`42501`), chaîne `remplace_id` sur la version applicable à *sa* date, et
n'écrit jamais par-dessus : une correction est une nouvelle ligne.
La lecture passe par `encheck_taux_hc_a_la_date(...)` — **zéro ligne = pas de
taux**, ce n'est pas une erreur.

### 🔴 Un défaut trouvé en chemin

Le module JS et la base **ne disaient pas la même chose** sur l'article.

`validerTauxComplementaires` acceptait « voir la convention » : le texte est
non vide, donc valide. La base, elle, le refusait. Résultat : l'écran affichait
« Taux de 10 % fixé par … », puis l'enregistrement échouait. Un accord suivi
d'un refus serveur.

Corrigé : le JS applique désormais **le même motif que la contrainte SQL**.
Trois tests le figent (`article 12`, `art.66`, `Art. 147` passent ; « voir la
convention » non).

### L'écran

`src/components/TauxHeuresComplementaires.jsx`, monté dans la page **à côté du
constat qu'il explique**, et relié par `tauxHeuresComplementairesService.js`.

- le champ est **vide** — aucun 10 %, aucun 25 %. Ces taux sont français
  (L3123-29) ; les pré-remplir ferait payer à des salariés béninois une règle
  qui ne les concerne pas ;
- l'écran **dit pourquoi** il est vide : « comptées et non valorisées », et
  qu'aucun texte national ne fixe la majoration ;
- la validation tourne **à la frappe**, avec la même fonction que la base ;
- un refus de la base est affiché **tel quel** ;
- une lecture ratée n'est **pas** confondue avec « pas de taux » : l'écran le
  dit, et n'invite pas à saisir un champ qui existe peut-être déjà.

⚠️ Et il est **réellement monté** : `tauxMonteDansLaPage.test.jsx` vérifie que
la page appelle `encheck_taux_hc_a_la_date`, affiche un taux lu avec sa source
et son article, et distingue une panne d'une absence. Un composant parfait que
personne ne monte serait exactement la dette qu'on venait payer.

### Une phrase devenue fausse, corrigée

`src/lib/contratTravail.js` l. 400 disait : « le taux de majoration n'est pas
dans la fiche. Le produit ne les paie pas ». C'était vrai tant que rien ne lisait
de taux. Depuis, un taux peut être saisi et lu. La phrase dit maintenant le
**défaut** — sans taux renseigné, les heures sont comptées sans être valorisées
— sans nier que le taux puisse exister. Le test qui figeait l'ancienne formule a
été réécrit : il vérifie le fait, pas la tournure.

---

## 3. Ce qui n'est pas fait

| Point | État |
|---|---|
| **Le taux n'entre pas encore dans le calcul de paie** | La page le **lit et l'affiche**, et le constat des heures complémentaires le montrera. Le montant payé n'est pas recalculé à partir de lui. |
| **R7 — l'âge de la preuve** | Non commencé. C'est la recommandation suivante. |
| **Le socle ne porte toujours pas de règle d'entreprise** | Inchangé, et volontaire : ni `entreprise_id`, ni politique. Le taux a sa table pour cette raison. |
| **Les natures `entreprise` / `nominative` du socle** | Restent fermées à la lecture d'un admin d'entreprise. |

---

## 4. Les chiffres

```
Suite complète : 421 fichiers / 5 956 tests — tous verts
Référence avant ce round : 411 fichiers / 5 816 tests
Build : OK (vite build)
```

Nouveaux fichiers de test de ce round :

| Fichier | Tests |
|---|---|
| `constatSocleBranche.test.js` | 11 |
| `valeurQuiSApplique.test.js` | 19 |
| `baremeSocleBranche.test.js` | 11 |
| `baremeDuSocle.test.js` | 10 |
| `socleLectureEntrepriseSql.test.js` (PGlite) | 10 |
| `tauxHeuresComplementaires.test.js` | 26 |
| `tauxHeuresComplementairesSql.test.js` (PGlite) | 20 |
| `TauxHeuresComplementaires.test.jsx` | 16 |
| `socleBrancheAuBareme.test.jsx` | 10 |
| `tauxMonteDansLaPage.test.jsx` | 4 |

**137 tests** dans ces dix fichiers, tous verts.
Les deux bancs PGlite exécutent les migrations **pour de vrai** : contraintes,
RLS, chaînage `remplace_id`, rejouabilité.

---

## 5. La règle de fond, tenue

> Le produit compte, cite l'article et dit son ignorance ; il n'invente ni taux
> ni conformité, et ne donne jamais d'ordre au nom de la loi.

Ce round n'a inventé aucun taux. Il a rendu possible la saisie d'un taux réel,
avec sa preuve, en refusant tout le reste — à l'écran **et** dans la base. Et il
a rendu le socle lisible par ceux qui calculent, en disant chaque fois qu'il ne
l'a pas été.
