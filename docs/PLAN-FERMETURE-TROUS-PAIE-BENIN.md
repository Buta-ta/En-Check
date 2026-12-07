# Fermer les trous de la paie béninoise — ce qu'on fait, dans quel ordre

*24 octobre 2026. Réponse à : « on ne peut pas laisser des trous vides comme
ça, on doit trouver une solution ou des solutions qui concordent. »*

---

## 1. Le diagnostic : il y a trois sortes de trous, pas une

C'est là que tout se joue. **Les combler de la même façon est précisément
l'erreur qui casse une paie.**

| # | Nature du trou | Exemple | Se ferme… |
|---|---|---|---|
| **A** | **Une règle existe, elle est publiée, personne ne l'a codée** | AMO, arrondis CGI 514, ORTB, taux de risques 1-4 % | **par nous**, avec la source |
| **B** | **La valeur dépend de l'entreprise, pas de la loi** | le taux de risques d'EN-NOUS, la prime réelle du contrat AMO | **par une saisie obligatoire** — jamais un défaut |
| **C** | **La loi est muette ou se contredit** | base ITS : brut, ou brut − CNSS ? | **par une décision écrite**, un seul chemin de code |

**Un trou de type A non codé** est une dette : on sait quoi faire, on ne l'a
pas fait.

**Un trou de type B rempli par défaut** est un **faux chiffre**. C'est ce que
fait le consultant qui publie **17,9 %** = 15,4 % + **2,5 % de risques
professionnels choisis à la place du client**.

**Un trou de type C rempli deux fois** est un système qui se contredit :
deux implémentations, deux résultats, aucune autorité.

---

## 2. La règle qui fait concorder : qualifier, pas moyenner

Aujourd'hui, cinq sources publient des règles différentes pour la même paie.
**Elles ne concorderont jamais** — et ce n'est pas grave : trois d'entre elles
se trompent, une se contredit, et aucune n'a autorité.

**La concordance ne vient pas du contenu. Elle vient du statut.**

> **Une règle = une valeur + une source + une date + un état.**
> Trois états, pas un de plus :
> **SOURCÉE** (texte cité, article, date) · **À CONFIRMER** (usage constaté,
> pas de texte) · **DÉCIDÉE** (choix assumé, écrit, réversible).

**Et la règle qui en découle, non négociable :**

> **Aucune valeur par défaut silencieuse.**
> Une règle non sourcée ne produit jamais un chiffre : elle produit
> **un blocage ou un drapeau visible**.

**Ce mécanisme existe déjà chez nous.** `impot_a_verifier` bloque la remise
d'un bulletin (`payrollDelivery.js`). `A_CONFIRMER` existe sur BEN/CIV depuis
le round 97. **Il ne reste qu'à le généraliser** — ce n'est pas un chantier,
c'est une extension.

**C'est aussi ce qui nous distingue de tous les concurrents examinés.** Eux
produisent un nombre, toujours, quelles que soient les données. Nous, nous
pouvons produire **« je ne sais pas, et voici pourquoi »**. Ce n'est pas une
faiblesse : c'est le seul comportement qui protège d'un redressement.

---

## 3. Le plan : quatre étapes, ordonnées, avec leur coût

### Étape 1 — L'AMO. **Cinq jours. C'est la seule qui a une date.**

**L'échéance est le 29 octobre 2026** — vérifiée : décret 2025-672 du
29 octobre 2025, article 23, **douze mois à compter de la publication au
Journal officiel**. Nous sommes le 24 octobre. **Il reste 5 jours.**

**Ce que le texte impose, et que nous n'avons pas :**

| Obligation | Référence |
|---|---|
| Le salarié est couvert, **sans seuil d'effectif** | art. 5 |
| L'employeur paie **au moins 80 %** de la prime | art. 10 |
| Le solde (**≤ 20 %**) est **retenu à la source** par l'employeur | art. 10 |
| Polices transmises à la CNSS, paiement engagé | art. 23 |
| **200 000 F par salarié non affilié** | art. 25 |

**Prime de référence** : 16 000 F/an par adulte (1 333 F/mois), 9 000 F/an
par enfant de moins de 21 ans sans emploi, **4 enfants maximum**.
→ part employeur **1 067 F/mois**, part salarié **267 F/mois**.

