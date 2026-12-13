# Méthodologie — construire les bases juridiques d'un pays

**Objet :** comment on établit les règles de droit du travail d'un pays dans En-Check,
et **pourquoi ce qui est construit pour le Bénin ne sera pas à refaire pour le Congo**.

**Décision fondatrice (round 152) :**
> « Le but n'est pas de recommencer ses bases quand on passe au cas de la République
> du Congo. Il faut qu'on soit clair sur la méthodologie du travail. »

**Statut :** opposable. Ce document décrit ce qui est **mesuré dans le code**
au 24/10/2026, pas une intention.

---

## 1. La réponse courte

| Couche | Réutilisable pour le Congo ? |
| --- | --- |
| Le **format** d'une règle (pays, dates, montant, citations, état) | ✅ Oui, tel quel |
| Le **vocabulaire** (les 5 états, les 4 niveaux de preuve) | ✅ Oui, tel quel |
| Les **moteurs** (vérifier un plancher, juger un écart) | ✅ Oui, si purs |
| La **doctrine** (loi > convention > entreprise ; rien sans texte) | ✅ Oui, tel quel |
| Les **textes béninois** (art. 147, arrêté 470, 48 h, 3,6 %) | ❌ Non — non transposables |
| Le **registre des sources** (`SOURCES_BJ`) | ⚠️ Le format oui, le contenu non |
| Les **3 modules du round 152** | ❌ Non — pays-specific écrits en dur |

**Ce qui coûte cher, c'est la couche 5.** Et elle coûte cher **une fois par pays**, quoi
qu'on fasse. La méthodologie ne supprime pas ce coût : elle garantit qu'il ne sera pas
payé deux fois *pour le même pays*, et qu'il ne contaminera pas les autres.

---

## 2. La méthode, en six temps

### Temps 1 — Le pays est la racine

`enterprises.country_code` est **NOT NULL**, sans valeur par défaut (migration
`20261212090000`). Aucune règle ne s'applique sans pays. Un pays par défaut n'est pas
une règle : c'est un pari — et l'ancien défaut `'CMR'` désignait même un pays absent du
référentiel (`CM` existe, `CMR` non).

### Temps 2 — Chercher le texte PRIMAIRE, pas la synthèse

Ordre de préférence observé, du plus fiable au moins fiable :

| Rang | Source | Verdict mesuré |
| --- | --- | --- |
| 1 | PDF d'un **ministère** | ✅ Code du travail BJ lu intégralement |
| 2 | **OIT-NATLEX** | ✅ Références et résumés officiels |
| 3 | Site de l'**organisme** (CNSS) | ✅ pratique de caisse · ⚠️ pas du droit |
| 4 | Reproduction d'un particulier | ✅ utile en secours (tagumjoel) |
| 5 | Cabinet d'avocats / cabinet RH | ❌ **faux deux fois** |
| 6 | Presse | ❌ « 30 % » n'existe dans aucun texte |

> **Deux échecs documentés, tous deux de rang 5.** `balavocats.com` et
> `africarrieres.com` ont donné à En-Check un barème **ivoirien** (15/50/75/100) présenté
> comme béninois. `loidici.biz` a donné un « article 22.2 femmes enceintes » qui appartient
> au code ivoirien de 2015. **Un blog peut illustrer ; il ne peut jamais fonder.**

### Temps 3 — Qualifier ce qu'on a lu, sans se flatter

Chaque texte reçoit un **niveau de preuve** mesuré, pas une appréciation :

```
LU               → le texte a été lu article par article
LU_PARTIELLEMENT → quelques articles lus, pas le reste
RESUME_SEULEMENT → seul un résumé NATLEX a été consulté
NON_LU           → l'existence est certaine, le contenu jamais vu
```

Et une seule fonction décide : `citationAutorisee()` dans
`src/lib/sourcesLegalesBenin.js`. **Elle refuse tout ce qui n'est pas `LU` ou
`LU_PARTIELLEMENT`.** Un texte `NON_LU` peut être *signalé à l'utilisateur* ; il ne peut
jamais devenir une règle.

> C'est le garde-fou qui manquait. Les deux erreurs précédentes n'étaient pas des fautes
> de raisonnement : c'étaient des citations de textes jamais lus. Le code les rend
> désormais impossibles.

### Temps 4 — Nommer l'autorité de chaque règle

Quatre autorités, jamais confondues :

| Autorité | Portée | Exemple mesuré |
| --- | --- | --- |
| **Loi** | opposable à tous | art. 147 : 12 % / 35 % / 50 % |
| **Arrêté / décret** | opposable à tous, pris en application | arrêté 470 (registre) |
| **Convention collective** | **seulement** son champ ; jamais moins que la loi | CCT 2005 art. 63, 66 |
| **Pratique de caisse** | ni loi ni décret ; peut changer sans texte | format des listes CNSS |

> La CCT 2005 art. 66 recopie l'art. 147 **à l'identique**. Même chiffre, autorité
> différente. Le produit doit dire laquelle il applique — c'est la demande du round 152.

### Temps 5 — Décider l'état de la règle

```
VERIFIE       → le texte est lu et fixe le montant        → calcul autorisé
PLANCHE_LEGAL → le texte fixe un MINIMUM, pas un tarif    → calcul autorisé (au plancher)
A_CONFIRMER   → le texte existe, le contenu est douteux   → refus
CONFLIT       → deux lectures s'opposent                  → refus
INCONNU       → rien                                 → refus, et on dit quoi fournir
```

**Une règle ne passe à `VERIFIE` ou `PLANCHE_LEGAL` que si son texte a été lu.** C'est la
règle de prudence inscrite dès le round 149, et elle a tenu : **1 pays prouvé sur 22**.

### Temps 6 — Quand il n'y a pas de texte : informer, pas inventer

C'est le **niveau `ABSENT`**, et c'est le seul qui manquait au produit avant le round 152.

```
LOI          → contrôle, bloque, cite l'article
CONVENTION   → applique, et DIT que c'est conventionnel
ABSENT       → informe, et laisse l'entreprise fixer sa règle
               (avec auteur et date)
```

Exemple mesuré : le Bénin ne fixe **aucun repos quotidien général**. La base contient
pourtant **11 heures**, valeur identique dans les 4 entreprises au même horodatage,
`actif = false`, et **aucun code ne la lit**. Ces 11 h sont **françaises**. Le bon
comportement n'est pas de bloquer : c'est de dire « aucun texte béninois ne fixe cette
règle — fixez la vôtre ».

### Temps 6 bis — L'ÉCHELLE DES SOURCES, et sa marche que le droit n'avait pas

**Décision fondatrice (24 octobre 2026).** Le principe de construction, désormais
opposable pour **tout** ce qui se développe, quel que soit le pays :

```
1. LA LOI DU PAYS          → on cherche le texte national
2. LES CONVENTIONS         → puis les conventions collectives
3. NI L'UN NI L'AUTRE ?    → on regarde comment le marché a résolu le problème
                             (France, Europe, Afrique)
4. ON S'EN INSPIRE         → on retient une solution, on ne l'invente pas
5. + LA FLEXIBILITÉ        → l'entreprise crée sa propre règle, tracée
```

Implémenté dans `src/lib/echelleDesSources.js` (17 tests).

**⚠️ La distinction qui fait tenir l'échelle, et qu'il faut lire deux fois.**

Les marches **1 et 2** produisent une **règle de droit** : opposable, citable à un
contrôle, pourvue d'un article.

