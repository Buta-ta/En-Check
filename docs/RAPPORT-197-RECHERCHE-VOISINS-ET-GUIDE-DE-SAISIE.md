# Round 197 — La marche avant le chiffre

**Recherche comparative des voisins + guide de saisie du taux des heures complémentaires**
*24 octobre 2026 — suite verte : 437 fichiers, 6 278 tests. Build : 29,4 s.*

---

## 1. Le résultat de la recherche, et il n'est pas celui qu'on attendait

On est allés chercher un taux chez les voisins pour **ne pas inventer**. On n'en a
ramené aucun — et on a trouvé mieux : **une structure partagée**.

| Pays | Texte | Ce qu'il dit des heures complémentaires |
| --- | --- | --- |
| **Bénin** | loi 98-004 + arrêté 469/2004, art. 5 | conditions et limites **fixées** ; **taux non fixé** |
| **Côte d'Ivoire** | loi 2015-532, **art. 21.2** | « … dans des conditions et limites prévues **par décret** » |
| **Togo** | Code du travail 2020, **art. 58** | « … dans des conditions et limites prévues **par arrêté** » |
| **Sénégal** | décret **70-183** (20/02/1970) | « majorées proportionnellement au salaire » — taux par défaut **non lu** |
| **Cameroun** | décret **68/DF/249** (10/07/1968) | ne traite **que** des heures **supplémentaires** |

**La conclusion qui change la formulation :** le silence béninois n'est pas une lacune,
c'est **une compétence déléguée**, et **trois pays de la sous-région l'ont écrite de la
même façon**. On ne dira donc plus « la loi ne dit rien » — c'est faux, et ça décourage
la recherche du texte qui existe peut-être.

### Et il n'y a rien à importer

Le seul barème complet connu est **français** (10 % dans le dixième, 25 % au-delà), et il
est **indissociable de son plafond** : la France autorise le tiers par accord, et c'est
pour cette tranche que les 25 % existent. Le plafond béninois est le **dixième, sans
extension**. Importer les 25 % importerait une tranche qui n'existe pas ici.

> **Marche 3-4 : aucune inspiration n'est retenue.** Ce n'est pas un abandon, c'est un
> résultat — le marché n'a rien à copier sur ce point précis. Le champ `origine` reste
> donc **vide**, et c'est sa raison d'être : il refuse de se remplir sans source.

⚠️ **Ce que l'étude ne prouve pas**, et qui est écrit dans le document : les textes
ivoirien et togolais sont lus en **reproduction** (rang 2), le Sénégal et le Cameroun en
**synthèses** (rang 2-3). Rien n'entre dans une fiche pays.

---

## 2. Le guide : la question avant le champ

### Le défaut n'était pas dans le chiffre, il était dans la question

Un écran qui affiche **« Majoration (%) : [____] »** reçoit toujours un chiffre. Personne
ne laisse un champ numérique vide. L'employeur sans convention tape ce qu'il a entendu
dire. Le produit enregistre alors une valeur d'apparence sérieuse, **sans source**.

« Quel taux ? » suppose qu'il y a un taux à trouver. Or la première question est
**« avez-vous une convention ? »** — et sa réponse détermine tout.

### Trois réponses, trois chemins

| Réponse | Ce qui s'ouvre | Nature enregistrée |
| --- | --- | --- |
| **Oui, une convention s'applique** | le champ, **si** « j'ai la convention sous les yeux » est coché | `convention` |
| **Non, aucune convention** | le champ, avec **motif obligatoire** et date d'effet | `entreprise` |
| **Je ne sais pas** | **rien** — les heures sont comptées, non valorisées, et restent dues | *aucune* |

### ⚠️ Le piège que le code a fermé en cours de route

J'avais d'abord écrit : « ne saisissez pas encore »… **en laissant le champ ouvert.** Un
test a protesté. Il avait raison, et c'est le défaut le plus instructif du round :

> **Une phrase ne bat jamais un champ.** Si le champ est là, il se remplira — et ce
> « 10 % en attendant » serait enregistré comme **conventionnel**, avec un article
> inventé. Dans six mois, il serait cité comme la preuve que la convention dit 10 %.

Désormais : **répondre « oui » ne suffit pas**, il faut avoir le texte sous les yeux. Le
champ reste fermé autrement, et l'écran dit pourquoi.

### Ce que l'écran dit du droit — mot pour mot

> « La loi renvoie les conditions et limites à un arrêté. L'arrêté lu fixe le plafond, le
> mur et le droit de refus — mais pas le taux. Le taux relève donc de la convention de
> branche ou, à défaut, de la décision de l'employeur. **Nous n'avons pas lu d'arrêté qui
> le fixe.** »

La dernière phrase est le cœur : elle dit **ce qu'on a lu et ce qu'on n'a pas lu**, au
lieu de laisser croire qu'on a tout épuisé.

---

## 3. Ce qui est livré

| Fichier | Rôle | Preuve |
| --- | --- | --- |
| `docs/RECHERCHE-COMPARATIVE-HEURES-COMPLEMENTAIRES.md` | l'étude des cinq voisins, avec ses limites | — |
| `src/lib/guideSaisieTaux.js` | les trois marches, les textes, le refus du défaut | 24 tests |
| `src/components/TauxHeuresComplementaires.jsx` | la marche s'affiche **avant** le champ | 30 tests (16 → 30) |

**Deux tests méritent d'être nommés**, parce qu'ils gardent l'avenir :

- *« aucun parcours ne renvoie de valeur numérique de taux »* — le jour où quelqu'un
  ajoutera `tauxParDefaut: 10`, ce test le refuse **quel que soit le nom du champ**.
- *« la question posée ne contient pas le mot “taux” »* — la formulation est le garde-fou.

Et un test a été **corrigé, pas contourné** : celui qui interdisait « la loi ne dit rien »
échouait sur la phrase de **réfutation**, qui cite l'expression pour la rejeter. Le
découpage du test était faux ; le corriger évitait de supprimer la réfutation.

---

## 4. Ce qui reste ouvert

| Sujet | État |
| --- | --- |
| **Écran de changement de fondement** | ⏸ **en attente** — validé, non commencé. L'acte existe (round 196) ; il lui manque son écran. |
| **Notification de l'entreprise** | ⏸ non fait |
| **Sort du `BAREME_REPLI` 25/50 %** | ⏸ recommandation inchangée : garder, garantir l'étiquette, test de refus |
| **Arrêté béninois fixant le taux** | 🔎 à demander au ministère — pas sur le web |
| **Décrets ivoiriens du 15/04/2026** | 🔎 à lire : s'ils fixent un taux, ce serait la **première** inspiration nommable de la région |

---

## 5. En une phrase

**On a cherché un taux chez les voisins, on n'en a trouvé aucun — et on a compris
pourquoi : la loi renvoie, et ce renvoi est régional.** Le guide ne demande donc plus un
chiffre : il demande d'abord où l'on en est, refuse d'ouvrir le champ tant qu'on ne sait
pas, et quand l'employeur fixe sa propre règle, il l'étiquette comme telle.
