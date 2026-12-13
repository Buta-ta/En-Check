# Heures complémentaires : que faire quand il n'y a aucune règle ?

**Étude du 24 octobre 2026.** Réponse à : « En l'absence de toute règle, on fait
comment pour ces 10 % et 15 % ? Que font nos concurrents qui opèrent sur le terrain
béninois ? »

---

## 1. La réponse au cas par cas, et elle surprend

**Il n'y a pas UNE absence de règle. Il y a deux situations très différentes**, et les
confondre est précisément ce qui produit des règles fictives.

| Situation | Ce qui existe | Ce qu'il faut faire |
| --- | --- | --- |
| **Temps partiel, sous 40 h** → heures **complémentaires** | Arrêté 469/2004 art. 5 (plafonds) — **aucun taux** | **Compter, ne pas verser, dater, demander** |
| **Au-delà de 40 h** → heures **supplémentaires** | Loi 98-004 **art. 147** : **12 %** (41e-48e), **35 %** (>48e) | **Payer au plancher légal** |
| Une convention de branche existe et fixe un taux | La convention | **Payer selon la convention** |

⚠️ **Et le cas le plus fréquent n'est PAS une absence de règle.** Une entreprise qui a
un salarié à temps partiel qui dépasse 40 h a des heures **supplémentaires**, dont le
taux **est** fixé (12 % / 35 %). Ce n'est pas une lacune du droit : c'est une erreur de
qualification.

---

## 2. Ce qu'on NE fait pas — et pourquoi c'est la meilleure décision

**On n'invente pas de taux par défaut, même « raisonnable ».**

Trois raisons, dans l'ordre de gravité :

1. **Un défaut inventé devient un droit.** Un jour quelqu'un lira « 10 % », le
   reproduira dans un contrat, et plus personne ne saura d'où il vient. Le produit
   aurait fabriqué la règle qu'il est censé ne pas inventer.

2. **Il y a un conflit de sources qu'on ne peut pas trancher à la place de
   l'employeur.** Si un taux par défaut venait de la pratique française (10 %, puis
   25 % au-delà du dixième), deux choses gênent :
   - **le plafond français est le tiers** ; le plafond béninois est le **dixième**.
     Importer le taux sans le plafond produirait un hybride qui n'existe nulle part ;
   - **la France n'est pas dans notre référentiel** (`src/data/pays/` = `bj`, `cg`).
     Un taux « inspiré de la France » serait un chiffre sans pays, donc un chiffre
     qu'on ne peut pas opposer — exactement ce que la marche 3-4 interdit.

3. **On ne peut pas savoir si c'est plus favorable, faute de plancher.** Le principe de
   faveur suppose un minimum auquel se comparer. Ici, il n'y a **ni plancher ni
   plafond** de taux. « Plus favorable » ne veut rien dire, et une valeur choisie au
   hasard pourrait être inférieure à ce qu'un juge considérerait comme dû.

**Ce qu'on fait à la place : compter, ne pas verser, le dire, et demander.**

L'état actuel du produit est donc **le bon comportement**, pas une lacune à combler :

```
validerTauxComplementaires({ valeur: null })
  → REFUS_TAUX.AUCUN : « les heures complémentaires sont comptées et non
    valorisées. C'est l'état actuel du droit national béninois, pas un oubli. »

valoriserSemaineParSemaine({ historique: [] })
  → montant 0, heuresNonVersees = N, motif explicite
```

Et `DetailSemainesComplementaires` affiche ces heures en encart orangé : **elles sont
dues, le produit ne leur invente pas de taux, il faut renseigner la convention ou le
taux horaire.** Les heures ne disparaissent pas : elles restent dues et visibles.

---

## 3. L'ordre dans lequel le produit doit chercher — c'est le principe, en action

```
① Arrêté 469/2004, art. 5         → plafonds (1/10e, mur à 40 h)
                                    ⚠️ AUCUN taux. On ne peut pas payer avec ça.

② Convention collective de branche → si elle existe et fixe un taux : c'est LUI.
                                    C'est la marche 2, et elle est prioritaire.

③ Aucune convention ?             → l'employeur fixe SA règle, datée et motivée.
                                    Ce n'est pas du droit, et le produit l'étiquette.
                                    C'est la marche 5 — elle existe depuis le round 195.

④ La valeur est une inspi-
   ration du marché ?             → obligatoire : NOMMER l'origine (pays, produit),
                                    et elle s'enregistre comme `entreprise`.
                                    Jamais comme une source de droit.
```