Les marches **3, 4 et 5** ne produisent **jamais** une règle de droit. Elles produisent
une **valeur de travail** — un point de départ raisonnable, choisi parce qu'il n'a pas
été inventé dans le vide, et qui reste une décision d'entreprise.

Si « le marché » devenait une nature de source au même rang que la loi, on aurait créé
une **troisième autorité qui n'existe dans aucun système juridique**. Un contrôleur
demanderait « de quel texte ? » et il n'y aurait pas de texte — seulement la pratique
d'un concurrent. Ce serait exactement la règle fictive qu'on veut éviter, **avec en plus
l'apparence du sérieux**. C'est pour cela que :

- `PORTEE_MARCHE[MARCHE.MARCHE].fondementDroit === false` et `natureDonnee === null` ;
- une valeur inspirée s'enregistre sous nature **`entreprise`**, jamais `marche` ;
- son origine (quel pays, quel produit) est une **trace** dans le motif, pas une
  autorité qu'on cite comme un article.

**⚠️ Une inspiration sans origine nommée est refusée.** Sans elle, la valeur n'a aucun
avantage sur un chiffre tiré au hasard — et elle prétend le contraire.

**Le cas qui a motivé l'échelle, et qui montre où était le trou.** Le taux de majoration
des heures complémentaires (Bénin) :

| Marche | Résultat mesuré |
| --- | --- |
| 1. Loi | ❌ Aucun texte national ne le fixe — c'est **dit** par la fiche (`ne_dit_pas`) |
| 2. Convention | ⚠️ Relève de la convention de branche — variable, à saisir |
| 3-4. Marché | ✅ C'est ici que se place la recherche comparative, **et elle n'était pas faite** |
| 5. Entreprise | ✅ Le taux est saisissable depuis le round 191 |

Le produit savait donc faire les marches 1, 2 et 5 — et **sautait la 3 et la 4**. Quand
une entreprise n'avait ni loi ni convention, elle n'avait aucun point de départ et
devait saisir un chiffre au hasard, ou recopier ce qu'un concurrent lui dit. La marche 4
comble ce vide — sans jamais se faire passer pour du droit.

**⚠️ Ce que l'échelle ne fait pas.** Elle ne cherche pas les textes (travail humain, tracé
ci-dessus) et ne juge pas la qualité d'une source (`socleJuridique.js`). Elle dit une
seule chose : **à quelle marche on est, et donc ce que la règle a le droit de dire.**

---

## 3. Ce qui est VRAIMENT réutilisable, et où c'est

### Le socle prouvé — `src/lib/reglesPays.js` (1 100 lignes, 49 tests)

| Élément | Réutilisable |
| --- | --- |
| `regle()` — le format d'une règle, avec liste blanche de champs | ✅ tel quel |
| `ETATS` / `ETATS_UTILISABLES` | ✅ tel quel |
| `regleApplicable({ pays, champ, date })` — la règle en vigueur à une date | ✅ tel quel |
| `regleApplicableAvecHierarchie()` — loi vs convention, conflit détecté | ✅ tel quel |
| `messageRefus({ pays, motif })` | ✅ tel quel |
| `manquesParPays(pays)` — la liste de ce qu'il faut fournir | ✅ tel quel |
| `bilanParEtat()` — suivi de couverture | ✅ tel quel |
| `CITATIONS_BJ`, `LIMITES_BJ`, la règle BJ | ❌ données Bénin |

### Le garde-fou — `src/lib/sourcesLegalesBenin.js` (round 152)

| Élément | Réutilisable |
| --- | --- |
| `PREUVE`, `NATURE`, `NIVEAU_REGLE`, `CONDUITE`, `AUTORITE` | ✅ tel quel |
| `citationAutorisee()`, `sourcesNonCitees()`, `autoriteDe()` | ✅ tel quel |
| `SOURCES_BJ` | ⚠️ **le format oui, le contenu non** |

> ⚠️ **Défaut identifié, non corrigé :** ce fichier porte `SOURCES_BJ` en dur et
> exporte des fonctions sans paramètre pays. Pour le Congo il faudra le renommer et
> paramétrer par pays. **Le travail est mécanique** (renommage + un paramètre), pas
> conceptuel — mais il est réel, et je ne le cache pas.

### Les moteurs — purs, donc réutilisables

| Fichier | Réutilisable | Ce qui reste à écrire par pays |
| --- | --- | --- |
| `conformiteMajorations.js` | ✅ le moteur | les planchers |
| `declarationNominativeCnss.js` | ⚠️ le **contrôle d'écart** | **tout le format** (5+13 colonnes) |
| `registreAccidents.js` | ⚠️ le **calcul de délai** | le délai et les destinataires |

---

## 4. Ce qui N'EST PAS réutilisable — mesuré, pas supposé

Les trois modules du round 152 sont **béninois en dur**. Comptage effectué :

| Fichier | Références BJ structurantes |
| --- | --- |
| `sourcesLegalesBenin.js` | `98-004` ×1 · `98-019` ×3 · `470/MFPTRA` · `155/MFPTRA` · `2021-096` · « Bénin » ×11 |
| `declarationNominativeCnss.js` | `98-019` ×3 · `3,6 %` · fourchette `16,4 – 19,4 %` |
| `registreAccidents.js` | `98-019` ×5 · `48` heures ×9 |

**Et c'est mesuré sur le cas réel :** l'entreprise **Pharmacie Blanche Gomes est au Congo
(`CG`)**, et ses cotisations s'appellent `PVID`, `PF`, `AT_MP`, `CAMU`, `FOND_CONS`,
`ACPE`. Aucune ne s'appelle `CNSS`. Le gabarit de déclaration béninois ne lui est pas
applicable — pas « approximativement », **pas du tout**.

### La correction de conception

Ce qui est vrai **partout**, c'est‑à‑dire ce qui doit être le socle :

> **Un employeur déclare ses salariés à un organisme social, avec un numéro
> d'immatriculation employeur et un numéro d'affiliation par salarié.**

Ce qui est **local**, c'est‑à‑dire ce qui doit être une donnée :

- le nom de l'organisme (CNSS Bénin, CNSS Congo, CNPS Cameroun…)
- la périodicité et le délai
- les colonnes du fichier
- les branches et leurs taux
- les destinataires d'une déclaration d'accident

**Donc : `SOURCES_BJ` doit devenir `SOURCES` indexé par pays, et le gabarit de
déclaration doit être une donnée du pays — pas un fichier de code.** C'est le chantier
à faire **avant** le Congo, pas pendant.

---

## 5. Le contrôle qui empêche de recommencer

Trois verrous existent déjà et doivent être conservés tels quels :

1. **`citationAutorisee()`** — un texte non lu ne devient jamais une règle.
2. **Le test `bilanParEtat`** — un pays n'est utilisable que dans son meilleur état ;
   aucun pays ne peut être déclaré prêt par accident.
3. **Le refus explicite** — `messageRefus()` nomme le motif et `manquesParPays()` nomme
   ce qui manque. Un pays sans règle **échoue en le disant**, il ne retombe pas
   silencieusement sur un autre pays.

> ⚠️ Le piège réel, celui qui a déjà mordu : **le pays par défaut**. Tant que le code
> pouvait retomber sur `'CMR'`, une entreprise sans pays devenait camerounaise sans que
> personne l'ait décidé. Ce verrou-là est le plus important des trois.

---

## 6. Pour le Congo : ce qui est déjà fait, ce qui reste

**Déjà en base, neutre :** `enterprises.country_code = 'CG'` existe, et Pharmacie
Blanche Gomes y est rattachée avec ses 6 cotisations.

