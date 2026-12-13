# Décompte à la semaine ou au jour : ce que chacun rapporte

**Date** : 24 octobre 2026 · **Branche** : `arena/c90b9158-en-check` · **Round** : 174

Question posée : « y a-t-il un avantage à décompter au jour, et quels sont les
avantages si le décompte est en semaine ? »

Les deux existent. Ils ne portent pas sur la même chose.

---

## 1. Ce que le JOUR apporte

### L'avantage réel : la protection des semaines courtes

Un salarié qui fait **4 jours à 10 h** totalise 40 h. La loi ne voit **aucune**
heure supplémentaire. Le décompte au jour en voit **8**.

C'est un vrai avantage, et il concerne des salariés réels : temps partiel,
horaires comprimés, équipes de production en 4 jours.

### Le coût, symétrique

Le même mécanisme, sur une semaine de **6 jours à 7 h 30** (45 h), ne voit
**rien** là où la loi voit **5 h**. Le salarié perd.

**Le jour n'est donc pas « plus favorable » : il est favorable aux semaines
courtes et défavorable aux semaines longues.**

### Un second seuil qui n'existe pas dans la loi

Le moteur applique `overtime_major_after_hours` (2 h par défaut) : au-delà de
seuil + 2 h, l'heure passe au taux majeur **dans la journée**.

Mesuré : une journée de **10 h 30** déclenche 0 h 30 au taux majeur, alors que
la semaine correspondante peut ne faire que **31 h 30** — et que la loi ne
donnerait rien.

Le barème béninois n'a pas ce palier. Il bascule au-delà de la **48ᵉ heure de
la semaine** (art. 147), pas au-delà de « seuil + 2 h dans la journée ».

---

## 2. Ce que la SEMAINE apporte

C'est ici que se trouvent les gains les plus solides, et **ils ne sont pas tous
du calcul**. Deux relèvent de l'obligation de l'employeur.

### 2.1 Le contingent annuel de 240 h (art. 145)

Un décompte au jour **ne produit aucun cumul**. Il ne peut donc pas savoir
qu'un salarié a dépassé 240 h dans l'année, ni qu'un CDD de six mois a dépassé
son contingent proratisé de **120 h**.

Au-delà du contingent, la loi n'interdit pas : elle exige **l'autorisation
préalable de l'inspecteur du travail**. Une entreprise qui ne compte pas ne
peut pas demander l'autorisation — elle est en infraction sans le savoir.

**C'est le gain le plus important, et c'est un gain de conformité, pas de
calcul.**

### 2.2 Le plafond hebdomadaire de 60 h (art. 146)

La loi pose **deux** plafonds : 12 h par jour **et** 60 h par semaine.

Un plafond journalier ne remplace pas l'autre. Mesuré : **6 × 11 h = 66 h**
respecte le plafond de 12 h chaque jour et **viole** celui de 60 h.

Seul un décompte hebdomadaire peut le voir.

### 2.3 Les semaines à cheval sur deux mois

Une semaine qui traverse la fin du mois (lundi 29 septembre → dimanche
5 octobre) doit être vue **en entier**. Découpée au mois, elle produit deux
demi-semaines qui ne déclenchent rien : **50 h réelles deviennent 2 × 25 h**.

Le module `plafondHebdomadaire.js` traite déjà ce cas correctement — il calcule
des fenêtres lundi → dimanche, y compris à cheval.

### 2.4 Aucun seuil journalier dans la loi

Point contre-intuitif, vérifié au texte : **l'article 147 ne fixe pas de seuil
de 8 h**. Il fixe les paliers hebdomadaires (41ᵉ-48ᵉ, au-delà de la 48ᵉ) et
l'article 146 un plafond d'effectif de 12 h/jour.

Le « 8 h » que le produit applique **vient des réglages, pas de la loi**. Une
entreprise qui le présentait comme légal se trompait.

---

## 3. Ce qui existe déjà dans le code

C'est la découverte de ce round : **la mécanique hebdomadaire est là, testée,
et elle ne sert qu'aux alertes.**

| Élément | État |
|---|---|
| `plafondHebdomadaire.js` | Existe. Fenêtres lundi → dimanche, y compris à cheval. **10 tests.** |
| `agregerParSemaine()` | Existe et est appelé dans `hoursCalculator.js` (ligne 468). |
| `evaluerSeuilsHebdo()` | Existe, utilisé ligne 507. |
| Rôle actuel | **Alerte de dépassement uniquement. Aucun impact sur la paie.** |
| Paliers légaux 12 % / 35 % | **Inconnus du moteur.** Il connaît `rate_normal` et `rate_major`, pas la 48ᵉ heure. |
| Contingent annuel 240 h | **Non calculé.** |

---

## 4. Le montage « jour pour payer + semaine pour contrôler »

### Ce qu'il fait

1. le calcul au jour continue de produire les heures **payées** ;
2. un calcul hebdomadaire parallèle produit le **plancher légal** ;
3. si le plancher hebdomadaire dépasse le payé au jour, un **écart** est affiché
   et payable ;
4. le contingent annuel et le plafond de 60 h deviennent des **contrôles bloquants**.

### Ce qu'il coûte — mesuré, pas estimé

| Fichier | Lignes | Ce qu'il faudrait y changer |
|---|---|---|
| `plafondHebdomadaire.js` | — | Ajouter le calcul des paliers 12 % / 35 % sur une fenêtre de 7 jours. **Environ 60 lignes.** |
| `featureService.js` | 1 498 | Nouvelle fonction de calcul hebdomadaire à côté de `calculateOvertimeForEmployeeDay`. **Environ 80 lignes.** |
| `hoursCalculator.js` | 3 335 | Brancher le calcul hebdo sur la sortie de paie, pas seulement sur l'alerte. **Le point délicat.** |
| `payrollService.js` | 2 422 | Lire les minutes hebdo au lieu des minutes jour. **Environ 40 lignes.** |
| `enjeuDecompte.test.js` | — | Les 12 cas déjà écrits deviennent les tests de non-régression. |

**Ce n'est pas un chantier de 3 000 lignes.** La primitive de fenêtre existe.
Ce qui manque tient en trois morceaux : les paliers légaux, le cumul annuel, et
le branchement de la sortie de paie.

### Ce qui coûte vraiment

Le risque n'est pas le volume, c'est **`hoursCalculator.js`** : 3 335 lignes,
déjà modifié pour les alertes hebdomadaires, avec une quinzaine de fichiers de
tests autour (`moteurSemaineBranchee`, `failleHebdoMorte`, `controleHebdoBouts`).
Le branchement paie doit passer par la **sortie déjà calculée** ligne 507, pas
par un second chemin de calcul — sinon deux vérités coexistent.

---

## 5. Recommandation

**Garder le jour pour payer, ajouter la semaine pour contrôler**, dans cet
ordre :

1. **D'abord** le contingent annuel et le plafond 60 h comme contrôles — c'est
   de la conformité, ça ne touche pas un centime de paie, et c'est le gain le
   plus solide ;
2. **Ensuite** les paliers 12 % / 35 % sur la semaine, en affichage seulement
   (comparaison payé / dû), sans changer le payé ;
3. **Enfin**, si le fondateur le décide, basculer le payé sur la semaine.

Les étapes 1 et 2 ne changent aucun bulletin. Elles rendent le défaut
**visible** avant qu'il ne devienne coûteux.
