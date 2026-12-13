# Le principe de construction des règles

**Décision fondatrice — 24 octobre 2026.**
**Statut : opposable.** Ce document s'applique à **tout** ce qu'En-Check développe,
quel que soit le pays, quel que soit le module.

---

## 1. Le principe, mot pour mot

> Tout ce qu'on construit, on le construit sous ce principe :
>
> 1. On cherche d'abord **la valeur légale, la règle légale** — que dit la loi du pays ?
> 2. Ensuite on cherche **les conventions collectives** du pays.
> 3. Si on n'a ni loi ni convention, on regarde **comment nos concurrents mondiaux**
>    (France, Europe, Afrique…) ont résolu notre problème.
> 4. Si le marché l'a résolu, on **s'inspire** des solutions qui pourraient nous
>    bénéficier — pour ne pas s'éloigner du marché en inventant des règles fictives.
> 5. À la solution retenue, on ajoute **la flexibilité** : la possibilité pour
>    l'entreprise de créer sa propre règle quand on n'a ni loi ni convention.

**Ce que le principe ne dit pas, et qu'il faut dire.** Il ne dit **jamais** qu'une
pratique de marché est une règle. Il dit qu'elle évite d'inventer. La différence est
tout entière dans la section 2, et c'est elle qui rend le principe tenable devant un
contrôleur.

---

## 2. La marche qui fonde, et les marches qui n'ont pas ce pouvoir

| Marche | Source | Produit | Opposable ? | Nature enregistrée |
| --- | --- | --- | --- | --- |
| 1 | Loi, décret, arrêté | une règle | **oui** | `legal` |
| 2 | Convention collective | une règle | **oui** | `convention` |
| 3 | Pratique du marché | une **observation** | non | *aucune* |
| 4 | Inspiration du marché | une **valeur de travail** | non | `entreprise` |
| 5 | Décision d'entreprise | une **valeur de travail** | non | `entreprise` |

**🔴 La règle qui ne se négocie pas.** Une pratique de marché **n'est jamais** une
source de droit. Si on la rangeait au même rang que la loi, on créerait une troisième
autorité qui n'existe dans aucun système juridique. Un contrôleur demanderait « de quel
texte ? » — et il n'y aurait pas de texte, seulement la pratique d'un concurrent.

Ce serait **exactement la règle fictive** que le principe veut éviter, avec en plus
**l'apparence du sérieux**. Le dépôt a déjà payé cette faute une fois : un barème
**ivoirien** (15/50/75/100) présenté comme **béninois** par deux sites d'avocats — deux
échecs documentés dans `METHODE-BASES-JURIDIQUES-PAYS.md`.

**Ce que devient une valeur inspirée.** Elle est enregistrée **sous nature
`entreprise`**, avec une **trace** qui nomme son origine (« inspiré de : pratique
française… »). Elle ne se cite pas comme un article ; elle se cite dans le motif.

**⚠️ Une inspiration sans origine nommée est refusée.** Sans origine, elle n'a aucun
avantage sur un chiffre tiré au hasard — et elle prétend le contraire.

**💡 Et un principe de faveur, universel.** Quand la loi **pose un plancher** (les
heures supplémentaires : 12 % de la 41e à la 48e heure, art. 147), une convention peut
faire **mieux**, jamais moins. Une valeur inspirée d'ailleurs peut donc être **plus
favorable** que le plancher, librement — ce n'est pas une infraction.

**⚠️ Mais le principe de faveur ne dispense de rien quand la loi ne dit RIEN.** Pour
les heures complémentaires, aucun texte ne fixe de plancher **ni de plafond** : il n'y
a pas de « plus favorable » à mesurer, parce qu'il n'y a pas de minimum de référence.
C'est précisément le domaine où la liberté de l'entreprise est entière — et où elle
aurait le plus tort d'inventer un chiffre sans le qualifier.

---

## 3. Comment on applique le principe, dans l'ordre

```
ÉTAPE 1 — Chercher la LOI du pays.
          Texte primaire, pas une synthèse. Si trouvé et lu : c'est la règle.
          → on s'arrête ici. On n'a pas besoin du marché.

ÉTAPE 2 — Chercher la CONVENTION collective applicable.
          Si trouvée et lue : c'est la règle (jamais moins favorable que la loi).
          → on s'arrête ici.

ÉTAPE 3-4 — Aucune des deux ? Regarder le marché.
          France, Europe, Afrique : comment le problème a-t-il été résolu ?
          Ce n'est PAS une source. C'est une étude de solutions existantes.

ÉTAPE 5 — Retenir une valeur, la qualifier, la tracer.
          La valeur s'enregistre comme décision d'entreprise, avec son origine.
          L'entreprise peut la modifier à tout moment : c'est SA règle.
```

**⚠️ L'ordre ne se saute pas.** On ne regarde le marché **que** si la loi et la
convention manquent. Sauter l'étape 2 parce qu'on a trouvé une pratique étrangère
ferait préférer un concurrent à un texte national applicable.

---

## 4. Où c'est implémenté