**Déjà dans `reglesPays.js` :** une entrée `CG` existe — et elle est **`INCONNU`**.
Aucun texte congolais n'a été lu. C'est l'état correct : ni conforme, ni non conforme.

**À faire, dans cet ordre :**

1. Paramétrer `SOURCES_BJ` par pays *(mécanique — avant tout le reste)*
2. Sortir le gabarit CNSS du code et en faire une donnée pays
3. Lire les textes congolais, dans l'ordre de la méthode (§2)
4. Passer les états, pays par pays, **sans jamais déverrouiller en bloc**

**Ce qu'il ne faut PAS faire :** dupliquer `declarationNominativeCnss.js` en
`declarationNominativeCongo.js`. Cela produirait deux fichiers à corriger au lieu d'un,
et la même erreur deux fois.

⚠️ **Piège de nommage à retenir :** RDC (Kinshasa, loi 015/2002) et **CG** (Brazzaville,
loi 45-75 du 15/03/1975) sont deux pays différents. Le code RDC a un **article 167 =
comité de sécurité et d'hygiène** — homonymie exacte avec le « art. 167 registres »
attribué au Bénin par une source secondaire. C'est cette homonymie qui a produit
l'erreur du round 152.

---

## 7. L'ARCHITECTURE — ajoutée au round 153

Le round 152 laissait un défaut que les tests ont confirmé (§4). Le round 153 le
corrige, et voici comment.

### Le principe

> **Le socle dit COMMENT on prouve. Le pays dit QUOI on déclare et SOUS QUELLE FORME.**

| Couche | Fichier | Ne connaît aucun pays |
| --- | --- | --- |
| Le socle — vocabulaire, preuves, autorités, validations | `src/lib/socleJuridique.js` | ✅ vérifié par test |
| Le moteur — gabarits, échéances, couverture | `src/lib/moteurObligations.js` | ✅ vérifié par test |
| La fiche — textes, obligations, **formes** | `src/data/pays/<code>.js` | — c'est son rôle |
| Le registre | `src/data/pays/index.js` | liste de fiches |

Le test `architecturePays.test.js` lit les sources du socle et du moteur et
échoue si un code pays, un numéro de loi, un nom d'organisme ou un nombre de
colonnes y apparaît. **L'architecture est donc vérifiée, pas seulement décrite.**

### Ce que « sa propre forme » veut dire, concrètement

Le Bénin déclare, dans `src/data/pays/bj.js` :

```js
forme: {
  type: 'FICHIER_TABULAIRE',
  entete: [ 5 colonnes décrites ],
  lignes: [ 13 colonnes décrites ],
  variantes: [ 'mois' (jours), 'heure' (heures) ],
}
```

Le Congo, dans `src/data/pays/cg.js` :

```js
forme: null,
```

Et le moteur rend les deux correctement :

- Bénin → `dimensionsDeclaration()` rend `{ entete: 5, lignes: 13 }`
- Congo → rend `{ ok: false, a_faire: ['Établir la forme…'] }`

**Le moteur n'a pas eu une ligne à changer pour passer de l'un à l'autre.**
C'est le critère : si ajouter un pays demande de toucher au moteur, l'architecture
est un moule.

### Ce que la fiche congolaise prouve

Elle est **volontairement presque vide** : toutes ses obligations sont `INCONNU`,
toutes ses sources sont `NON_LU`. Et c'est le résultat attendu.

| Contrôle | Résultat mesuré |
| --- | --- |
| Obligations utilisables (CG) | **0** |
| Verdict | `INUTILISABLE — aucun texte lu` |
| Délai d'accident déclaré | **`null`** — pas de recopie du « 48 h » béninois |
| Formes comparées comme « semblables » (BJ/CG) | **0** |

Un pays non étudié affiche donc dix domaines manquants. C'est une information,
pas un défaut.

### Le piège que les tests ont attrapé

`validerObligation` exigeait une source pour **toute** obligation, y compris
celles déclarées `INCONNU`. Une fiche honnête était donc rejetée : le Congo
n'avait aucun texte à citer. Le contrôle forçait à mentir pour passer.

Corrigé : une obligation `INCONNU` n'a pas à citer de source — dès qu'elle
prétend autre chose, elle en a besoin. **Un contrôle qui pousse à inventer est
plus dangereux qu'aucun contrôle.**

### Les trois chantiers qui restaient — faits au round 155

| Ce qui restait | Ce qui a été fait | Preuve |
| --- | --- | --- |
| Brancher l'interface sur `gabaritDeclaration()` | `/declaration-sociale` : 5 + 13 colonnes **lues**, jamais écrites | 12 tests d'écran |
| Sortir les modules du raisonnement béninois | `declarationSociale.js` remplace `declarationNominativeCnss.js` ; `registreAccidents.js` refondu ; `sourcesLegales.js` remplace `sourcesLegalesBenin.js` | 34 + 41 + 17 tests |
| Lire les textes congolais, puis remplir `cg.js` | **NON FAIT — et c'est le résultat attendu** | voir plus bas |

### Le registre des accidents, lui aussi piloté par la fiche

`registreAccidents.js` portait `DELAI_LEGAL_HEURES = 48` et deux destinataires
béninois. Il lit désormais `obligation.delai` et `obligation.destinataires`.

| Contrôle | Bénin | Congo |
| --- | --- | --- |
| Délai | **48 h** (lu dans la fiche) | **`null`** |
| Destinataires | 2, simultanés | **aucun** |
| Accident informé le 24/10 à 13 h | échéance le **26** | `calculable: false` |
| Accident non informé | `calculable: false` | `calculable: false` |

**Un délai recopié d'un pays à l'autre est plus grave qu'un délai absent :**
un chiffre faux a l'air d'une règle. Le test
« Le Congo ne recopie PAS les 48 heures du Bénin » le vérifie sur le motif,
l'état, le retard et les destinataires.

### Deux pièges de PLUS, mesurés au round 155

**1. Un garde-fou qui vit dans l'écran ne protège rien.**

`declarationVersCsv` produisait un CSV parfaitement formé pour une déclaration
`deposable: false`. La seule chose qui empêchait le fichier faux de partir
était un `if` dans un composant React. Le premier appelant qui n'a pas ce `if`
— un script, un test, un futur export PDF — dépose une déclaration incomplète,
et l'organisme l'accepte.

Corrigé : le refus est **dans le moteur**. Il rend une chaîne vide, et
`motifExport()` dit pourquoi. *Un export vide se voit ; un export
silencieusement faux ne se voit pas.*

**2. Un test d'écran peut tester le mock au lieu de l'écran.**

`await act(async () => { root.render(...) })` ne rend **jamais** la main sur les
écrans à effets en chaîne (admin → entreprises → bulletins → construction) :
20 s, une seule passe de rendu, aucune erreur. Le compteur de rendus était à 1
— ce n'était pas une boucle React, c'était `act` qui attendait un flux de
micro-tâches qu'il ne draine pas.

Les tests d'écran rendent donc **sans `act`** et attendent un **signal dans le
DOM** avec `vi.waitFor`. Ils observent ce que l'utilisateur verrait — ce qui est
aussi plus honnête que de vérifier qu'un arbre React a bien été construit.

### Ce qu'il reste à faire