**Sur 6 salariés** : 76 800 F/an employeur + 19 200 F/an salarié.
**L'amende** : 1 200 000 F. **Seize fois le coût de la conformité.**

**Ce qu'il faut construire — cinq données, dont aucune n'existe aujourd'hui :**

1. l'organisme (ANPS ou assureur agréé) ;
2. **la prime réelle du contrat** — pas le tarif de référence ;
3. le nombre d'ayants droit (conjoint + enfants < 21 ans, max 4) ;
4. la part employeur (≥ 80 %) ;
5. la part salariée retenue à la source (≤ 20 %).

**Et une décision à prendre avant d'écrire la première ligne — voir §4.**

> ⚠️ Le décret est **en vigueur depuis le 29 octobre 2025** (art. 28).
> C'est le **délai de transmission des polices** qui court jusqu'au
> 29 octobre 2026, pas l'obligation. Le 30 octobre 2026, il n'y a plus de
> tolérance administrative.

### Étape 2 — Le taux de risques : un **champ obligatoire**, pas un défaut

**Trouvé aujourd'hui, et c'est important : le taux n'est pas une fourchette
qu'on choisit.** La CNSS l'a dit en atelier (Eurocham, 1ᵉʳ avril 2025) :

> « Le taux du risque professionnel est **calculé de façon automatique en
> fonction de l'activité professionnelle**. Si le registre de commerce fait cas
> de plusieurs activités, le taux applicable est celle de l'activité dont le
> taux est le plus élevé. […] le taux de risque professionnel est fixé à
> **4 %** » pour la « prestation de services ».

**Donc :**

- **ce n'est pas à nous de choisir** — c'est attaché au **numéro employeur
  CNSS** ;
- **le taux se lit sur un document**, il ne s'estime pas ;
- **« prestation de services » au registre de commerce → 4 %** par défaut,
  et c'est la CNSS qui le dit.

**Conséquence pour le logiciel** : ce n'est pas un trou de type C à trancher,
c'est un trou de type B — **une saisie obligatoire, avec pièce justificative**.
Tant qu'elle manque, la part patronale reste **incomplète et signalée**, elle
ne vaut pas 15,4 % par défaut.

**Enjeu mesuré** : de 1 % à 4 %, c'est **jusqu'à 504 000 F/an** sur la masse
brute d'EN-NOUS. Ce n'est pas un arrondi.

### Étape 3 — La base de l'ITS : trancher **une fois**, par écrit

**C'est le seul trou de type C, et le plus coûteux.**

**Ce que j'ai mesuré aujourd'hui, avec les deux arrondis du CGI 514 :**

| Période | Brut | ITS sur brut | ITS sur brut − CNSS | Écart |
|---|---|---|---|---|
| BIYOKILA 03 | 239 674 | 22 350 | 21 150 | −1 200 |
| lula 03 | 35 032 | 0 | 0 | 0 |
| BIYOKILA 04 | 264 791 | 26 660 | 24 950 | −1 710 |
| BAYLE 04 | 53 533 | 0 | 0 | 0 |
| BIYOKILA 10 | 310 433 | 35 400 | 33 310 | −2 090 |
| **Total** | | **84 410** | **79 410** | **−5 000** |

**Soit 5 000 F sur cinq bulletins, ≈ 60 000 F par an.**

**Le fait décisif : quelle est la source de la déduction ?** Cinquante
bulletins publiés la déduisent. **Aucun ne cite l'article.** PaieNova, qui
déduit la CNSS, écrit que son simulateur applique « code de sécurité sociale,
art. 22 » — **et l'article 22 parle de la cotisation CNSS, pas de l'assiette
de l'ITS**. C'est un renvoi qui ne prouve rien.

**Et l'un d'eux le reconnaît à demi-mot** : sur l'AMO, PaieNova écrit
« **le simulateur ne la compte pas** » dans l'assiette. C'est-à-dire qu'il
déduit la CNSS mais pas l'AMO — **deux cotisations salariales, deux
traitements, aucune justification.**

> **Donc : la charge de la preuve pèse sur la déduction, pas sur le brut.**
> Le CGI art. 122 pose le brut imposable. Rien de publié ne l'entame.

