# Décision : qui choisit les règles, et comment

*24 octobre 2026. Réponse à : « je te laisse choisir la meilleure décision et
me dire pourquoi » + « si une règle a plusieurs mesures, on informe
l'utilisateur, à lui de choisir — d'où un simulateur de paie ».*

---

## 1. Ce que je décide — quatre décisions, une ligne chacune

| # | Décision | Pourquoi |
|---|---|---|
| **D1** | **La base de l'ITS se calcule sur le brut.** Mais elle devient un **choix visible** dans le simulateur, avec l'écart affiché. | L'utilisateur signe sa déclaration, pas moi. Il doit pouvoir trancher — **informé**. |
| **D2** | **Le simulateur est le bon endroit pour trancher**, pas l'écran de paie. | On y essaie une règle **sans la payer**. Aucun bulletin ne bouge tant qu'on n'a pas validé. |
| **D3** | **Le taux de risques n'est pas un choix.** | Il est **attribué** par la CNSS selon l'activité, attaché au numéro employeur. Ce n'est pas une opinion, c'est une donnée. |
| **D4** | **L'AMO ne se simule pas : elle est due.** | Échéance au 29/10/2026. Une obligation légale n'est pas un réglage. |

**D3 et D4 sont les deux limites que je pose.** Le reste — votre principe —
je l'adopte et je le trouve meilleur que mon plan de départ.

---

## 2. Pourquoi votre idée est meilleure que la mienne

**Mon plan disait : « nous décidons, et nous écrivons la décision. »**
C'était juste sur le fond et **faux sur le pouvoir**.

**Trois raisons concrètes :**

**① C'est l'entreprise qui signe.** Elle dépose la déclaration à la DGI, elle
répond au contrôle de la CNSS, elle paie l'amende. **Un logiciel ne peut pas
lui dire « taisez-vous, nous avons décidé »** sur une question où la loi est
muette. Elle doit pouvoir dire *« j'ai appliqué telle lecture, voici pourquoi,
et voici l'écart. »* **C'est une défense ; notre choix ne l'est pas.**

**② Les sources ne concorderont jamais — donc il faudra bien que quelqu'un
tranche.** Ce quelqu'un, c'est le responsable de la paie, pas l'éditeur.

**③ Le simulateur est le seul endroit où l'erreur est gratuite.**
Une règle testée dans un simulateur ne coûte rien. La même règle appliquée à
un bulletin remis coûte un rectificatif.

**Ce que je garde de mon plan :** la règle **« aucune valeur par défaut
silencieuse »**. Elle devient **« aucune valeur choisie en silence »**. La
différence est importante : on n'interdit plus de choisir, **on interdit de
choisir sans le voir.**

---

## 3. Le piège de votre idée — et comment le fermer

**Un simulateur qui affiche un total ne suffit pas.** Voici pourquoi, mesuré.

### Le cas 1 : le choix qui ne change rien

**« 5 tranches (CGI) ou 6 tranches (avec 40 %) ? »**

| Brut | ITS 5 tranches | ITS 6 tranches | Écart |
|---|---|---|---|
| 150 000 | 9 000 | 9 000 | **0** |
| 250 000 | 24 000 | 24 000 | **0** |
| 310 433 | 35 400 | 35 400 | **0** |
| 500 000 | 71 500 | 71 500 | **0** |
| **1 000 000** | **221 500** | **221 500** | **0** |
| 1 500 000 | 371 500 | 421 500 | **+50 000** |
| 2 500 000 | 671 500 | 821 500 | **+150 000** |

**Le plus gros salaire d'EN-NOUS est 310 433 F.** L'utilisateur coche « 6
tranches », **le total ne bouge pas d'un franc**, et il en conclut : *« ça ne
change rien, je prends celui que je veux. »*

**Il a tort — mais le simulateur lui a donné raison.** Il a choisi à
l'aveugle, et il croira avoir choisi.

### Le cas 2 : le choix qui change 40 F