1. **Lire les textes congolais**, puis remplir `cg.js`. À ce moment-là, et
   seulement à ce moment-là, le Congo passera de `INCONNU` à autre chose.
   L'architecture est prête : `construireDeclarationPays('CG')` répond
   aujourd'hui « état INCONNU, lire la loi 45-75 », et répondra la forme
   congolaise le jour où la fiche la déclarera — **sans toucher au moteur ni à
   l'écran**.
2. **Les taux CNSS restent `NON_LU`.** Aucun décret fixant les taux n'a été lu :
   le produit calcule une fourchette depuis les branches déclarées et qualifie
   le contrôle d'**INDICATIF**. L'écran de déclaration a été corrigé le 24/10
   parce qu'il ne le disait que sur le message rassurant — le pire des deux.
3. **La déclaration a une forme, pas un formulaire.** L'arrêté qui fixe la
   forme officielle n'a pas été lu (loi 98-019, art. 59). Le produit produit un
   fichier conforme au **format demandé par la Caisse** (pratique de l'organisme,
   `LU`) et un document qui se présente comme **état des faits**, jamais comme
   un imprimé officiel.

---

## 8. LE BÉNIN PASSE DE 4 À 9 OBLIGATIONS SUR 10 — et les deux qui restent le disent

*Round 157, 24/10.* Le code du travail béninois n'était lu que jusqu'à
l'article 140. Les articles 141 à 180 ont été lus dans le texte primaire
(ANSSFD) et quatre obligations en sont nées — temps de travail, heures
supplémentaires, travail de nuit, congés payés — portant le Bénin de 4 à 8
obligations utilisables. La maternité (art. 168 à 173) en fait une neuvième.

### Ce que le texte a corrigé dans les sources secondaires

**1. Les paliers d'ancienneté des congés sont 20 / 25 / 30 ans, pas 15 / 20 / 25.**

Plusieurs sites — dont un cabinet international — annoncent « deux jours et
demi par mois, soit 30 jours » et des paliers à 15 / 20 / 25 ans. Le texte dit
**deux jours ouvrables par mois** (24 jours) et **2 / 4 / 6 jours après 20 / 25
/ 30 ans**. Un calcul de solde bâti sur les seuils des sites accorderait deux
jours dix ans trop tôt. C'est la fiche qui fait foi, et un test le vérifie.

**2. « Jours ouvrables » n'est pas « jours ouvrés ».**

L'article 158 définit les jours ouvrables : tous les jours sauf le repos
hebdomadaire et les jours fériés. Compter en jours ouvrés (5 par semaine)
minore le droit de deux jours par mois. Le mot est dans la fiche, avec sa
définition légale.

**3. Le contingent de 240 heures n'est pas un plafond.**

L'article 145 permet de dépasser 240 heures par an **sur autorisation
préalable de l'inspecteur du travail**. Ce n'est donc pas une limite à
respecter, c'est une formalité à accomplir. Le module rend
`est_un_plafond: false` et refuse de présenter le dépassement comme une
infraction.

**4. La loi ne fixe pas l'amplitude journalière.**

L'article 142 pose 40 heures par semaine et renvoie à des décrets le soin de
fixer la répartition et l'amplitude. Ces décrets n'ont pas été lus. La fiche
déclare donc `amplitude_journaliere` comme **non fixée par la loi**, avec le
motif. Elle ne met pas `null` en espérant que personne ne regarde.

**5. La maternité n'est pas « six avant, huit après » dans tous les cas.**

L'article 170 prévoit quatorze semaines, mais : si l'accouchement survient
**avant** la date présumée, le repos court jusqu'à quatorze semaines
accomplies ; s'il survient **après**, la reprise n'a lieu qu'après huit
semaines suivant l'accouchement. Un calcul qui fait toujours 6 + 8 se trompe
dans les deux cas. La règle du total est marquée
`plancher_absolu_quel_que_soit_le_calendrier`, et le cas tardif a sa propre
règle.

Et la « totalité du salaire » est versée « selon les modalités en vigueur à la
caisse de sécurité sociale » : la part de l'employeur et celle de la CNSS ne
sont pas lues, et le produit ne présente pas la totalité comme une charge de
l'employeur.

### Le module de confrontation — `conformiteTempsTravail.js`

Il ne porte **aucun chiffre pays**. Il lit la fiche, compare, et rend un sens.
Trois décisions de conception y ont été forcées par le réel :

**a. Le sens de la comparaison décide de la formulation.** 60 % de majoration
contre un plancher de 50 % est **favorable** — plus favorable, donc légal.
14 heures contre un plafond de 12 est une **infraction**. Le même comparateur
ne peut pas servir aux deux : le plafond inverse le sens, et il délègue au
`comparerAuPlancher` du socle, qui prend un sens explicite. (Deux fonctions
homonymes aux signatures différentes dormaient dans le dépôt ; la mienne est
devenue `comparerMajorationAuPlancher`.)

**b. Un pays sans règle n'est pas un pays conforme.** Premier montage sur le
Congo : douze contrôles, zéro infraction, verdict « conforme au plancher
légal » — sur un pays qui ne déclare **aucune** règle. Zéro infraction sur
zéro règle est une phrase vraie et un résultat faux. Le verdict est désormais
**NON VÉRIFIABLE**, et `conforme` vaut `null`, ni vrai ni faux.

**c. L'écart d'un droit non vérifiable vaut `null`, pas `0`.** Emma BAYLE, chez
En-Nous, n'a pas de date d'embauche : son solde de 24 jours ressortait à
« écart 0 », donc conforme, alors que rien ne permet de dire si son droit est
même ouvert (art. 160, un an de service effectif). Un zéro dit « tout va
bien » ; `null` dit « je ne sais pas ».

### Mesuré sur les données réelles d'En-Nous

| Réglage | Entreprise | Loi (art. 147) | Sens |
|---|---|---|---|
| 41ᵉ-48ᵉ heure | 12 % | 12 % | au plancher |
| au-delà de la 48ᵉ | 35 % | 35 % | au plancher |
| dimanche (jour) | 60 % | 50 % | **favorable** |
| jour férié (jour) | 60 % | 50 % | **favorable** |
| durée journalière max | 10 h | 12 h (art. 146) | sous le plafond |

Le seul écart de **méthode** est le décompte : En-Nous décompte au **jour**,
la loi décompte à la **semaine**. Ce n'est pas une faute — c'est souvent plus
favorable au salarié — mais ce n'est pas la loi, et le produit le présente
comme un choix d'entreprise. *Une règle d'entreprise plus généreuse que la loi
reste une règle d'entreprise.*

### Ce qui reste

1. **`bulletin_paie` est toujours `A_CONFIRMER`.** L'arrêté de 2003 qui fixe le
   bulletin n'a pas été lu.
2. **Les travaux interdits aux femmes enceintes sont renvoyés à un arrêté
   (art. 168) non lu.** Le produit sait qu'une liste existe ; il ne peut pas la
   citer, et ne prétend pas qu'une tâche précise est interdite.
3. **La grossesse n'est pas enregistrée par le produit** — donnée de santé,
   choix à trancher. Les règles de maternité décrivent le droit sans le
   contrôler. C'est dit dans les avertissements de l'obligation.
4. **Le Congo reste à 0/10.** Rien n'a changé de ce côté.

---

## 9. LE BÉNIN EST COMPLET — 10 SUR 10, et le genre devient une donnée de droit

*Round 158, 24/10.* Le fondateur a envoyé le **Code social et jurisprudence** de
la Direction Générale du Travail (485 pages, 2012). Ce n'est pas seulement le
code : c'est le code **plus tous ses décrets d'application**, plus les arrêtés,
plus les conventions ratifiées, plus 60 pages de jurisprudence commentée.

