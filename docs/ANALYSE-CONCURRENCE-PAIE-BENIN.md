# Ce que font nos concurrents sur la paie béninoise

*Étude du 24 octobre 2026. Sources publiques consultées le jour même. Aucun
accès aux codes sources des logiciels commerciaux : ce qui suit se lit dans
leur documentation, leurs simulateurs et leurs guides publiés.*

---

## Pourquoi cette étude, et comment la lire

Je ne cherche pas « qui a raison ». Je cherche **où nos concurrents ont
tranché ce que je n'arrive pas à trancher seul**. Un éditeur qui a déployé
1 000 paies au Bénin a nécessairement rencontré ces questions, et sa réponse
publique est un renseignement.

**Trois précautions :**

1. **Un concurrent peut se tromper** — et se tromper durablement. Ce document
   ne dit pas « faisons comme eux », il dit **« voilà les positions en
   présence, et voilà ce que le texte dit »**.
2. **Ce sont des pages publiques**, pas des paramétrages réels. Un site
   commercial peut publier un barème simplifié et coder autre chose.
3. **Aucun de ces acteurs n'est identifié comme ayant été validé par un
   comptable béninois.** Leur notoriété n'est pas une preuve.

---

## 1. Le point qui nous divise tous : le barème à 40 %

**Mon erreur de départ.** J'avais chargé six tranches, avec **40 % au-delà de
1 000 000 F**. J'ai cru l'avoir inventée. **Je ne l'ai pas inventée : je l'ai
recopiée.**

**Cinq sources publiques l'affichent :**

| Source | Barème publié |
|---|---|
| **SimpliFi Bénin** (simulateur) | 0 / 10 / 15 / 19 / 30 / **40 %** |
| **PAIE-BENIN** (projet GitHub) | 0 / 10 / 15 / 19 / 30 / **40 %** |
| `clementagnan2-spec/PAIE-BENIN` | idem, « validé chiffre par chiffre » |
| De nombreux blogs de paie | idem |
| **nos données, depuis le 6 octobre** | idem |

**Trois sources publient cinq tranches :**

| Source | Barème |
|---|---|
| **AfricaPaieRH** (fiche 2026, article par article) | 0 / 10 / 15 / 19 / **30 %** |
| **PaieNova** (simulateur, CGI art. 125) | idem |
| **Socium** (guide 2026) | idem |
| **Notre fiscaliste**, sur le PDF du CGI 2026 | idem |

---

### 🔴 CE QUE J'AI MESURÉ, ET QUI CHANGE TOUT

**J'ai calculé les deux barèmes sur les mêmes salaires.**

| Salaire brut | 5 tranches (CGI art. 125) | 6 tranches (avec 40 %) | Écart |
|---|---|---|---|
| 310 433 | 35 400 | 35 400 | **0** |
| 900 000 | 191 500 | 191 500 | **0** |
| **1 000 000** | **221 500** | **221 500** | **0** |
| **1 500 000** | **371 500** | **421 500** | **+50 000** |
| **2 500 000** | **671 500** | **821 500** | **+150 000** |

**Les deux barèmes donnent exactement le même résultat jusqu'à 1 000 000 F.**

**Conséquence, et elle est sévère :**

> **Aucun test de validation fait sous 1 000 000 F ne peut distinguer les deux
> barèmes.** Un éditeur qui affirme avoir « reproduit exactement » quelques
> bulletins de salariés à 400 000 ou 658 000 F n'a **rien prouvé** sur cette
> question. J'ai vérifié l'exemple phare publié par le projet PAIE-BENIN —
> **658 000 F de brut → 118 900 F d'ITS** : **les deux barèmes donnent le même
> chiffre, au franc près.**

**C'est exactement ce que le fiscaliste avait dit** : « une tranche finale
ouverte prouve qu'il n'y a pas de trou en haut du barème ; elle ne prouve pas
que le taux est légal. » **Il faut le compléter** : *un bulletin validé sous
1 000 000 F ne prouve rien non plus.*

### Ce que je retiens, et ce que je ne tranche pas

**Je garde cinq tranches** — c'est ce que dit le texte de l'article 125, et le
fiscaliste l'a lu sur le PDF du CGI 2026.

**Mais je ne peux pas affirmer que les cinq autres sources ont tort.** Cinq
éditeurs qui publient 40 % ne sont pas cinq copieurs : **il peut exister un
texte que je n'ai pas trouvé** — une loi de finances, un décret. **C'est la
première question à poser au praticien**, et la réponse se lit en une ligne.

**Le coût de l'erreur, dans les deux sens :**
- s'il n'y a pas de 40 % et qu'on l'applique → **on surtaxe les hauts salaires
  de 50 000 à 150 000 F par mois** ;
- s'il y a un 40 % et qu'on ne l'applique pas → **on sous-déclare à la DGI**.

**Aucun salarié d'EN-NOUS ne dépasse 1 000 000 F** : l'erreur est **sans effet
aujourd'hui** chez nous. Ce n'est pas une raison de la laisser.

---

## 2. Le plafond CNSS : quatre positions, dont deux incompatibles

