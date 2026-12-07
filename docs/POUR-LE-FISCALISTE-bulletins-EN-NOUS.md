# Paie Bénin — dossier à faire vérifier

*Document préparé le 24 octobre 2026. Copiable tel quel.*

---

Le logiciel En-Check calcule la paie d'une entreprise béninoise. Je dois faire vérifier
**quatre points de droit** et **un point de calcul**. Je ne demande pas une prestation
complète : uniquement de confirmer ou corriger ce qui suit, en indiquant le texte exact
(article, loi, décret) et la date du texte.

---

## 1. Barème de l'Impôt sur les Traitements et Salaires (ITS)

**Ce que j'ai appliqué :**

| Tranche mensuelle | Taux |
|---|---|
| 0 à 60 000 FCFA | 0 % |
| 60 001 à 150 000 FCFA | 10 % |
| 150 001 à 250 000 FCFA | 15 % |
| 250 001 à 500 000 FCFA | 19 % |
| au-delà de 500 000 FCFA | 30 % |

**Ma référence :** CGI béninois article 125, loi n° 2021-15 du 23 décembre 2021,
en vigueur depuis le 1er janvier 2022.

**Questions :**

1. **Le barème ci-dessus est-il exact au 24 octobre 2026 ?** Les lois de finances
   2023, 2024, 2025 et 2026 l'ont-elles modifié ?
2. **Confirmez-vous qu'il n'existe pas de sixième tranche à 40 %** au-delà de
   1 000 000 FCFA ? *(J'ai trouvé une telle tranche dans une source, et je l'ai
   considérée comme erronée. Je veux une confirmation formelle.)*
3. **Le barème est-il bien MENSUEL** et non annuel ? *(Certaines sources parlent
   d'un barème annuel pour d'autres pays de la zone.)*

---

## 2. Base imposable : la CNSS salariale est-elle déductible ?

**C'est le point le plus incertain de tout ce dossier, et celui qui change les montants.**

J'ai lu deux positions contradictoires :

- **Position A — la CNSS salariale n'est PAS déductible.** Le revenu imposable est
  le brut, sans abattement. Article 122 du CGI, qui inclut « les montants bruts des
  traitements, émoluments, salaires ». Le Bénin aurait supprimé tout abattement pour
  frais professionnels et charges de famille depuis la réforme de 2022.
- **Position B — la CNSS salariale EST déductible.** La CNSS (3,6 % de la part
  salariale) viendrait en déduction de la base avant application du barème.

**Ce que j'ai mis dans le logiciel :** position B (CNSS déductible) — parce que
c'est le paramétrage historique de l'entreprise, hérité d'un autre pays, et je ne
voulais pas le changer sans avis.

**Ce que cela change concrètement** sur les cinq bulletins concernés :

| Période | Salaire brut | ITS si CNSS NON déductible | ITS si CNSS déductible | Écart |
|---|---|---|---|---|
| mars 2026 | 239 674 | 22 451 | 21 157 | **1 294** |
| avril 2026 | 264 791 | 26 810 | 24 999 | **1 811** |
| octobre 2026 | 310 433 | 35 482 | 33 359 | **2 123** |
| mars 2026 | 35 032 | 0 | 0 | 0 |
| avril 2026 | 53 533 | 0 | 0 | 0 |

**Questions :**

4. **La cotisation CNSS salariale (3,6 %) se déduit-elle de la base imposable à
   l'ITS ?** Merci de citer l'article.
5. **La redevance ORTB** (1 000 FCFA en mars, 3 000 FCFA en juin) **est-elle une
   retenue sur le salarié ou une charge de l'employeur ?** Et s'agit-il du mois de
   **paiement** ou du mois de **travail** ?
6. **Existe-t-il d'autres retenues obligatoires** que je devrais intégrer et que je
   ne connais pas ? *(Je n'ai codé que la CNSS salariale et l'ITS. Je n'ai rien
   prévu pour l'assurance maladie obligatoire — décret n° 2025-672. Est-elle due,
   et sur quelle base ?)*

---

## 3. Cotisations sociales : taux et assiette

**Ce que j'ai appliqué :**

| Cotisation | Part salariale | Part patronale |
|---|---|---|
| **CNSS** (vieillesse + prestations familiales + risques professionnels) | **3,6 %** | **15,4 %** |
| **VPS** (versement patronal sur salaires) | 0 % | **4 %** |

**Assiette appliquée :** le salaire brut, **sans plafond**.

**Questions :**

7. **Confirmez-vous le plafond mensuel de l'assiette CNSS à 600 000 FCFA
   par salarié ?** *(Une source officieuse l'indique comme maintenu pour 2025 ;
   d'autres disent que la part salariale est sans plafond. Ces deux affirmations
   sont incompatibles, je ne sais pas laquelle retenir.)*