Deux domaines qui restaient ouverts se sont fermés le même jour.

### Ce que le recueil a apporté

**1. L'arrêté sur le bulletin de paie (n° 155 du 12 juin 2003).**

Il fixe **quinze indications** obligatoires, et il ne fixe **aucun modèle
graphique**. C'est une bonne nouvelle pour le produit : il peut produire un
bulletin conforme sans reproduire un imprimé officiel, parce qu'il n'y en a
pas. Le dixième domaine passe de `A_CONFIRMER` à `PROUVE`.

Trois choses que ce texte impose de ne pas confondre :

- L'**émargement** (art. 4) n'est pas une mention, c'est un geste. Et l'article
  226 du code le lie à la preuve : le non-paiement est présumé **de manière
  irréfragable** si l'employeur ne peut produire le bulletin émargé. Un bulletin
  PDF sans traçabilité de l'émargement laisse donc l'employeur sans preuve.
- Les **quatre mentions de la CCT 2005** (art. 63, 66) restent conventionnelles
  et plus exigeantes. Un bulletin peut satisfaire l'arrêté et pas la convention.
  La fiche le dit mention par mention.
- La **« situation matrimoniale »** exigée par l'arrêté n'est pas le genre, et
  n'a rien à voir avec une grossesse.

**2. Les heures d'équivalence (décret n° 98-368 du 4 septembre 1998).**

C'est le décret que l'article 142 du code renvoie, et il change un calcul :
**48 heures en hôtellerie ne font pas 8 heures supplémentaires**. L'équivalence
définit ce que vaut *une heure* dans un métier au travail intermittent.

Sept secteurs, huit lignes (l'hôtellerie distingue les cuisiniers) :
48 h (hôtels, cafés, restaurants), 45 h (cuisiniers ; paramédical), 42 h
(vente en commerce), 46 h (vente en boulangerie ; vente en pharmacie), 50 h
(coiffure, instituts de beauté), 56 h (gardiens hors domicile).

Et l'article 4 du décret protège **l'inverse** : une entreprise qui pratique
*moins* que l'équivalence garde son avantage. L'équivalence est un plafond, pas
un objectif.

**3. L'amplitude journalière reste non fixée — mais on sait enfin pourquoi.**

Le décret est lu, et il ne la fixe pas. Son article 6 laisse « la répartition
des 40 heures sur la semaine à l'appréciation du chef d'entreprise », son
article 7 plafonne la durée **effective** (12 h/jour, 60 h/semaine). Aucun texte
lu ne dit à quelle heure une journée peut commencer. Le motif de la fiche a donc
changé : il ne dit plus « aucun décret n'a été lu » — ce qui serait devenu faux —
il dit « aucun texte lu ne fixe l'amplitude ».

### Le genre : une condition d'application, pas une case de confort

Le fondateur a vu juste : *« sur la grossesse, ça nous oblige à affirmer le genre
de l'employé ».* C'est plus qu'une case, et voici le texte.

**L'article 4** interdit à l'employeur de prendre en compte « le sexe » pour
décider de l'embauchage, de la répartition du travail, de la rémunération ou de
la rupture — **SAUF** « les dispositions expresses du présent code, ou de tout
texte protégeant les femmes et les enfants ». Le congé de maternité (art. 170),
l'interdiction de licenciement (art. 171), l'allaitement (art. 173) et l'arrêté
du 7 novembre 2000 sont exactement dans cette exception.

Donc : **sans le genre, ces règles ne s'appliquent à personne ; avec un genre
supposé, elles s'appliquent au hasard.** Un congé de maternité accordé à un
homme n'est pas une générosité, c'est une erreur de droit.

Le module `eligibilitePays.js` en tire quatre décisions :

1. **Le genre se demande.** Il est désormais obligatoire à la création d'un
   salarié. La garde ne bloque **pas** la modification d'une fiche ancienne sans
   genre : 9 salariés sur 12 chez En-Nous sont dans ce cas, et les punir d'un
   défaut du produit serait absurde.
2. **La grossesse ne se demande pas.** Aucun texte n'oblige la salariée à la
   déclarer — l'article 171 protège même celle dont l'employeur l'ignore.
   L'exiger créerait une obligation que la loi ne crée pas.
3. **On ne devine jamais.** Une table fermée de synonymes (`F`, `Femme`,
   `Féminin` / `M`, `Homme`, `Masculin`), et **rien d'autre**. Le module a
   commis ce défaut à sa première écriture : un `includes()` faisait de
   « Femelle » une salariée.
4. **`false` n'est pas `null`.** « Non » est une décision, « je ne sais pas » est
   une invitation à renseigner.

**Le genre n'est pas une donnée sensible ; la grossesse en est une.** Les
confondre ferait soit sur-protéger une donnée d'état civil, soit sous-protéger
une donnée de santé. Les deux sont des fautes — et c'est écrit dans la fiche.

### La jurisprudence n'est pas une source

Le recueil contient 60 pages d'arrêts. Ils sont utiles et ils ne sont **pas**
des sources au sens de la fiche : `sources` *fonde* l'obligation, un arrêt dit
comment un texte s'applique. Les mettre dans `sources` leur donnerait un **rang
dans `AUTORITE`**, et une obligation pourrait être « prouvée » par une décision
de justice — ce qui est faux en droit béninois.

L'arrêt du 11 mars 1993 (Cour d'appel de Cotonou, « Protection de la
maternité ») vit donc sur l'obligation, avec ce qu'il juge et ce qu'il ne juge
pas : la salariée enceinte **dont l'état est connu** ne peut pas être licenciée
pour ses absences liées à la grossesse — la protection joue donc **avant** le
congé. Mais l'arrêt juge un licenciement de 1989 sous le code de 1983, et il ne
chiffre aucun dommage : le plancher de douze mois vient de l'article 172.

### Ce qui reste

1. **Les taux CNSS restent `NON_LU`.** Le recueil ne les fixe pas.
2. **L'arrêté 2021-096 n'est toujours pas lu** — et il ne doit pas être confondu
   avec celui du 7 novembre 2000, qui est, lui, le texte renvoyé par l'article
   168.
3. **La grossesse n'est pas stockée.** C'est un choix à trancher, et il
   n'appartient pas au produit seul.
4. **Le Congo reste à 0/10.**

## 10. AU-DELÀ DU PAYS : OHADA OUI, UEMOA NON — et pourquoi la différence compte

*Round 164, 24/10.* Question posée : « regarde du côté de l'OHADA, de l'UEMOA,
s'il y a chose qui peuvent nous servir pour le Bénin ».

La réponse n'est pas la même pour les deux, et cette asymétrie est instructive.

### OHADA : un acte réel, qui touche le salaire par un bout inattendu

L'OHADA a mandat sur le **droit des affaires**, pas sur le droit du travail.
Elle ne dit rien de l'embauche, du SMIG, des congés, de la durée du travail.
Il ne faut donc pas la citer pour fonder une règle sociale : ce serait faux, et
crédible — donc dangereux.

Mais **deux de ses actes atteignent le salaire** :

**1. L'AUPSRVE et la saisie des rémunérations.** C'est le seul endroit du droit
applicable au Bénin qui dise **comment** une rémunération peut être saisie :

- **art. 174** : la saisie, « quel qu'en soit le montant », exige une tentative de
  conciliation préalable devant le président de la juridiction compétente ;
- **art. 188** : l'employeur est **tiers saisi**. Il verse tous les mois au greffe,
  « sans excéder la portion saisissable », et joint une note de versement.

