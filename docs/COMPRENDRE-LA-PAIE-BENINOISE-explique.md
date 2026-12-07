# Comprendre la paie béninoise — de zéro, avec des exemples

*Document pédagogique. Chaque chiffre est calculé, pas recopié.
24 octobre 2026.*

---

## PARTIE 1 — Les sigles, un par un

**Tous les sigles de ce dossier, définis en une phrase, avec pourquoi ils
existent.**

### Les organismes

| Sigle | Nom complet | Ce que c'est, concrètement |
|---|---|---|
| **CNSS** | Caisse Nationale de Sécurité Sociale | **La caisse qui encaisse les cotisations sociales** et verse les pensions, les allocations familiales, les accidents du travail. C'est à elle que l'employeur déclare (plateforme **e-CNSS**) et paie. |
| **DGI** | Direction Générale des Impôts | **Le fisc.** C'est à elle que l'employeur déclare et paie l'**ITS** (plateforme **e-Services**). |
| **ANPS** | Agence Nationale de Protection Sociale | **L'organisme public qui déploie l'AMO.** On peut souscrire chez elle ou chez un assureur privé agréé. |
| **ORTB** | Office de Radiodiffusion et Télévision du Bénin | **Le diffuseur public.** Une redevance lui est versée, prélevée sur les salaires, deux mois par an. Oui : la télévision publique est financée en partie par la paie. |

### Les impôts et cotisations

