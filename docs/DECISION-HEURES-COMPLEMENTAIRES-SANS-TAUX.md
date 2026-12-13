# Ma meilleure décision, et elle n'est pas celle que j'avais proposée

**Sur les heures complémentaires sans taux — 24 octobre 2026**
*Réponse à : « on ne peut pas importer un chiffre français, tu suggères quoi ? »*

---

## 1. Tu as raison, et ma position d'avant était incomplète

Refuser d'importer, oui. Mais j'ai relu le code avant de répondre, et **refuser ne
suffit pas** : aujourd'hui, quand il n'y a pas de taux, le produit ne se contente pas
de ne rien inventer — **il ne dit rien du tout au salarié.**

### Ce que j'ai trouvé en lisant, pas en supposant

| Question | Ce que le code fait réellement |
| --- | --- |
| Une ligne d'heures complémentaires sur le bulletin ? | **Non.** `ligneBulletinHeuresComplementaires` renvoie `null` sans taux. |
| Le bulletin peut-il être déclaré définitif ? | **Oui.** `etatDeCloture` ne regarde que les semaines à cheval. Le taux n'entre **jamais** dans la clôture. |

Autrement dit : **un bulletin peut afficher « Aucune semaine ne déborde du mois : ce
bulletin est définitif » alors que des heures complémentaires ont été travaillées,
qu'elles sont dues, et qu'elles ne sont pas payées.**

> **Le problème n'est donc pas « quel chiffre mettre ».**
> Le problème est : **on peut clore une paie en laissant une dette muette.**

Et c'est plus grave que d'inventer un taux. Un taux inventé se repère — il est écrit
quelque part, on peut le contester la source à la main. Une dette muette ne se repère
pas : elle ne laisse aucune trace sur le document que le salarié reçoit, ni sur celui
que l'inspection consultera.

---

## 2. Ce que la loi béninoise dit vraiment de cette dette

Ce n'est pas un vide : **les heures sont dues, seul le montant est indéterminé.**

- **Arrêté n° 469/2004, art. 5** — les heures complémentaires sont **prévues** dans la
  limite du dixième. Le texte les organise : elles existent, elles sont dues.
- **Loi 98-004, art. 147** — fixe le taux des heures **supplémentaires**. Il ne dit rien
  des complémentaires : ce n'est pas le même objet, et c'est l'erreur qu'on a failli
  commettre en proposant 12 %/35 %.
- **Loi 98-004, art. 222** — le salaire du mois est payé **dans les huit jours**. Une
  dette non payée n'est pas éteinte : elle est en retard.

**Donc : l'obligation de payer naît du travail accompli, pas du taux.** Le taux ne
calcule que le montant. Sans taux, il manque un quantum, pas un droit.

Et ce quantum n'est pas perdu : il se lit dans **la convention de branche**, ou à défaut
dans **la décision de l'employeur** — les deux voies que le produit sait déjà enregistrer.

---

## 3. Ma décision : trois actes, et aucun des trois n'invente un chiffre

### ① La dette devient visible sur le bulletin du salarié

Aujourd'hui, elle ne l'est pas. Demain, le bulletin portera une ligne :

> **Heures complémentaires en attente de taux — 7 h — montant à déterminer**
> *Ces heures sont dues. Leur majoration n'est fixée ni par un texte lu, ni par une
> convention enregistrée. Elles seront payées dès que le taux sera établi.*

**Montant zéro, libellé qui dit pourquoi.** Ce n'est pas une ligne à 0 F (qu'on lirait
« on a regardé et conclu zéro ») : c'est une **ligne en attente**, avec ses heures.

### ② Un bulletin qui porte une dette non quantifiée ne peut pas être « définitif »

C'est la correction la plus importante, et la moins visible. `etatDeCloture` doit
connaître les heures complémentaires non valorisées :

- aujourd'hui → `complet` (« ce bulletin est définitif ») ;
- demain → `provisoire`, avec le motif **« N heures complémentaires restent à
  valoriser : ce bulletin n'est pas un solde »**.

**Un bulletin ne doit jamais se déclarer définitif en laissant derrière lui une dette
qu'il ne compte pas.**

### ③ Le produit nomme la source qu'il lui manque — et à qui la demander