L'employeur a donc des obligations propres, distinctes de celles du salarié. La
fiche béninoise parlait de « retenues pour cessions ou saisies-arrêts » (arrêté
bulletin de paie 2003, art. 3) sans jamais dire de quel régime il s'agissait.
Il est nommé maintenant.

**2. L'AUPCAP et la créance de salaire dans les procédures collectives.**

- **art. 9** : l'ouverture d'un règlement préventif suspend les poursuites — « à
  l'exception des créances de salaires et d'aliments ». Le salarié peut agir
  quand les autres créanciers sont arrêtés.
- **art. 15** : aucun créancier de salaire ne peut se voir imposer une remise ou
  un délai qu'il n'a pas consenti ; les délais homologués n'excèdent pas un an
  pour lui.
- **art. 96** : le syndic paie les créances **super privilégiées** des
  travailleurs dans les **dix jours** de l'ouverture.
- **art. 166 et 167** : dans la distribution du prix des immeubles comme des
  meubles, les salaires super privilégiés passent **avant** les créanciers
  hypothécaires et chirographaires.

### ⚠️ Le piège de version, qui explique l'erreur courante

**L'AUPSRVE a été révisé le 17 octobre 2023 et est en vigueur depuis le
16 février 2024** (art. 338, art. 9 du Traité). Presque tout ce qu'on lit en
ligne sur « l'article 177 » de l'OHADA décrit le texte **abrogé de 1998**.
La fiche cite donc la version 2023, vérifiée article par article.

Et le texte officiel du Secrétariat Permanent est derrière une authentification.
Les deux articles ont été lus dans une base qui date chaque article et déclare
n'avoir pas valeur officielle. **Ce cran en dessous est écrit dans la source**
(`source_secondaire`), pas tu.

### Ce que l'OHADA ne donne PAS, et qu'il ne faut pas lui faire dire

**Le montant de la quotité saisissable.** L'article 174 renvoie expressément aux
« lois et règlements de chaque État partie ». Côté bénin, l'**article 218 du code
du travail** renvoie à un **décret pris en conseil des ministres** après avis du
Conseil national du travail. Ce décret n'a pas été lu.

Conséquence, assumée dans la fiche :

- le domaine `retenue_sur_salaire` **existe enfin** (il n'existait pas : onze
  domaines au lieu de dix) ;
- l'état est **`A_CONFIRMER`**, pas `PROUVE` : la procédure est certaine, le
  montant est inconnu ;
- **l'obligation n'est pas opposable** — `obligationOpposable` renvoie `false`.
  C'est le résultat attendu. Le produit peut vérifier qu'une saisie a suivi la
  procédure ; il ne peut pas calculer la retenue, et il ne le prétend pas.

Le super-privilège de l'AUPCAP est plafonné de la même façon, à la fraction
insaisissable nationale : **le rang est certain, le montant ne l'est pas**.

### UEMOA : non — et l'absence est consignée

L'UEMOA a un pouvoir normatif réel (ses règlements sont directement applicables),
mais aucun de ses actes ne porte sur le contrat de travail. Ses textes sociaux
visent les **mutuelles sociales** (règlement n° 07/2009/CM/UEMOA), la
**protection sociale** et une **stratégie 2026-2035** — qui est une stratégie,
sans effet obligatoire. Ses règlements ne disent ni combien on paie, ni quand on
embauche, ni combien d'heures on travaille.

Une réponse négative non tracée se repose à chaque round. Elle est donc
enregistrée comme source `uemoa_absent_du_droit_du_travail`, en `NON_LU`, qui
**ne fonde rien** — et un test vérifie qu'elle ne fonde rien.

### Ce que le socle a appris

Une **sixième nature** est entrée dans la table : `SUPRANATIONAL`, **rang 0**,
avant la loi. Ce n'est pas un détail de classement : un acte OHADA s'applique
« nonobstant toute disposition contraire de droit interne, antérieure ou
postérieure ». C'est la seule autorité du socle qui prime sur une loi béninoise.

Sa `portee` est **vide, et c'est voulu** : le socle ne peut pas dire qu'un acte
régional « s'applique à tous » — vrai pour une procédure de saisie, faux pour un
congé. C'est la fiche pays qui décrit la portée, jamais le socle.

**État du Bénin : 10 obligations utilisables sur 11.** La onzième est déclarée,
documentée et non opposable. C'est un progrès mesuré, pas un chiffre gonflé.

## 11. LE DOSSIER DU FONDATEUR — et deux pièges dans quatre fichiers

*Round 165, 24/10.* Le fondateur a déposé un dossier Drive de quatre
documents : `L.2017-05.pdf`, `ARRETE ANNEE 2020-024 pdf.pdf`,
`Benin-Code-securite-sociale-2003-MAJ-2007.pdf`, et le recueil déjà lu.
Deux d'entre eux n'étaient pas ce que leur nom annonçait.

### Piège 1 — le fichier « 2020-024 » n'est pas l'arrêté 2020-024

Le fichier s'appelle **`ARRETE ANNEE 2020-024 pdf.pdf`**. Il contient le
**décret n° 2020-454 du 23 septembre 2020** portant différentes formes
d'organisations syndicales de travailleurs et critères de leur
représentativité.

L'arrêté 2020-024 du 09 juin 2020 sur les **services de santé au travail** est
un autre texte, à trois mois et demi d'écart, et il reste introuvable.

Enregistrer le second sous le nom du premier aurait mis un texte sur les
syndicats à la place d'un texte sur la médecine du travail — et le produit
aurait ensuite affirmé des choses fausses sur les visites médicales avec une
source qui existe. **Le décret est donc enregistré sous son vrai nom**, et
l'arrêté 2020-024 reste ouvert.

Ce que le décret 2020-454 apporte (13 articles, lus en entier) :

- **art. 5** : 20 % des suffrages exprimés pour être représentatif, au niveau
  du syndicat de base comme des centrales ;
- **art. 6** : « majoritaire » = le plus grand nombre de voix. Ce n'est **pas**
  la même chose que « représentatif » ;
- **art. 7** : les secteurs public et privé sont mesurés **séparément** ;
- **art. 11** : seul le caractère représentatif ouvre droit à l'appui financier.

### Piège 2 — le PDF de la loi 2017-05 est un scan

`L.2017-05.pdf` ne contient **aucune couche de texte**. L'extraction rend zéro
caractère, et aucun OCR n'est disponible dans cet environnement.

Le texte a donc été lu dans sa **reproduction intégrale en ligne**, et chaque
chiffre a été recoupé sur **deux sources indépendantes** — dont une revue à
comité de lecture (Bulletin de droit comparé du travail et de la sécurité
sociale, n° 3/2017) et un commentaire article par article (BEC/UAC).

La preuve est donc **`LU_PARTIELLEMENT`**, et pas `LU` : le fichier déposé n'a
pas pu être ouvert, et la fiche le dit dans `source_secondaire`.

### Ce que la loi 2017-05 change — et c'est beaucoup

Le produit gérait des embauches et des fins de contrat **sans savoir quand un
licenciement est régulier, ni combien il coûte**. C'est le trou le plus coûteux
de la fiche, et il est fermé.