**Décision proposée, et je l'assume** : on garde **le brut**, position du
fiscaliste, **et on l'écrit comme un commutateur unique**
(`its_base_deduit_cnss`, défaut `false`) — pour que le jour où un texte
opposable apparaît, on bascule **une valeur**, pas un moteur.
**Ce que ça coûte de se tromper** : 60 000 F/an. **Ce que ça coûte de ne pas
trancher** : deux moteurs qui divergent, et plus personne pour dire lequel a
raison.

### Étape 4 — Le registre des règles

**Un seul fichier, une ligne par règle** : valeur, source (texte + article),
date du texte, état, qui a décidé, quand.

**Pourquoi c'est la pièce maîtresse** : aujourd'hui, le savoir est éparpillé
dans douze documents et cinq sites web. **Un registre ne rend pas les règles
vraies — il rend la contradiction visible.** Et il rend la contre-épreuve
possible : chaque règle du code doit avoir sa ligne, chaque ligne doit avoir
son test.

**C'est aussi l'argument commercial** : les quatre partenaires béninois
examinés ne publient **aucun** de ces éléments. Un registre daté et sourcé
est ce qu'aucun d'eux ne peut opposer.

---

## 4. La décision qui bloque l'étape 1 (et qu'il faut prendre maintenant)

**La part salariale AMO entre-t-elle dans l'assiette de l'ITS ?**

- **Non** → cohérent avec la position du fiscaliste (pas de déduction
  salariale). C'est **tenable et simple**.
- **Oui** → il faut alors **aussi** déduire la CNSS, sinon on traite deux
  cotisations salariales différemment — exactement le défaut relevé chez
  PaieNova.

**Ma recommandation : non.** Une seule règle, celle du fiscaliste, appliquée
sans exception. **Et on l'écrit**, pour ne pas la redécouvrir dans six mois.

---

## 5. Ce qu'on ne fermera pas nous-mêmes — et c'est normal

| Ce qui manque | Pourquoi ce n'est pas à nous |
|---|---|
| Le taux de risques d'EN-NOUS | il est **sur le numéro employeur CNSS** |
| La prime réelle du contrat AMO | elle est **dans le contrat signé** |
| Le VPS est-il exonéré ? | ça dépend de **la situation de l'entreprise** |
| L'affiliation CNSS effective | elle est **dans le dossier CNSS** |

**Ces quatre-là ne sont pas des trous du logiciel. Ce sont des données du
client.** Le logiciel ne doit pas les inventer : **il doit refuser de
calculer sans elles, et dire laquelle manque.**

**La différence entre nous et un tableur** : un tableur met 0 et continue.
**Nous devons dire « il manque le taux de risques, allez le chercher, voici
où ».**

---

## 6. La contre-épreuve : que ferait quelqu'un d'autre ?

**Il remplirait les trous.**

- le taux de risques → **2,5 %**, « c'est la moyenne » → **17,9 %** ;
- la base ITS → **brut − CNSS**, « tout le monde le fait » → 79 410 F ;
- l'AMO → **ignorée**, « on verra » → **1 200 000 F d'amende** ;
- les arrondis → **aucun** → 80 à 150 F par bulletin.

**Chacun de ces choix est raisonnable, isolément.** Ensemble, ils produisent
une paie qui **a l'air juste** : elle sort un bulletin, avec des chiffres, à
temps. **C'est précisément ce qui la rend dangereuse.**

**Notre position est inconfortable et c'est la bonne** : nous préférons un
écran qui dit **« je ne peux pas calculer cette ligne »** à un bulletin qui
ment proprement.

---

## 7. Ce que je propose de faire, ce soir

| # | Action | Livrable | Bloque quoi |
|---|---|---|---|
| **1** | **L'AMO** : le modèle de données, le calcul, le drapeau, les tests | migration + service + écran | rien — **échéance 29/10** |
| **2** | Le taux de risques : **champ obligatoire**, plus de défaut | écran + test | les bulletins sans taux |
| **3** | Le registre des règles, première version : **les règles béninoises** | 1 fichier, 1 ligne par règle | les 4 étapes suivantes |
| **4** | Les 60 000 F de la base ITS : documenter le commutateur | test + doc | — |

**Ordre : 1, puis 2, puis 4, puis 3.** Le registre en dernier, parce qu'il
doit enregistrer des décisions **déjà prises**, pas des intentions.

**Je commence par l'AMO.** C'est la seule qui a une date, et c'est la seule
dont l'absence coûte 200 000 F par salarié.

---

*Fin du document.*
