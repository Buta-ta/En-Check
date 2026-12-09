# Registre des écarts de paie — EN-NOUS

**Décision du fondateur : l'écart est assumé par l'employeur.**
Le net versé aux salariés ne bouge pas ; l'entreprise paie l'impôt dû en plus.

Ce registre est un **document de preuve**, pas un rapport. En contrôle, il
répond à une seule question : *« vous aviez un écart — l'aviez-vous vu,
chiffré et arbitré ? »* Sans lui, la réponse est non, même si tout le reste
est juste.

Les montants ci-dessous sont ceux **mesurés en base et recalculés par le
moteur** (`TaxationService.calculateIncomeTax`, configuration Bénin), pas des
estimations. Ils sont rejouables : `src/services/__tests__/recalculEnNous.test.js`.

---

## 1. Ce qui s'est passé

EN-NOUS est une société **béninoise** (Cotonou, XOF). Des bulletins ont été
calculés avec des règles qui ne sont pas celles du Bénin :

| période | ce qui a été appliqué | cause |
|---|---|---|
| mars 2026 | **aucune règle** : ni CNSS, ni impôt | configuration incomplète |
| avril 2026 | barème **maison à une seule tranche de 50 %**, abattement de 10 % | l'entreprise était paramétrée « CMR » (Cameroun) |
| octobre 2026 | barème béninois **correct** (5 tranches), mais **abattement de 20 %** | règles héritées, le Bénin n'en prévoit aucun |

Le cas d'octobre est le plus instructif : la mise en page était juste et la
règle inventée. Un barème correct ne suffit pas.

---

## 2. Les lignes du registre

### Ligne 1 — Avril 2026, BIYOKILA

| | |
|---|---|
| **Bulletin d'origine** | `FP-202604-0001`, remis le 15/04/2026 |
| **Brut** | 264 791 F |
| **Impôt retenu** | 16 806 F |
| **Impôt dû (barème Bénin)** | **26 660 F** |
| **Écart** | **9 854 F** |
| **Assiette** | 264 000 F (arrondi au millier, `arrondi_base_multiple`) |
| **Base légale** | barème progressif béninois : 0 % / 10 % / 15 % / 19 % / 30 % |
| **Décision** | assumé par l'employeur |
| **Acte** | rectification `FP-202604-0003`, bulletin d'origine **non modifié** |
| **Prise en charge** | 9 854 F |
| **Net du salarié** | 241 985 F — **inchangé** |

### Ligne 2 — Octobre 2026, BIYOKILA

| | |
|---|---|
| **Bulletin d'origine** | `FP-202610-0002`, remis le 28/11/2026 |
| **Brut** | 310 433 F |
| **Impôt retenu** | 24 487 F |
| **Impôt dû** | **35 400 F** |
| **Écart** | **10 913 F** |
| **Assiette** | 310 000 F |
| **Décision** | assumé par l'employeur |
| **Acte** | rectification `FP-202610-0003` |
| **Prise en charge** | 10 913 F |
| **Net du salarié** | 272 529 F — **inchangé** |

### Ligne 3 — Avril 2026, BAYLE

**Aucun écart sur l'impôt.** Brut 53 533 F, assiette 53 000 F, sous les
60 000 F de la première tranche à 0 %. Le bulletin retenait 0 F : c'était
juste — mais par accident, puisqu'il appliquait un autre barème. Aucun acte
demandé. Consigné ici parce qu'une absence d'écart vérifiée vaut une preuve.

**Total assumé : 20 767 F.**

---

## 3. Ce qui n'est PAS réglé par ce registre

Trois points restent ouverts. Les passer sous silence serait la pire façon
de tenir un registre.

### a) Les cotisations d'avril sont fausses

Elles portaient sur une base de **15 000 F** (3 000 F retenus), alors que le
Bénin demande **3,6 % du brut**, soit 9 532 F. Sous-retention : **6 532 F**
pour le salarié. Ce n'est pas une dette envers le salarié mais envers la
**CNSS** : elle se règle par une déclaration, pas par un bulletin. Aucun acte
n'a été pris sur ce point.

### b) Mars 2026 n'a jamais été émis

Trois bulletins, `sent_at` nul, aucun numéro — pourtant `status = 'sent'`.
L'application affichait un envoi qui n'a pas eu lieu. Deux d'entre eux sont
déjà à la corbeille depuis le 22/03. Celui de BAYLE reste vivant avec 0 F :
c'est un brouillon, pas un document.

**À vérifier de votre côté** : ces personnes ont-elles été payées en mars ?
Si oui, sans bulletin valable, le problème devient social et non fiscal.

### c) La qualification fiscale de la prise en charge

Une prise en charge d'impôt par l'employeur est, dans la plupart des droits,
un **avantage imposable** — donc un revenu pour le salarié. Si c'est le cas
au Bénin, ces 20 767 F sont eux-mêmes à déclarer, et le calcul boucle.

**Je n'ai pas tranché ce point.** Il relève d'un juriste béninois, et
l'inventer serait refaire à la main l'erreur qu'on vient de corriger dans le
moteur.

---

## 4. Ce que le système garantit désormais

| garantie | où elle vit |
|---|---|
| Un bulletin remis **ne peut plus être écrasé** | migration `rectification_bulletins` |
| Toute modification d'un bulletin est **archivée avant coup** | `employee_payslips_archive` |
| Une rectification ne peut pas **mentir sur son original** | déclencheur `encheck_rectification_coherente` |
| Aucune prise en charge **sans motif** | déclencheur `encheck_prise_en_charge_motivee` |
| L'addition d'un bulletin « assumé » **tombe juste** | `lib/priseEnCharge.js`, testé |
| Le salarié voit **un seul bulletin par période** | `lib/bulletinsAVoir.js`, testé |
| Chaque bulletin porte **la version de règle utilisée** | `details.taxation.config_utilisee` |

---

## 5. Ce qui manque encore pour être complet

- **Les règles datées ne sont pas branchées** (travail ④). Le moteur lit
  toujours la configuration *actuelle*, pas celle de la période. Les
  recalculs ci-dessus utilisent donc les règles de **décembre 2026**, pas
  celles d'avril. C'est acceptable ici — le barème béninois n'a pas changé —
  mais ce n'est pas démontré.
- **Les 22 versions pays portent toutes `effective_date = 1970-01-01`**.
  Tant que ce n'est pas daté, « quelle version appliquiez-vous en avril ? »
  n'a pas de réponse vérifiable.
- **10 pays n'ont aucun barème** : CF, CV, FR, GN, GQ, ML, NE, NG, TD, TG.

---

## Signature

| | |
|---|---|
| Décision prise par | ______________________ |
| Date | ______________________ |
| « L'écart est assumé par l'employeur » | ☐ confirmé |
| Total assumé sur 2026 | **20 767 F** |

*Registre établi le 10 décembre 2026, à partir de mesures en base
(projet `cxggndvhwdolbtyezjde`, société `586d6be9…`). Les rectifications
`FP-202604-0003` et `FP-202610-0003` portent le motif complet dans leur
champ `rectification_reason` et dans `employee_payslips_archive`.*