| Situation | Ce que la loi fixe | Article |
|---|---|---|
| Motif | licenciement pour **motif légitime**, notifié par écrit et motivé | art. 28 |
| Entretien | le travailleur doit avoir pu **s'exprimer** — sauf licenciement collectif économique | art. 28 |
| Irrégulier en la forme | **2 mois de salaire brut maximum**, et **pas avant un an** d'ancienneté | art. 29 |
| Abusif | **3 à 9 mois** de salaire brut, moyenne des douze derniers mois | art. 30-31 |
| Charge de la preuve | **à l'employeur** | art. 30 |
| Modification du contrat | notification écrite, **8 jours francs** de réflexion | art. 24 |
| CDD | renouvellement **illimité**, mais préavis **dès le 4e terme** | art. 13 |
| Fermeture | ne dispense **ni du préavis ni de l'indemnité** (sauf force majeure) | art. 34 |

**⚠️ Deux régimes qui ne se cumulent pas.** Un licenciement irrégulier en la
forme « ne peut être considéré comme abusif ». Les additionner créerait un
droit qui n'existe pas — et un plancher de 3 mois affiché à un salarié qui n'a
droit qu'à 2 serait une promesse intenable.

**⚠️ Et un texte abrogé de plus.** L'article final abroge « toutes dispositions
antérieures contraires, notamment […] la loi n° 90-004 du 15 mai 1990 ». La
fiche ne la citait pas — vérifié, aucune occurrence. Le test empêche qu'elle
la cite un jour.

### ⚠️ Ce que le code de sécurité sociale a fait tomber

Le PDF `Benin-Code-securite-sociale-2003-MAJ-2007.pdf` est la **version
consolidée à jour 2007** (loi 98-019 modifiée par la loi 2007-02). Sa lecture
confirme les articles 20 à 28 déjà en fiche, dont :

- **art. 22-23** : l'assiette des cotisations ;
- **art. 24** : les taux sont fixés **par décret** — et ce décret n'existe
  toujours pas dans nos sources ;
- **art. 27** : la Caisse dispose d'un privilège « analogue à celui du Trésor »,
  qui prend rang **après** les salaires ;
- **art. 67-68** : indemnité journalière d'accident du travail = **2/3** du
  salaire journalier, et la journée où le travail a cessé est **intégralement**
  à la charge de l'employeur.

### État du Bénin, mesuré

**13 domaines déclarés, 12 utilisables.** Le treizième est `retenue_sur_salaire`
(`A_CONFIRMER` : le décret de quotité manque toujours).

Ce qui reste ouvert, et c'est peu :

1. le décret fixant la **quotité saisissable** (art. 218 du code) ;
2. le décret fixant les **taux de cotisation** (art. 24 de la loi 98-019) ;
3. l'**arrêté 2020-024** sur les services de santé au travail — le fichier
   déposé ne le contient pas ;
4. une **version texte** de la loi 2017-05, pour passer la preuve à `LU` ;
5. le **décret d'amplitude journalière** (art. 142) et l'**arrêté d'extension**
   de la CCT 2005.

---

## §12 — Les sites officiels répondent (round 167)

Le round 166 s'était arrêté sur « l'utilisateur n'a trouvé aucun des cinq
documents ». La recherche a donc quitté le Drive pour les sources officielles.
Deux choses en sont sorties, et une troisième qui n'est pas un document.

### 1. `sgg.gouv.bj/doc/{slug}/download` sert le texte, pas la page

La recherche du Secrétariat général du gouvernement rend ses listes en
JavaScript : on voit le compteur (« 1 - 1 sur 1 »), jamais les items. Mais
chaque document est servi à une adresse **prévisible** :

```
https://sgg.gouv.bj/doc/{slug}/download
```

et `fetch_page` la lit très bien. `curl` non : la sandbox n'a pas de réseau
sortant. C'est l'outil de lecture de page qui passe, pas la machine.

**Les slugs suivent le type et le numéro** : `decret-2007-453`, `loi-2007-01`,
`decret-2020-035`, `decret-1996-488`. À essayer avant tout autre détour.

⚠️ **Et un slug peut mentir sur son contenu.** `decret-2007-453` avait été noté
comme la piste de la quotité ; c'est un décret sur le **SMIG**. Le slug dit le
numéro, pas l'objet.

### 2. La loi 2017-05 est lisible en entier — la preuve passe à `LU`

Le PDF du Drive (`L.2017-05.pdf`) reste un scan sans couche de texte, et cela
n'a pas changé. Mais l'Assemblée nationale en sert un **autre exemplaire**, à la
même référence, avec du texte natif :

```
https://www.documentation-anbenin.org/files/original/212/Loi_N_2017-05_du_29_aout_2017.pdf
```

Les 64 articles ont été lus, du titre à l'article 64 abrogatif. **La preuve
passe de `LU_PARTIELLEMENT` à `LU`** — sur ce fichier-là, pas sur celui du
Drive, et `source_secondaire` continue de dire que le scan est un scan.

**Ce que la lecture intégrale a corrigé dans notre propre fiche :**

| Ce que la fiche disait | Ce que le texte dit |
|---|---|
| « ne fixe NI le SMIG, NI la durée du travail » | **art. 39** : 40 h/semaine, 8 h/jour, 2 400 h/an en agriculture |
| rien sur les CDD | **art. 13** : « peut être renouvelé **indéfiniment** » |

La première ligne était **fausse** et l'est restée un round entier : on avait lu
l'article 13 et l'article 28, pas l'article 39. Un texte lu partiellement ne
donne pas seulement des trous — il donne des affirmations fausses.

### ⚠️ La contradiction des CDD, et pourquoi le produit ne tranche pas

| Texte | Ce qu'il dit | Date |
|---|---|---|
| Code du travail, art. 13 | « deux ans renouvelables **une fois** » | 1998 |
| Loi 2017-05, art. 13 | « peut être renouvelé **indéfiniment** » | 2017 |

Les deux sont lus. La loi est postérieure de dix-neuf ans et son article 64
abroge « toutes dispositions antérieures contraires ». La réponse juridique est
donc probablement le renouvellement illimité — mais **le produit n'applique
aucune des deux limites**, et `contradiction` le dit dans la règle elle-même.
Décider à la place du juge, ici, c'est inventer.

### 3. Ce qui n'a pas été trouvé, et ce qu'on en sait

| Document | État après recherche |
|---|---|
| Décret **quotité saisissable** (art. 218 CT) | **Introuvable.** Le "décret 2014-370" est **ivoirien** |
| Décret **taux de cotisation** (art. 24, loi 98-019) | Introuvable. **Piste** : le projet de code transmis par le décret 96-488 porte les mêmes chiffres |
| **Arrêté 2020-024** (santé au travail) | Référence complète connue : `2020-024/MTFP/MS/DC/SGM/DGT/DSSMST/SMT/0112 SGG20 du 09 juin 2020`. PDF non servi |
| Version texte **2017-05** | ✅ **Trouvée** (ci-dessus) |
| Décret **amplitude** (art. 142) + arrêté d'extension CCT | Toujours absent |

### ⚠️ Le piège pays, à garder en tête

Chercher « décret quotité cessible saisissable Bénin » donne, en tête de
résultats, un décret **très précis** : 33 % saisissable, cessible de 35 à 57 %
par tranches non cumulables, abrogeant le décret 67-73. Il est signé, daté,
publié.

Il est **ivoirien**. Sa dernière ligne le dit : « publié au Journal officiel de
la République de **Côte d'Ivoire** ». Le Bénin a le même droit en la matière —
un décret pris en Conseil des ministres après avis du Conseil national du
travail — mais **pas ce décret-là**.

> Un texte **lisible** n'est pas un texte **en vigueur** ;
> un texte **existant** n'est pas un texte **du bon pays**.