**« La part salariale AMO entre-t-elle dans la base de l'ITS ? »**
Sur le bulletin de BIYOKILA (239 673,74 F) :

| Base | ITS |
|---|---|
| brut | 22 350 |
| brut − CNSS | 21 150 |
| brut − CNSS − AMO | **21 000** |

**L'écart AMO est de 40 F.** L'utilisateur hésite entre deux options, voit
40 F, et prend la première venue. **Sauf que ces 40 F viennent du seul fait
que la base retombe sur un multiple de 1 000** : à 20 F près, le même
salarié aurait donné un écart de **1 500 F**.

**C'est le pire cas : une règle qui a l'air sans effet et qui produit une
erreur par intermittence.** Invisible onze mois sur douze, puis brutale.

### La règle qui ferme le piège

> **Le simulateur doit afficher l'ÉCART, pas seulement le total.**
> Et quand l'écart est nul, il doit dire **pourquoi** : *« aucune différence
> en dessous de 1 000 000 F de revenu imposable. »*

**Sans cette phrase, le simulateur transforme un choix en tirage au sort.**

---

## 4. Ce que devient une règle : quatre états, pas trois

| État | Qui a décidé | Ce que le bulletin affiche |
|---|---|---|
| **SOURCÉE** | le texte (article + date) | rien — c'est la loi |
| **RECOMMANDÉE** | nous, avec la raison | rien, sauf si l'utilisateur s'en écarte |
| **CHOISIE** | **l'utilisateur**, dans le simulateur | **« écart avec notre recommandation : X F »** |
| **NON RENSEIGNÉE** | personne | **blocage** — le bulletin ne part pas |

**Les deux dernières lignes sont celles qui protègent :** une règle choisie
laisse une trace chiffrée ; une règle absente bloque.

**Et la mention « écart avec notre recommandation » est ce qui se présente à
un contrôle.** Elle dit : *« nous avons vu l'ambiguïté, voici ce que nous
avons retenu, voici ce que ça change. »* **C'est infiniment plus solide
qu'une paie qui prétend ne pas avoir d'ambiguïté.**

---

## 5. La séparation qui protège la paie réelle

**Le simulateur ne touche jamais la paie réelle, sauf sur un acte explicite.**

```
  SIMULATEUR                        PAIE RÉELLE
  ──────────                        ───────────
  j'essaie une règle          →     rien ne bouge
  je vois l'écart                   rien ne bouge
  je choisis                  →     rien ne bouge
  « APPLIQUER CES RÈGLES      →     les bulletins suivants changent
    À MA PAIE »                     (jamais les bulletins passés)
```

**Trois verrous, dans cet ordre :**

1. **Le simulateur écrit dans un brouillon**, pas dans la configuration.
2. **Appliquer est un geste distinct**, avec la liste des changements
   chiffrés — comme la couture du modèle pays qui dit déjà *« N cotisations,
   M barèmes, K personnalisations conservées »*.
3. **Aucun bulletin déjà remis n'est recalculé.** L'application vaut pour la
   paie **suivante**, jamais pour le passé.

**C'est la même logique que vos règles existantes** : ne jamais écraser un
bulletin remis, correction par rectificatif lié, jamais de report
automatique. **Le simulateur s'y plie, il n'y échappe pas.**

---

## 6. Ce que le simulateur doit afficher — la maquette, en clair

**Écran : « Simuler ma paie »**