| Objet | Fichier | Preuve |
| --- | --- | --- |
| Les cinq marches, leur portée, leurs refus | `src/lib/echelleDesSources.js` | 17 tests |
| La qualité d'une source (lue / non lue) | `src/lib/socleJuridique.js` | socle round 189 |
| La doctrine loi > convention > entreprise | `src/lib/socleJuridique.js` (`CONDUITE`) | round 152 |
| La recherche des textes, pays par pays | `docs/METHODE-BASES-JURIDIQUES-PAYS.md` | 6 temps + 6 bis |
| Le taux des heures complémentaires, cas d'école | `src/lib/tauxHeuresComplementaires.js` | rounds 191-194 |

---

## 5. Le cas d'école, et ce qu'il révèle du trou

Le **taux de majoration des heures complémentaires** au Bénin :

| Marche | Résultat mesuré |
| --- | --- |
| 1 · Loi | ❌ Aucun texte national ne le fixe. La fiche le **dit** (`ne_dit_pas`) : l'arrêté 469/2004 « plafonne leur nombre, il ne dit pas ce qu'elles valent ». |
| 2 · Convention | ⚠️ Relève de la convention de branche — variable selon l'entreprise. |
| 3-4 · Marché | ✅ **C'est ici que se place la recherche comparative — et elle n'était pas faite.** |
| 5 · Entreprise | ✅ Le taux est saisissable depuis le round 191. |

Le produit savait donc faire les marches **1, 2 et 5**, et **sautait la 3 et la 4**.
Une entreprise sans loi ni convention n'avait **aucun point de départ** : elle devait
saisir un chiffre au hasard, ou recopier ce qu'un concurrent lui racontait.

**⚠️ Ce que le produit refuse, et qui est le bon comportement.** Il refuse la nature
`legale` pour ce taux : si quelqu'un saisit « taux légal de 10 % », le validateur
rejette, parce qu'aucun texte national lu ne le fixe. Le taux est saisi comme
`convention` ou `entreprise`, avec source, article et date.

---

## 6. Le conflit que ce principe a révélé — **il faut le trancher**

**Constat, en écrivant ce document.** Le schéma actuel **exige** d'une décision
d'entreprise qu'elle cite un **article** et qu'elle porte une source **lue** :

```sql
-- supabase/migrations/20261217100000_taux_heures_complementaires.sql
source_reference text not null,
source_preuve   text not null,   -- contrainte : LU | LU_PARTIELLEMENT
article_cite    text not null,   -- contrainte : doit matcher /(article|art\.?)\s*\d/
```

et `validerTauxComplementaires` applique la même règle (« citez l'article de la
convention »).

**Or votre marche 5 dit l'inverse** : quand il n'y a **ni loi ni convention**,
l'entreprise crée sa règle. Elle n'a **aucun article à citer** — il n'y a pas de texte.
Aujourd'hui, elle ne peut pas l'enregistrer : la base refuserait.

**Autrement dit : la marche 5 existe en doctrine, pas en base.** Le produit dit
« l'entreprise fixe sa règle » et l'empêche de le faire dès qu'aucun texte n'existe.

**Trois façons de sortir, et leurs conséquences :**

| Option | Ce qu'on change | Ce qu'on gagne | Ce qu'on risque |
| --- | --- | --- | --- |
| **A** — `article_cite` facultatif si `nature = 'entreprise'` | Une contrainte SQL + le validateur JS | La marche 5 devient réelle | Une décision sans article pourrait passer pour du droit si l'écran ne l'étiquette pas |
| **B** — garder l'obligation | Rien | Aucun risque de confusion | La marche 5 reste morte ; l'entreprise continue de saisir un faux article |
| **C** — un champ `origine` dédié | Nouvelle colonne `origine text` | La trace de l'inspiration est structurée, cherchable | Un peu plus de schéma ; il faut la remplir |

**Ma recommandation : A + C.** Rendre l'article facultatif **pour la seule nature
`entreprise`** (jamais pour `convention`, où il reste indispensable), et ajouter une
colonne `origine` qui reçoit la trace de l'inspiration. Le validateur JS et la
contrainte SQL doivent être changés **ensemble** — le dépôt a déjà payé une divergence
entre les deux (round 191 : le JS acceptait « voir la convention » que Postgres
refusait, l'écran promettait un accord suivi d'un refus serveur).

**⚠️ Je ne l'ai pas fait sans votre accord** : c'est une règle de droit du travail qui
touche à la paie, et vous avez demandé que le produit ne dise jamais le contraire de ce
qu'il fait. Dites-moi « A + C » et je le livre avec ses tests des deux côtés.

---

## 7. Ce qui reste à faire, maintenant que le principe est écrit

1. **La recherche comparative (marche 3)** n'est pas faite pour les domaines où la loi
   manque. C'est un travail de fond, pas une ligne de code.
2. **Le trou de la marche 5** (section 6) attend votre arbitrage.
3. **Les rapports 193 et 194** contiennent des exemples chiffrés à 10 % / 15 % qui ne
   viennent d'**aucun texte**. Ils doivent être réécrits avec des taux réels (12 % et
   35 %, art. 147) ou étiquetés « exemple arithmétique ». **Ce n'est pas fait.**