C'est la troisième fois qu'un faux ami de ce genre apparaît. Le contrôle qui
coûte dix secondes : lire la **dernière ligne** du document, celle des
signatures et de la publication.

### État du Bénin après ce round

**13 domaines déclarés, 12 utilisables. 16 sources, dont 8 `LU` et 1
`LU_PARTIELLEMENT`.** Le treizième domaine reste `retenue_sur_salaire` — le
décret de quotité manque, et c'est le seul trou qui bloque encore quelque chose.

---

## §13 — Les modules ne servent à rien s'ils ne sont pas branchés (round 168)

L'audit de branchement a été fait au graphe d'imports, pas à l'estime :
`conformiteTempsTravail.js` (601 lignes de tests), `eligibilitePays.js`
(281 lignes) et `couverturePays()` n'étaient importés par **aucun écran**.

> Une règle qui n'est pas affichée ne protège personne.
> Un module sans appelant n'est pas une fonctionnalité : c'est une intention.

### Ce qui a été branché

| Module | Écran | Ce que l'utilisateur voit maintenant |
|---|---|---|
| `conformiteTempsTravail` | Heures supplémentaires | ses taux face au plancher du pays, avec l'article |
| `couverturePays` | Mon entreprise | « Bénin — 12 domaines sur 13 vérifiés », et lesquels manquent |
| `eligibilitePays` | Salariés | le refus de créer sans genre, dans la langue du pays |
| `planchersDuPays` | Paie | le défaut des taux n'est plus celui de l'usine |

### ⚠️ Le défaut des heures supplémentaires : 25/50 n'était pas une loi

`payrollService.calculateOvertimePay` appliquait `rate_normal ?? 25` et
`rate_major ?? 50`. Aucun texte béninois ne prévoit ces chiffres : le code du
travail donne **12 %** de la 41ᵉ à la 48ᵉ heure, puis **35 %** (art. 147).

Le plancher du pays existait — mais seulement comme **contrôle au moment
d'enregistrer** un réglage, jamais comme **valeur appliquée**. Une entreprise
béninoise neuve payait donc ses heures supplémentaires sur un taux inventé.

**Décision du fondateur (24/10/2026)** : le défaut est le plancher du pays
auquel l'entreprise est affiliée.

Trois précautions prises, et chacune a son test :

1. **Un réglage enregistré n'est jamais écrasé** — le défaut pays est fusionné
   *avant* `...(data || {})`. Une entreprise qui a choisi 25 % garde 25 %.
2. **Un plancher absent ne devient jamais 0 %.** `p.dimanche` vaut `null` quand
   le pays ne fixe pas le dimanche ; écrire 0 supprimerait la majoration pour
   cause de silence du texte.
3. **Chaque ligne de bulletin porte `source_taux`** : `plancher_pays` ou
   `defaut_produit`. Un taux légal et un taux d'usine ne s'expliquent pas
   pareil.

### ⚠️ Le texte du genre ne cite plus les articles béninois

`Employes.jsx` refusait d'enregistrer sans genre avec le message
« les règles de maternité (art. 170 à 173) ». Ces articles sont **béninois** —
faux pour une entreprise congolaise, et la plage citait **172**, qui ne figure
pas dans la fiche.

Le texte vient maintenant de `texteGenreObligatoire(codePays, domaine)`. Le
domaine est **obligatoire**, pas par défaut : un défaut « maternité » aurait
l'air d'un service et resterait sur la mauvaise obligation le jour où une autre
dépendra du genre. Un test existant refusait déjà ce défaut dans le module — il
a attrapé la première version de cette fonction.

### ⚠️ Trois états, jamais deux

Le panneau de conformité affiche `conforme: null` quand le pays ne permet pas
de trancher — et il l'affiche **avant** « conforme ». Une absence de règle
n'est pas une autorisation : montrer un « OK » sur un pays sans fiche serait le
mensonge le plus coûteux de cet écran.

### Ce qui reste à brancher

`Absences.jsx` et `Planning.jsx` ne lisent toujours pas la fiche pays. Le
domaine `conges` est pourtant déclaré et vérifié (acquisition, plafond, période
de référence). C'est le prochain trou, et il est nommé.

---

## §14 — La hiérarchie des sources, et ce qu'elle change au décompte (round 169)

Règle posée par le fondateur le 24/10/2026, et elle vaut pour tous les pays :

> **la loi d'abord ; si la loi est vide, la convention ; si les deux sont
> vides, c'est à l'entreprise d'établir sa règle.**

### ⚠️ Ce que cette règle corrige dans le produit

Le contrôle du temps de travail rangeait le mode de décompte de l'entreprise
sous **« FAVORABLE »** quand il s'écartait de la loi. Autrement dit : une
entreprise qui décompte à la journée là où la loi décompte à la semaine
recevait le même traitement qu'une entreprise qui paie 60 % au lieu de 50 %.

C'est une confusion de hiérarchie. Une majoration plus élevée est une **faveur**
— la loi est un minimum, on peut faire mieux. Un décompte différent est un
**écart** — la loi impose sa base, elle n'est pas un plancher à dépasser.

Un troisième sens a donc été ajouté : `ECART_A_LA_LOI`, séparé de `FAVORABLE`,
avec son propre compteur et son propre verdict. Le panneau les affiche
séparément, sous le titre :

> « Ce que la loi impose, et que le réglage ne suit pas — la loi passe avant la
> convention, la convention avant la règle de l'entreprise. »

### ⚠️ Le bug que les tests ont trouvé, et pas la relecture

La fiche dit `hebdomadaire` (français, comme le texte de loi). La colonne en
base dit `weekly` (anglais). La comparaison portait sur les chaînes brutes :

```
decompteConforme('BJ', 'weekly')  →  ECART_A_LA_LOI   ← FAUX
```

Une entreprise parfaitement en règle se voyait signaler une faute. Corrigé par
une table d'alias (`weekly` = `hebdomadaire` = `semaine`).

> Le vocabulaire d'un texte et le vocabulaire d'un formulaire ne sont pas le
> même vocabulaire. Comparer les deux directement produit des faux positifs
> silencieux.

### Le contingent et les plafonds, enfin affichés

| Ce que la fiche porte | Valeur au Bénin | Pourquoi c'est affiché |
|---|---|---|
| Contingent annuel (art. 145) | **240 h**, pas un plafond | au-delà : autorisation de l'inspecteur, pas interdiction |
| Plafond journalier (art. 146) | **12 h** | borne la durée EFFECTIVE, heures sup comprises |
| Plafond hebdomadaire (art. 146) | **60 h** | idem |

⚠️ Présenter 240 h comme un maximum aurait fait refuser des heures légales.
Le panneau écrit « Contingent annuel », jamais « Plafond », et le texte le dit.

### ⚠️ Et le calcul, lui, ne lit toujours pas le mode

Mesuré, et verrouillé par test (`decompteSemaine.test.js`) :

- `calculateOvertimeForEmployeeDay` **ne contient aucune occurrence** de
  `calculation_mode` ;
- passer de `daily` à `weekly` **ne change rien** au résultat ;
- le découpage se fait **jour par jour**, contre le seuil du planning ou 8 h.

Autrement dit : le réglage existe, il est contrôlé, il est affiché — **et il est
décoratif**. Une entreprise béninoise peut donc croire qu'elle décompte à la
semaine alors que le produit découpe au jour.

C'est le prochain chantier, et il touche la paie : il ne se fait pas sans une
décision explicite, parce qu'il modifiera des bulletins déjà produits.