| Source | Plafond annoncé |
|---|---|
| **Popay** | **52 000 F/mois** — *(c'est le SMIG, pas un plafond : très probablement une erreur de colonne)* |
| **AUDITIA** (cabinet, juin 2026) | **600 000 F/mois** |
| **SimpliFi** | « 3,6 % du brut, **sans plafond** » |
| **PaieNova** | « **sans plafond fixé** » (code de sécurité sociale, art. 22) |

**Deux sources disent « sans plafond », deux disent « plafonné ».** Ce n'est
pas une nuance : sur un salaire de 900 000 F, la cotisation salariale passe de
**32 400 F** (sans plafond) à **21 600 F** (plafonnée à 600 000 F).

**Ma position actuelle : aucun plafond.** C'est la plus prudente — elle ne
sous-provisionne pas. **Aucun salarié d'EN-NOUS n'atteint 600 000 F**, donc
l'effet est nul aujourd'hui.

---

## 3. Le taux patronal CNSS : 15,4 % ou 17,9 % ?

| Source | Part patronale |
|---|---|
| **AfricaPaieRH** | 15,4 % (6,4 retraite + 9 famille) + 1 à 4 % risques |
| **PaieNova** | 6,4 % + 9 % + « 1 % à 4 % » |
| **Socium** | 3,6 / 6,4 / 9 / 1-4 % |
| **Un consultant Odoo à Cotonou** | **17,9 %** |
| **Popay** | 6,4 % + 9 % + 1-4 % |

**17,9 % = 15,4 % + 2,5 %.** Cela correspond à **15,4 % + 2,5 % de risques
professionnels**. Ce n'est donc pas un désaccord de fond : **c'est un taux de
risques professionnels fixé à la place de l'employeur**, alors que ce taux
dépend de son numéro d'affiliation CNSS (fourchette 1 à 4 %).

**Mon choix : 15,4 % + un taux de risques paramétrable.** Je n'ai pas encore
le taux réel d'EN-NOUS — **c'est une pièce à demander à la CNSS**, et le
fiscaliste l'a signalé aussi.

**Écart sur 6 salariés, ~1,4 M F de masse salariale mensuelle :** entre 1 % et
4 % de risques, **l'écart est de 42 000 F par mois**, soit **504 000 F par an**.

---

## 4. La CNSS salariale est-elle déduite de la base ITS ?

| Source | Position |
|---|---|
| **AfricaPaieRH** | **non déduite** — « brut imposable arrondi au millier inférieur » |
| **PaieNova** | **non déduite** — « selon une lecture littérale du CGI » |
| **Afrotools** | **non déduite** — « employee CNSS is not subtracted from this tax base » |
| **Wasalaire** (projet GitHub) | **non déduite** — `its_base_deduit_cnss = False` |
| **Popay** | **DÉDUITE** — « gross salary − employee CNSS » |
| **SimpliFi** | **DÉDUITE** — « Brut − CNSS = Imposable » |

**Cinq contre deux.** Et les deux qui déduisent sont **les plus visibles sur
Google** (simulateurs grand public).

**C'est grave, et c'est exactement ma question n° 1 au praticien :** deux
simulateurs publics très consultés appliquent une méthode qui, si elle est
fausse, **sous-estime l'impôt de tous leurs utilisateurs** — et si c'est la
nôtre qui est fausse, **nous le surestimons**.

**Mon choix : non déduite** (brut fiscal), comme le fiscaliste.

---

## 5. La redevance ORTB : trois interprétations

| Source | Ce qui est appliqué |
|---|---|
| **AfricaPaieRH / PaieNova / Socium / CCI Bénin** | **1 000 F en mars, 3 000 F en juin** (CGI art. 125-2) |
| **PAIE-BENIN** (GitHub) | **4 000 F en une fois, en avril** |
| **Wasalaire** | redevance ORTB dans le moteur, avec **date d'effet** |

**L'interprétation « 4 000 F en avril » est une erreur de lecture :** elle
additionne les deux retenues (1 000 + 3 000) et les reporte au mois de
déclaration. **Ce n'est pas le texte** — et cela prive le Trésor de 1 000 F en
mars et de 3 000 F en juin, tout en prélevant 4 000 F en avril à des salariés
qui n'ont rien à devoir ce mois-là.

**Mon choix : 1 000 en mars, 3 000 en juin, exonération en juin sous 60 000 F.**

---

## 6. Odoo et ses partenaires : ce qu'il faut en retenir

**Odoo n'a pas de localisation paie pour le Bénin.**

| Fait vérifié | Conséquence |
|---|---|
| La paie est une application **Enterprise** ; pour Community, il faut un module tiers | aucune solution libre officielle |
| Le seul module Bénin trouvé (`hr_bj`) est en **version 12.0 de 2019** | **sept ans**, et une seule version |
| Son éditeur est **Optima ICT (Kenya)**, pas un cabinet béninois | paramétrage générique |
| Odoo documente des localisations paie **par pays** ; le Bénin n'y figure pas | **pas de barème ITS livré** |

**Donc, au Bénin, « Odoo fait la paie » signifie :** un consultant local
paramètre des règles de salaire à la main. **La justesse du calcul dépend
entièrement de ce consultant**, pas d'Odoo.

**Et c'est vérifiable :** un consultant Odoo de Cotonou publie **17,9 %** de
part patronale, quand le CGI et trois autres sources disent **15,4 % + 1 à
4 %**. **Deux cabinets peuvent donc livrer deux paies différentes avec le
même logiciel.**

**Ce que cela nous apprend sur notre propre risque :** notre valeur n'est pas
de calculer — c'est de **dire quelle règle on applique, avec quel texte, à
quelle date**. Un paramétrage Odoo ne laisse aucune trace de cela.

---

## 7. 🔴 Ce que TOUS les concurrents ont et que nous n'avons pas : l'AMO

**Aucune des sources ci-dessus ne l'intègre dans son moteur** — elles la
mentionnent en note de bas de page. Sauf un projet (Wasalaire), qui la date
au **29 octobre 2026**.

**Décret n° 2025-672 du 29 octobre 2025 — Assurance Maladie Obligatoire :**

| Élément | Valeur |
|---|---|
| **Échéance de mise en conformité** | **29 octobre 2026 — dans 5 jours** |
| Affiliation | **tous** les salariés, CDI comme CDD, **sans seuil d'effectif** |
| Part employeur | **au moins 80 %** de la prime du panier de base |
| Part salarié | **au plus 20 %**, retenue à la source |
| Prime adulte | **16 000 F/an** (≈ 1 333 F/mois) |
| Prime enfant | **9 000 F/an** (≈ 750 F/mois) |
| **Amende** | **200 000 F par salarié non affilié** |

**Chiffrage pour EN-NOUS (6 salariés actifs, hypothèse d'adultes seuls) :**

| | Montant |
|---|---|
| Coût employeur (80 %) | **76 800 F/an** |
| Retenue salariés (20 %) | **19 200 F/an** |
| **Risque d'amende si non affilié** | **1 200 000 F** pour 6 salariés · **1 600 000 F** pour 8 |

**L'amende est seize fois le coût de la conformité.**

**Et nous ne sommes pas conformes :** notre modèle béninois ne contient que
**CNSS et VPS**. **Aucune ligne AMO.**

---

## 8. Tableau de synthèse

| Point | En-Check | Odoo (via consultant) | AfricaPaieRH · PaieNova · Socium | Popay · SimpliFi | PAIE-BENIN | Texte |
|---|---|---|---|---|---|---|
| **Barème** | 5 tranches | 5 tranches (paramétré) | **5 tranches** | **6 tranches (40 %)** | **6 tranches** | art. 125 |
| **Plafond CNSS** | aucun | 600 000 (doc) | sans plafond | 52 000 / sans plafond | — | **non tranché** |
| **Patronal CNSS** | 15,4 % + RP | **17,9 %** | 15,4 % + 1-4 % | 15,4 % + 1-4 % | 15,4 % + 1-4 % | 15,4 % |
| **Base ITS** | **brut** | brut | **brut** | **brut − CNSS** | brut | 122 + 125 |
| **ORTB** | mars/juin | — | **mars/juin** | mars/juin | **4 000 en avril** | art. 125-2 |
| **Arrondis** | millier inf. + dizaine | non documenté | **millier inf. + dizaine** | non documenté | non documenté | art. 514 |
| **AMO** | ❌ **absent** | ❌ absent | ❌ absent | ❌ absent | ❌ absent | **décret 2025-672** |

---

## 9. Ce que j'en tire pour la suite

**Trois choses que nos concurrents nous enseignent :**

**1. L'erreur à 40 % est répandue, et donc crédible.** Je ne peux plus dire
« c'est une invention de nos données ». **Cinq éditeurs la publient.** Cela ne
la rend pas juste — mais cela impose de la traiter comme **une question
sérieuse**, pas comme un bug évident.

**2. Nos concurrents ne sont pas d'accord entre eux sur les trois quarts des
points.** Un client qui change de logiciel change de montants, **sans que la
loi ait bougé**. La question « quel texte, à quelle date » est donc **notre
vrai produit**, pas seulement notre obligation interne.

**3. L'AMO est l'angle mort de tout le marché.** Personne ne l'a dans son
moteur. **L'échéance est dans cinq jours.** C'est à la fois **notre plus gros
risque** et **la première chose qu'un client nous demandera**.

**Ce que je propose de faire, dans cet ordre :**

| # | Action | Urgence |
|---|---|---|
| 1 | **AMO dans le moteur** — décret 2025-672, 80/20, prime par adulte et par enfant | **5 jours** |
| 2 | Taux de risques professionnels **paramétrable par entreprise** | avant la prochaine paie |
| 3 | Tranche à 40 % : **question n° 1 au praticien**, avec les cinq sources | bloquant pour la recette |
| 4 | Plafond CNSS : **question à la CNSS** (document d'affiliation) | avant une embauche de cadre |

---

*Fin du document.*