**⚠️ Ce qui manque encore, et qui est un vrai chantier (marche 3-4) :** la recherche
comparative n'a pas été faite pour ce domaine. On sait que la France a un mécanisme
(10 % / 25 %, plafond au tiers) ; on ne sait pas ce que font la **Côte d'Ivoire, le
Togo, le Sénégal ou le Cameroun** sur les heures complémentaires. **Tant que ce n'est
pas fait, il n'y a aucune inspiration à proposer** — et c'est une réponse honnête, pas
un abandon.

---

## 4. Que font nos concurrents sur le terrain béninois ?

**Réponse franche : on ne sait pas pour ce point précis, et c'est vérifiable.**

`docs/ANALYSE-CONCURRENCE-PAIE-BENIN.md` (même date) couvre la paie béninoise — barème
ITS, plafond CNSS, taux patronal, AMO — mais **ne traite nulle part des heures
complémentaires**. Ce n'est pas un oubli de lecture : aucun des acteurs étudiés ne
publie de position sur ce taux.

**Ce que ce document établit, et qui est directement utile ici :**

| Acteur | Position mesurée |
| --- | --- |
| **Odoo** | Pas de localisation paie Bénin. Le seul module (`hr_bj`) est en v **12.0 de 2019**, édité par **Optima ICT (Kenya)**. « Odoo fait la paie au Bénin » = un consultant local paramètre des règles à la main. |
| **Conséquences vérifiées** | Un consultant de Cotonou publie **17,9 %** de part patronale quand le CGI dit **15,4 % + 1 à 4 %**. **Deux cabinets livrent deux paies différentes avec le même logiciel.** |
| **Ce que ça nous apprend** | Le marché ne tranche pas : il **délègue au consultant**. Il n'y a donc aucune pratique dominante à copier — et c'est précisément pourquoi notre valeur n'est pas de calculer, mais de **dire quelle règle on applique, avec quel texte, à quelle date**. |

**⚠️ Et une mise en garde sur le web béninois.** Une recherche a produit un calculateur
en ligne attribuant **+15 % à la 41e-48e heure** au Bénin, en citant l'article 142.
Notre fiche, lue sur le texte, dit **12 %** (art. 147). Cette source est un outil
commercial non officiel — même famille d'erreur que les deux échecs déjà documentés
(`balavocats.com`, `africarrieres.com`, qui donnaient un barème **ivoirien** pour du
béninois). **Ce n'est pas une source, et elle ne change pas notre valeur.**

---

## 5. La meilleure solution que je propose

**Ne pas créer de règle. Créer un chemin.**

1. **Un guide de saisie du taux** qui, avant de demander le chiffre, affiche les trois
   marches : « une convention de branche s'applique-t-elle ? Si oui, citez-la. Sinon,
   l'employeur fixe la sienne — et le produit l'étiquettera comme telle. » Objectif :
   que l'entreprise qui **a** une convention ne saisisse pas un chiffre au hasard, et
   que celle qui n'en a pas cesse de chercher une loi qui n'existe pas.

2. **Un champ `origine` obligatoire dès que la valeur est inspirée** — déjà en base
   depuis le round 195, avec sa garde : elle ne peut accompagner ni une convention ni
   une source de droit.

3. **Ne jamais verser silencieusement zéro.** Des heures non payées faute de taux sont
   **dues** : elles restent visibles, chiffrées, et le motif est écrit.

4. **Écrire la recherche comparative avant d'écrire un défaut.** Le jour où on aura lu
   ce que font la Côte d'Ivoire et le Togo, une inspiration aura une origine nommable.
   Aujourd'hui, elle n'en aurait pas.

**Ce qu'il ne faut PAS faire, et qui tente tout le monde :** mettre « 10 % » en valeur
par défaut parce que « c'est le plus courant ». Ce serait la règle fictive, avec un
air de source — et la source serait un concurrent qui n'a pas plus de texte que nous.