8. **Le taux de risques professionnels est-il forfaitaire à 1,5 %**, ou dépend-il du
   numéro employeur CNSS (fourchette 1 % à 4 %) ? **Si c'est le second cas, comment
   le paramétrer par entreprise ?**
9. **L'assiette CNSS inclut-elle les heures supplémentaires et les primes ?**
   *(Le code de sécurité sociale parle de « l'ensemble des rémunérations ».)*
10. **L'entreprise En-Nous (société de services numériques, Cotonou) est-elle
    exonérée de VPS ?** L'article 147 du CGI prévoit une exonération pour les
    entreprises nouvelles et pour les startups numériques labellisées réalisant
    moins de 100 000 000 FCFA de chiffre d'affaires. **Si oui, sur quelle période
    et à partir de quelle date ?**

---

## 4. Une régularisation de huit mois

**Situation.** L'entreprise En-Nous (8 salariés, Bénin) a émis **neuf bulletins**
entre mars et octobre 2026. Ces bulletins ont été calculés avec **la fiscalité d'un
autre pays** (Congo) : cotisations congolaises (PVID, CAMU, FOND_CONS, ACPE), barème
congolais, abattement de 20 % et quotient familial — trois mécanismes qui n'existent
pas au Bénin.

**Ce que j'ai calculé comme étant dû, en fiscalité béninoise :**

| Période | Salarié | Brut | CNSS 3,6 % | ITS | Total dû | Retenu | Écart |
|---|---|---|---|---|---|---|---|
| mars | BIYOKILA | 239 674 | 8 628 | 22 451 | 31 079 | **0** | **+31 079** |
| mars | lula | 35 032 | 1 261 | 0 | 1 261 | **0** | **+1 261** |
| avril | BIYOKILA | 264 791 | 9 532 | 26 810 | 36 342 | 19 806 | **+16 536** |
| avril | BAYLE | 53 533 | 1 927 | 0 | 1 927 | 3 000 | **−1 073** |
| octobre | BIYOKILA | 310 433 | 11 176 | 35 482 | 46 658 | 36 904 | **+9 754** |

**Total retenu en moins sur les salariés : 57 557 FCFA**
*(quatre salariés ont payé trop peu ; un a payé 1 073 F de trop).*

**Côté employeur** (CNSS 15,4 % + VPS 4 % = 19,4 %) : **134 429 FCFA** non
provisionnés, dont **46 497 FCFA au titre du seul mois de mars, où rien n'a été
calculé**.

*(Ces montants sont calculés avec la position B du point 2 — CNSS déductible.
Avec la position A, l'ITS augmente de 1 294 + 1 811 + 2 123 = 5 228 FCFA.)*

**Questions :**

11. **Que dit la loi sur la régularisation d'un bulletin erroné déjà remis au
    salarié ?** Faut-il émettre un **bulletin rectificatif**, ou corriger l'original ?
    Existe-t-il un délai au-delà duquel la régularisation n'est plus possible ?
12. **Un trop-perçu peut-il être retenu sur le salaire suivant ?** Le code du travail
    béninois plafonne-t-il les retenues sur salaire, et dans quelle limite ?
13. **Un trop-versé au salarié peut-il être récupéré**, et comment ?
14. **Les déclarations CNSS et DGI de mars à octobre 2026 sont-elles concernées ?**
    Faut-il déposer des déclarations rectificatives, et sous quel délai ?
    **Y a-t-il un risque de pénalité ou de majoration de retard ?**
15. **Les heures supplémentaires** ont été calculées avec +15 % et +20 %.
    **Ces taux sont-ils corrects au Bénin ?** *(Je n'ai pas trouvé de texte
    clair : +12 % de 41 à 48 heures puis +30 % au-delà, ou +35 % ? Les sources
    se contredisent.)* **Et la base de calcul est-elle le salaire horaire réel
    ou un forfait fondé sur un diviseur mensuel ?**

---

## 5. Ce que je ne demande pas

Je ne demande pas une validation de l'ensemble du logiciel. **Je demande uniquement
de confirmer ou corriger les quinze points ci-dessus**, et d'indiquer pour chacun le
texte applicable et sa date.

**Deux précisions de ma part, pour que vous sachiez ce que vous relisez :**

- **Je ne suis pas certain de la position 2.** C'est précisément pourquoi je vous
  la soumets.
- **Un barème à six tranches (40 % au-delà de 1 000 000 F) figurait dans mes
  données.** Je l'ai retiré parce que quatre sources concordent sur cinq tranches.
  **Si vous confirmez qu'il existe, dites-le : je l'ai supprimé.**

---

*Fin du document.*