L'écran ne se contente plus de « aucun taux fixé ». Il dit :

- ce que la loi fixe (le dixième, le mur des 40 h, le droit de refus) ;
- ce qu'elle **renvoie** (un arrêté : Bénin, Côte d'Ivoire et Togo partagent cette
  structure de renvoi) ;
- ce qu'il faut obtenir **et où** : la convention de branche de l'entreprise, ou à
  défaut sa décision motivée.

---

## 4. Et le taux, alors ? Voici ma position, nette

**Ma meilleure décision sur le taux lui-même : ne pas en fixer un — et rendre le vide
bruyant au lieu de le rendre silencieux.**

Le principe de construction, appliqué sans tricher :

| Marche | Résultat pour les heures complémentaires |
| --- | --- |
| **1. Loi du pays** | Elle **renvoie à un arrêté**. Nous n'avons pas lu d'arrêté qui fixe le taux. Ce n'est pas « rien » : c'est un étage délégué. |
| **2. Conventions** | C'est **la vraie source**. Le produit la saisit déjà, avec l'article et la date de lecture. |
| **3. Concurrents** | **Aucun des quatre voisins** n'a de taux national lisible. Le seul barème complet est français — et il est **indissociable d'un plafond au tiers que le Bénin n'a pas**. |
| **4. S'en inspirer** | **Rien à importer.** Importer les 25 % importerait une tranche qui n'existe pas ici. |
| **5. Flexibilité** | L'entreprise fixe sa règle : c'est la seule voie qui reste, et elle s'étiquette `entreprise`, avec motif et date. |

> **Ce n'est pas un abandon de la marche 5, c'est son application stricte.**
> La flexibilité dit : « l'entreprise peut créer sa règle ». Elle ne dit pas : « le
> produit peut créer la règle à sa place ». La différence est le nom sur la décision —
> et c'est précisément ce qu'un contrôle regarde.

⚠️ **Et un point que je refuse de laisser flou :** si un jour nous importons quelque
chose, ce ne sera **jamais** un taux nu. Ce serait un **couple** — le taux **et** son
plafond — et il s'étiquetterait `origine : France, C. trav. L3123-20 et L3123-29`,
**décision d'entreprise, non opposable**. Le 25 % français n'existe que par sa tranche
du dixième au tiers. Prendre l'un sans l'autre, c'est fabriquer un droit qui n'existe
nulle part.

---

## 5. Ce que ça change, en une phrase

**Avant :** sans taux, on comptait et on ne payait pas — mais on ne le disait au salarié
nulle part, et la paie se clôturait « définitive ».

**Après :** sans taux, les heures apparaissent sur le bulletin, la paie ne se dit plus
définitive, et l'employeur sait quel texte aller chercher et à qui le demander.

**Aucun chiffre n'a été inventé. Une dette a cessé d'être invisible.**

---

## 6. Ce que je ne fais pas, et pourquoi

| Tentation | Pourquoi je la refuse |
| --- | --- |
| Mettre 10 % par défaut | Règle fictive avec un air de source. Dans deux ans, personne ne saura d'où elle vient. |
| Importer 10 % puis 25 % | Le 25 % n'existe que par la tranche du dixième au tiers, absente du droit béninois. |
| Écrire « la loi ne dit rien » | Faux : elle dit le plafond, le mur et le droit de refus. Et elle renvoie. |
| Payer au taux horaire nu | « 0 % de majoration » et « aucune décision prise » ne veulent pas dire la même chose — le premier est une règle, le second un vide. Les confondre, c'est trancher à la place de l'employeur. |
| Attendre un arrêté | Il n'y a aucune raison de laisser une dette invisible en attendant un texte qui n'a peut-être jamais été pris pour ce point. |

---

## 7. La prochaine étape, si tu valides

Le ① et le ② se font ensemble : ce sont eux qui empêchent la dette muette. Le ③ est un
texte d'écran.

**Après ça**, la recherche des voisins devient utile au lieu d'être décorative : si un
arrêté béninois ou un décret ivoirien de 2026 fixe le taux, il se saisit en un clic — la
voie `convention` existe déjà, et l'étiquette `entreprise` dit exactement ce qu'elle vaut.