| Sigle | Nom complet | Qui paie | Sur quoi |
|---|---|---|---|
| **ITS** | Impôt sur les Traitements et Salaires | **le salarié** (retenu sur son brut) | le revenu imposable, **par tranches** |
| **VPS** | Versement Patronal sur Salaires | **l'employeur** | le brut, **4 %** (2 % dans l'enseignement privé) |
| **AMO** | Assurance Maladie Obligatoire | **80 % employeur / 20 % salarié** | une **prime d'assurance**, pas un pourcentage du salaire |
| **Risques professionnels** | (pas d'acronyme) | **l'employeur** | le brut, **1 % à 4 %** selon l'activité |

### Les textes

| Sigle | Nom complet | À quoi ça sert ici |
|---|---|---|
| **CGI** | Code Général des Impôts | **La loi fiscale.** C'est lui qui fixe le barème de l'ITS (art. 122 à 125) et les arrondis (art. 514). |
| **Code de sécurité sociale** | — | **La loi sociale.** Elle fixe les branches et les taux de la CNSS. |
| **SYSCOHADA** | Système Comptable OHADA | **Le plan comptable** utilisé au Bénin. Ce n'est pas de la paie, c'est la comptabilité. |
| **OHADA** | Organisation pour l'Harmonisation en Afrique du Droit des Affaires | Le cadre juridique commun à 17 pays africains. |
| **RCCM** | Registre du Commerce et du Crédit Mobilier | **Le registre où l'entreprise déclare son activité** — c'est ce qui détermine son taux de risques. |
| **SMIG** | Salaire Minimum Interprofessionnel Garanti | Le salaire plancher légal. **52 000 F/mois** au Bénin. |

### Ceux de notre logiciel

| Terme | Ce que ça veut dire |
|---|---|
| **Brut** | Le salaire **avant** toute retenue, tel qu'il figure au contrat. |
| **Net à payer** | Ce que le salarié **reçoit sur son compte**. |
| **Assiette** | **La base sur laquelle on applique un taux.** « 4 % de quoi ? » → de l'assiette. C'est le mot le plus important de toute la paie. |
| **Tranche** | Une **portion** du revenu, à laquelle s'applique **un** taux. Le barème de l'ITS en a cinq. |
| **Taux marginal** | Le taux de **la dernière tranche atteinte**. Attention : ce n'est **pas** le taux appliqué à tout le salaire. |
| **Plafond** | Le montant **au-delà duquel** une cotisation **ne s'applique plus**. |
| **Exonéré** | **Dispensé** de l'impôt ou de la cotisation. |
| **Redevance** | Un montant **fixe**, pas un pourcentage (l'ORTB). |
| **Arrondi** | Une **règle légale** qui dit à quelle unité on arrondit, et **dans quel sens**. |
| **impot_a_verifier** | Notre drapeau : le calcul est **provisoire**, le bulletin ne peut pas être remis. |

---

## PARTIE 2 — Le chemin d'un salaire, en entier

**Un seul bulletin, tous les chiffres vérifiables.**

**Situation : BIYOKILA, brut 239 673,74 F, paie de mars.**
*(C'est un vrai bulletin d'EN-NOUS, celui de la recette.)*

### Étape 1 — Le brut

```
Salaire brut ................................ 239 673,74 F
```

C'est le point de départ. Tout le reste se calcule **à partir de là**, mais
**pas toujours sur le même montant** — c'est tout le sujet.

### Étape 2 — La CNSS salariale (3,6 %)

```
CNSS salarié = 239 673,74 × 3,6 % = 8 628,25 F
```

**Ce que c'est** : la part du salarié pour sa **retraite**.
**Qui la paie** : le salarié, mais **c'est l'employeur qui la verse** à la
CNSS. C'est ça, une **retenue à la source**.

> ⚠️ **La CNSS salariale réduit le NET. Elle ne réduit pas l'assiette de
> l'ITS** (position du fiscaliste, voir Partie 4).

### Étape 3 — Le VPS (4 %)

```
VPS = 239 673,74 × 4 % = 9 586,95 F
```

**Ce que c'est** : le **Versement Patronal sur Salaires**.
**Qui le paie** : **l'employeur**, en plus du brut.
**Pourquoi il est piégeux** : beaucoup de logiciels le déduisent du salarié.
**C'est une erreur** — il ne figure pas sur le bulletin du salarié.

### Étape 4 — L'ITS, par tranches ← **le cœur du sujet**

**On ne fait pas « brut × un taux ».** On découpe le revenu en tranches, et
chaque tranche a **son** taux.

**D'abord, l'arrondi de l'assiette** (CGI art. 514 §4) : on arrondit au
**millier inférieur**.

```
239 673,74  →  239 000
```

**Ensuite le barème** (CGI art. 125) :

| Tranche | Montant dans la tranche | Taux | Impôt |
|---|---|---|---|
| de 0 à 60 000 | 60 000 | **0 %** | 0 |
| de 60 000 à 150 000 | 90 000 | **10 %** | 9 000 |
| de 150 000 à 239 000 | 89 000 | **15 %** | 13 350 |
| **Total** | | | **22 350** |

**Puis l'arrondi de l'impôt** (CGI art. 514 §5) : à la **dizaine la plus
proche**. Ici, 22 350 est déjà un multiple de 10 → **22 350 F**.

> **Le point qu'on comprend mal :** BIYOKILA est dans la tranche à **15 %**,
> mais son ITS n'est **pas** 239 000 × 15 % = 35 850 F.
> Il est de **22 350 F**, soit **9,3 %** de son revenu.
> **Le taux marginal (15 %) n'est pas le taux effectif (9,3 %).**

### Étape 5 — L'ORTB (mars seulement)

```
ORTB mars = 1 000 F   (montant fixe, quel que soit le salaire)
```

**En juin** : **3 000 F**, mais **seulement si** le revenu imposable dépasse
**60 000 F**. En avril, mai, juillet… : **rien**.

**Exemple concret** : lula, 35 031,73 F de brut, mars → **1 000 F d'ORTB**
alors qu'elle **ne paie aucun ITS** (son revenu est sous 60 000 F). **On peut
devoir une redevance sans devoir d'impôt.**

### Étape 6 — Le net

```
  Brut .................................. 239 673,74
- CNSS salarié (3,6 %) ................... -8 628,25
- ITS ................................... -22 350,00
- ORTB ..................................  -1 000,00
─────────────────────────────────────────────────────
= NET À PAYER ........................... 207 695,49 F
```

**Le VPS n'apparaît pas ici. C'est volontaire : il n'est pas retenu sur le
salaire.** Il apparaît ci-dessous, du côté employeur.

**Et côté employeur :**

```
  Brut .................................. 239 673,74
+ CNSS patronale (15,4 %) ............... +36 909,76
+ VPS (4 %) ............................. +9 586,95
= COÛT TOTAL ............................ 286 170,45 F
```

**Ce salarié « coûte » 286 170 F et « rapporte » 207 695 F.**
**L'écart, 78 475 F, va à la CNSS, à l'ORTB et au fisc.**

### ⚠️ Trois erreurs que je viens de faire, et qui sont le sujet du document

**En rédigeant cette partie, j'ai écrit trois chiffres faux.** Je les laisse
visibles parce qu'ils illustrent exactement ce que ce document dénonce.

| Erreur | Ce que j'avais écrit | La vérité | Pourquoi c'est arrivé |
|---|---|---|---|
| **1** | Net = **198 108,54** | **207 695,49** | j'ai déduit le VPS du salarié — **c'est l'erreur type B, celle que je dénonce deux paragraphes plus haut** |
| **2** | lula net = **31 769,32** | **32 770,59** | 35 031,73 − 1 261,14 − 1 000,00 = 32 770,59 ; j'avais retiré 1 000 de trop |
| **3** | écart coût/net = **88 061** | **78 475** | conséquence directe de l'erreur 1 |

**Ce qui s'est passé :** j'ai écrit le paragraphe qui dit « le VPS est à la
charge de l'employeur, ne le déduisez pas », **puis j'ai construit le tableau
qui le déduit**. Le texte était juste, le calcul était faux.

**C'est la définition d'une paie dangereuse :** elle a l'air cohérente, elle
a des chiffres à deux décimales, et elle est fausse de 9 587 F.

**La leçon n'est pas « il faut faire attention ».** C'est que **le contrôle
doit être un calcul automatique, pas une relecture.** C'est précisément pour
ça que la recette d'EN-NOUS est refaite par un script indépendant du moteur —
et c'est comme ça que les trois erreurs ont été trouvées, en dix secondes.

### Le deuxième exemple, pour voir la marche

**lula, brut 35 031,73 F, mars :**

| | Montant |
|---|---|
| Brut | 35 031,73 |
| CNSS salarié (3,6 %) | −1 261,14 |
| **ITS** | **0** ← sous 60 000 F : rien |
| **ORTB** | **−1 000,00** ← mais la redevance est due |
| **Net** | **32 770,59** |

**Voilà pourquoi « pas d'impôt » ne veut pas dire « rien à retenir ».**

---

## PARTIE 3 — Les trous, expliqués simplement

**Un « trou », c'est un endroit où le logiciel doit produire un chiffre et où
personne ne sait lequel.**

Il y en a **trois sortes**. Les mélanger, c'est ce qui casse une paie.

### Type A — La règle existe, elle n'est pas encore dans le logiciel

**Exemple : l'AMO.**

La loi dit : **l'employeur paie au moins 80 % d'une prime d'assurance
maladie, le salarié le reste.** C'est écrit, c'est publié, **c'est
obligatoire depuis le 29 octobre 2025**. Et pourtant **ni nous, ni aucun des
quatre partenaires Odoo examinés, ne l'avons dans le logiciel.**

**Ça se ferme comment ?** On code la règle, on cite l'article, on écrit un
test. **Point.** C'est du travail, pas une décision.

### Type B — La valeur dépend de l'entreprise

**Exemple : le taux de risques professionnels.**

La CNSS couvre les **accidents du travail**. L'entreprise paie une cotisation
de **1 % à 4 %** — mais **le taux exact dépend de son activité**, et il est
**attaché à son numéro employeur CNSS**.

**Un bureau** : 1 %. **Une entreprise de BTP** : 4 %. Une société dont le
RCCM porte « **prestation de services** » : **4 %** (la CNSS l'a confirmé en
atelier).

**Ça se ferme comment ?** **Pas par un défaut.** Par un **champ obligatoire**
que l'entreprise remplit **avec la pièce** qui prouve son taux. Tant qu'elle
ne l'a pas rempli, **le logiciel dit « il manque ceci »** — il ne met pas
2,5 %.

**Pourquoi c'est important :**

| Taux appliqué | Sur 6 salariés à 300 000 F (masse 21 600 000 F/an) | Écart |
|---|---|---|
| **15,4 %** (sans risques — incomplet) | 3 326 400 F | — |
| **16,4 %** (+1 % risques, bureau) | 3 542 400 F | **+216 000 F** |
| **17,9 %** (+2,5 % — **ce chiffre n'existe nulle part**) | 3 866 400 F | **+540 000 F** |
| **19,4 %** (+4 % risques, BTP) | 4 190 400 F | **+864 000 F** |

> **540 000 F par an.** C'est le prix d'un chiffre inventé.

### Type C — La loi est muette, ou les sources se contredisent

**Exemple : l'assiette de l'ITS.**

**La question :** l'ITS se calcule sur le **brut**, ou sur le **brut moins la
CNSS salariale** ?

**Ce que disent les sources :**

| Source | Réponse | Cite-t-elle l'article ? |
|---|---|---|
| Le fiscaliste consulté | **brut** | oui (CGI 122-123) |
| AfricaPaieRH, Socium, PaieNova, WaSalaire | brut − CNSS | **non** |
| Popay, SimpliFi, PAIE-BENIN | brut − CNSS | **non** |
| **Notre code aujourd'hui** | **brut** | oui |

**Ce que ça change, mesuré sur un vrai bulletin :**

| | ITS sur brut | ITS sur brut − CNSS | Différence |
|---|---|---|---|
| brut 239 673,74 | **22 350** | **21 150** | **−1 200 F** |
| brut 300 000 | **33 500** | **31 410** | **−2 090 F** |

**Sur les 5 bulletins d'EN-NOUS : 84 410 F contre 79 410 F — 5 000 F d'écart.**

**Ça se ferme comment ?** **Pas en attendant que les sources s'accordent** —
elles ne le feront pas. Ça se ferme **par une décision écrite**, un seul
chemin de code, et **un commutateur** pour basculer en une valeur si un texte
opposable apparaît.

**Notre décision : le brut.** Pourquoi ? Parce que **la charge de la preuve
pèse sur celui qui déduit**. Le CGI dit « brut imposable ». Personne ne cite
l'article qui l'entamerait.

---

## PARTIE 4 — Pourquoi les sources ne peuvent pas « concorder »

**C'est la question de fond, et la réponse est inconfortable.**

**Il y a cinq façons de faire la paie béninoise en circulation :**

| | Tranches | 40 % | Base ITS | Risques |
|---|---|---|---|---|
| CGI / notre code | **5** | non | brut | 1-4 % |
| AfricaPaieRH | 5 | non | — | — |
| SimpliFi | **6** | **oui** | brut − CNSS | — |
| PAIE-BENIN | 6 | oui | — | — |
| Popay | 5 | — | brut − CNSS | — |

**On ne peut pas les faire concorder.** Elles sont **incompatibles** : l'une
ajoute une tranche à 40 % que l'autre n'a pas.

**Alors comment décider ?** **Par la source, pas par le vote.**

> **Une règle n'est adoptée que si elle cite : le texte, l'article, la date.**
> Une règle sans citation reste **« À CONFIRMER »** — et **ne produit pas de
> chiffre**.

**C'est ce qu'aucun des quatre partenaires examinés ne fait.** Ils produisent
un nombre, toujours. **Nous devons pouvoir répondre : « je ne sais pas, et
voici pourquoi ».**

---

## PARTIE 5 — L'AMO, le seul trou qui a une date

**Le 29 octobre 2026, dans 5 jours.**

### Ce que la loi impose

**Décret n° 2025-672 du 29 octobre 2025.**

| Obligation | Article |
|---|---|
| Couvrir **chaque salarié**, sans seuil d'effectif | art. 5 |
| L'employeur paie **au moins 80 %** de la prime | art. 10 |
| Le solde (**≤ 20 %**) est **retenu sur le salaire** | art. 10 |
| Transmettre les polices à la CNSS | art. 23 |
| **200 000 F par salarié non affilié** | art. 25 |

### Le calcul, concrètement

**Tarif de référence** : **16 000 F/an par adulte** (1 333 F/mois),
**9 000 F/an par enfant** de moins de 21 ans sans emploi, **4 enfants
maximum**.

**Exemple : 6 salariés, chacun avec conjoint + 2 enfants.**

```
Prime annuelle = 6 × (2 adultes × 16 000 + 2 enfants × 9 000)
               = 6 × (32 000 + 18 000)
               = 6 × 50 000 = 300 000 F/an
               = 25 000 F/mois
```

| | Par mois | Par an |
|---|---|---|
| **Part employeur (80 %)** | **20 000 F** | 240 000 F |
| **Part salarié (20 %)** | **5 000 F** | 60 000 F |
| → retenue par salarié | 833 F | 10 000 F |

### Ce que coûte de ne rien faire

```
6 salariés × 200 000 F = 1 200 000 F
```

**Cinq fois la part employeur annuelle.**

> **Et ce n'est pas « 1 200 000 F ou 240 000 F ».** L'amende **s'ajoute** :
> on paie l'amende **et** la prime. Ne rien faire coûte **1 440 000 F** la
> première année contre 240 000 F.

### La subtilité que presque personne ne relève

**La part du salarié (20 %) doit-elle être retirée de l'assiette de l'ITS ?**

- **Si oui** → il faut **aussi** retirer la CNSS salariale. Sinon on traite
  **deux cotisations salariales différemment** — c'est exactement le défaut
  relevé chez PaieNova, qui déduit la CNSS mais écrit noir sur blanc que son
  simulateur **ne déduit pas l'AMO**.
- **Si non** → une seule règle : **rien ne se déduit**. Cohérent.

**Notre position : non.** Une seule règle, appliquée sans exception.

---

## PARTIE 6 — Ce qu'on fait, et pourquoi dans cet ordre

| # | Quoi | Pourquoi maintenant |
|---|---|---|
| **1** | **L'AMO** | seule échéance datée : **5 jours** |
| **2** | **Le taux de risques en champ obligatoire** | 540 000 F/an si on devine |
| **3** | **Le commutateur de base ITS** | 5 000 F mesurés, 60 000 F/an |
| **4** | **Le registre des règles** | il enregistre des décisions **déjà prises** |

### La règle qui vaut pour les quatre

> **Aucune valeur par défaut silencieuse.**
> Une règle = **une valeur + une source + une date + un état**.
> **SOURCÉE** · **À CONFIRMER** · **DÉCIDÉE**.

**Ce que ça donne à l'écran, concrètement :**

- Un bulletin avec un taux de risques manquant → **ne peut pas être remis**,
  avec le message : *« le taux de risques professionnels n'est pas renseigné ;
  il figure sur votre notification d'affiliation CNSS »*.
- Un bulletin avec une base ITS non tranchée → **marqué PROVISOIRE**, comme
  aujourd'hui (`impot_a_verifier`).

**Ce n'est pas un aveu de faiblesse. C'est la seule chose qui protège d'un
redressement** — parce qu'un chiffre faux ne se défend pas, alors qu'un
chiffre absent se justifie.

---

## PARTIE 7 — Le vocabulaire à retenir en trois phrases

> **1.** Le **brut** est le point de départ ; **l'assiette** est ce sur quoi
> on applique le taux ; **ce ne sont pas toujours le même montant**, et c'est
> là que se cachent toutes les erreurs.
>
> **2.** L'**ITS est progressif par tranches** : un salarié à 239 000 F est
> dans la tranche à 15 % mais paie **9,3 %** de son revenu, pas 15 %.
>
> **3.** Une paie n'est pas fausse parce qu'elle plante — **elle est fausse
> parce qu'elle produit un chiffre plausible avec une règle inventée.**

---

*Fin du document.*