```
  Brut mensuel ......................... [ 240 000 ] F

  ── RÈGLES APPLIQUÉES À CETTE SIMULATION ─────────────────────────
  ① Barème de l'ITS            ● 5 tranches (CGI 125)      ○ 6 tranches
                                ⓘ identique jusqu'à 1 000 000 F
  ② Base de l'ITS              ● Brut            ○ Brut − CNSS   ○ Brut − CNSS − AMO
                                ⓘ écart sur ce salaire : −1 200 F
  ③ VPS                        ● 4 %             ○ 2 % (enseignement privé)
                                ⓘ écart : −4 793 F
  ④ Taux de risques             [ 1 à 4 % ] -- obligatoire, non modélisable
                                ⛔ non renseigné — vient de votre numéro CNSS
  ⑤ AMO                        ● 80 / 20         (non désactivable)
                                ⓘ 1 067 F employeur · 267 F salarié

  ── RÉSULTAT ─────────────────────────────────────────────────────
     Net à payer ....................... 207 695 F
     Coût employeur .................... 286 170 F
     Dont retenues ..................... 78 475 F
```

**Ce que l'écran fait, et qu'aucun tableur ne fait :**

- **il refuse de calculer** tant que ④ n'est pas saisi — au lieu de mettre 0 ;
- **il annonce l'écart** de chaque choix, pas seulement le résultat ;
- **il dit quand un choix ne change rien**, et à partir de quel montant il en
  changera ;
- **il garde la trace** de ce qui a été choisi, quand, et par qui.

---

## 7. Ce que je change dans mon plan

| Avant | Après |
|---|---|
| Nous décidons la base ITS | **Nous recommandons ; l'utilisateur choisit dans le simulateur** |
| Le registre des règles en dernier | **Le registre devient la sortie du simulateur** : il enregistre les choix faits |
| « aucune valeur par défaut silencieuse » | **« aucune valeur choisie en silence »** + l'écart affiché |
| Le simulateur n'était pas au programme | **il devient la pièce n°2**, juste après l'AMO |

**Ordre révisé :**

1. **AMO** — obligation datée, 5 jours, non négociable.
2. **Simulateur avec règles alternatives** — c'est là que l'utilisateur
   tranche, et c'est là que naît la trace.
3. **Taux de risques obligatoire** — il bloque le calcul, il ne se choisit pas.
4. **Registre des règles** — sortie du simulateur, pas un document à part.

---

## 8. Ce que je ne concède pas

**Deux choses restent hors du choix de l'utilisateur.** Je les nomme, parce
que votre principe, poussé à bout, deviendrait un danger.

**① Le taux de risques n'est pas négociable.** Si on le laisse libre, chaque
entreprise mettra 1 % pour réduire son coût. **Ce n'est pas une opinion, c'est
une fraude** : le taux est attribué, et le contrôle de la CNSS le vérifie.
Le logiciel doit **demander la pièce**, pas proposer un menu.

**② L'AMO ne se désactive pas.** Elle coûte 240 000 F/an à l'entreprise, et
l'amende 1 200 000 F. **Un bouton « activer l'AMO » serait un bouton
« prendre le risque de l'amende »**, et l'entreprise le pousserait. Ce n'est
pas de la liberté, c'est un piège qu'on lui tend.

**Le critère de partage, en une phrase :**

> **Ce que la loi laisse ouvert, l'utilisateur choisit.
> Ce que la loi attribue, le logiciel exige.**

**Et quand on ne sait pas dans quelle catégorie tombe une règle**, elle va du
côté du choix **avec un avertissement** — jamais du côté de l'exigence
silencieuse.

---

## 9. En trois phrases

> **1.** Vous avez raison : c'est l'entreprise qui signe, donc c'est elle qui
> doit trancher les ambiguïtés — **dans un simulateur où l'erreur ne coûte
> rien**.
>
> **2.** Mais un simulateur qui n'affiche que le total laisse choisir à
> l'aveugle : sur vos salaires, **l'option des 6 tranches ne change rien**, et
> l'option AMO change **40 F**. Il doit donc afficher **l'écart**, et dire
> quand il est nul et pourquoi.
>
> **3.** Deux choses échappent au choix, et il faut le dire haut et fort :
> **le taux de risques** (attribué par la CNSS) et **l'AMO** (due). Les
> rendre optionnels ne serait pas de la liberté — **ce serait un bouton pour
> se mettre en infraction.**

---

*Fin du document.*
