# LES BULLETINS D'EN-NOUS CALCULÉS EN DROIT CAMEROUNAIS

**Mesure du 9 décembre 2026** · entreprise EN-NOUS (`586d6be9-2ed9-4a4e-a9e3-d7e465a1a5df`)
· projet Supabase `cxggndvhwdolbtyezjde` · table `employee_payslips`

---

## 0. CORRECTION DU 9 DÉCEMBRE 2026 — LE PAYS ÉTAIT LE CONGO, PAS LE CAMEROUN

La première version de ce document attribuait au **Cameroun** les seuils
51 250 / 125 000 / 291 666,67 / 416 666,67, l'abattement de 20 % et les six
cotisations (PVID, PF, AT_MP, CAMU, FOND_CONS, ACPE). **C'était faux.**

Ce sont ceux du **Congo-Brazzaville** (`country_code = 'CG'`) :

| | Barème | Abattement | Minimum de perception | Charges déductibles | Cotisations |
|---|---|---|---|---|---|
| **Bénin** | 0–60 000 … 500 000+ (0/10/15/19/30 %) | aucun | aucun | `[]` | 2 (CNSS, VPS) |
| **Congo** | **0–51 250 … 416 666,67+ (0/10/15/20/30 %)** | **20 %** | **1 200 F/an** | **`["PVID"]`** | **6** (PVID, PF, AT_MP, CAMU, FOND_CONS, ACPE) |
| **Cameroun** | 0–166 666,67 … 416 666,75+ (10/15/25/35 %) | 30 % | aucun | `["cnps_employee"]` | 4 |

Le bulletin d'octobre ne contenait **aucun** élément camerounais. Il contenait la
configuration du Congo, recopiée le 8 octobre dans l'entreprise, sous un nom de
pays (`BEN`) qui ne correspondait plus.

Le mot « camerounais » reste dans le titre de ce document et dans le nom du test
témoin pour ne pas casser les liens existants et pour garder la trace de l'erreur.
**Partout où l'on veut être exact, il faut lire « congolais ».**

---

## 1. Le relevé, bulletin par bulletin

On m'a demandé de traiter « 4 bulletins sur 9 calculés en règles camerounaises ».
Le décompte était faux, et l'attribution aussi. Voici le relevé complet.

| # | Salarié | Mois | `countryCode` du bulletin | Ce qui a réellement servi | Brut | Impôt | Net | Verdict |
|---|---------|------|---------------------------|---------------------------|------|-------|-----|---------|
| 0a | ENN-0002 | 2026-03 | — | aucune config figée | 0 | 0 | 0 | **supprimé** (`is_deleted`) |
| 0b | ENN-0003 | 2026-03 | — | aucune config figée | 0 | 0 | 0 | **supprimé** (`is_deleted`) |
| 1 | ENN-0001 | 2026-03 | *(pas de taxation)* | — | 0 | 0 | 0 | vide |
| 2 | ENN-0001 | 2026-04 | `CMR` | barème **douteux** : 1 seule tranche 200 000–300 000 à **50 %**, abattement **10 %**, cotisation maison « Social employé » | 53 533 | 0 | 48 533 | **calculé à l'aveugle** |
| 3 | ENN-0002 | 2026-04 | `CMR` | même barème 50 %, abattement 10 % | 264 791 | 16 806 | 241 985 | **faux** |
| 4 | ENN-0001 | 2026-10 | `BEN` | barème et cotisations **congolais**, abattement **20 %** | 0 | 0 | 0 | vide (règles quand même CG) |
| 5 | ENN-0002 | 2026-10 | `BEN` | barème et cotisations **congolais**, abattement 20 % | 310 433 | 24 487 | 272 529 | **faux** |
| 6 | ENN-0005 | 2026-10 | `COG` | barème congolais + PVID | 0 | 0 | 0 | vide |
| 7 | ENN-0006 | 2026-10 | `COG` | barème congolais + PVID | 0 | 0 | 0 | vide |

**Les faits, en clair :**

- Le nom du pays affiché dans le bulletin est **`BEN`** (ou `CMR`, ou `COG`). Il ne prouve
  rien : dans le même enregistrement, `taxBrackets` contient les seuils **congolais**
  (51 250 / 125 000 / 291 666,67 / 416 666,67) et `calculationRules` l'abattement **congolais**
  de 20 %. **Le nom ment sur ce qui a servi.**
- **Deux bulletins seulement portent des montants** : ENN-0002 d'avril et ENN-0002 d'octobre.
  Les cinq autres sortent à zéro (salariés sans rémunération, ou retenue).
- **Un seul bulletin (octobre) est calculé avec un barème complet et plausible** — le barème
  congolais. Avril ne l'est pas : il n'avait **qu'une seule tranche**, à 50 %, entre
  200 000 et 300 000 F. Selon à qui on la compare, elle donne 16 806 F ou 3 000 F.
  On ne peut pas dire de ce bulletin ce qu'il « aurait dû » porter : sa règle d'origine
  n'existe plus.
- Octobre portait en réalité **toute** la configuration congolaise : barème, abattement 20 %,
  `minimum_perception_annuel: 1200`, `charges_deductibles: ["PVID"]` et les **six** cotisations.
  Rien n'en appartenait au Bénin.

**Correction du décompte :** ce n'est pas « 4 bulletins sur 9 en règles camerounaises ».
La table compte **7 lignes** (dont **2 supprimées**), sur **3 périodes** — et non 9 bulletins.
C'est **un bulletin avec des montants, calculé en droit congolais** (ENN-0002, octobre),
**un bulletin avec des montants calculé sur un barème à une seule tranche** (ENN-0002, avril),
et **cinq lignes vides** (dont 2 supprimées) qui portent malgré tout des règles étrangères.

---

## 2. La contre-épreuve — sans elle, les chiffres ne valent rien

Avant de dire « voilà ce que le Bénin aurait donné », il faut prouver qu'on sait reproduire
**ce qui est en base**. J'ai rejoué le moteur du code (`TaxationService`) avec la config
enregistrée dans le bulletin d'octobre :

| | Cotisation salariale | Base imposable | Impôt | Net |
|---|---|---|---|---|
| **Reproduit par le moteur** | 12 417 | 238 413 | 24 487 | 273 529 |
| **Stocké dans le bulletin** | 12 417 | 238 413 | 24 487 | **272 529** |

Impôt et base : **identiques au franc**. C'est la preuve que le moteur se comporte comme
le bulletin, et donc que les calculs de la section 3 sont comparables.

Le net diffère de **1 000 F**, et ce n'est pas une erreur de calcul : le bulletin porte en
plus une ligne `fixed_deduction` « Retenue fixe » de **1 000 F**, `source: "profile"`
(donc saisie sur le profil du salarié, pas produite par le calcul). Le calcul est juste ;
c'est une retenue volontaire qui explique tout l'écart.

> Deux détails de config m'ont fait échouer d'abord, et il faut les retenir :
> le bulletin d'octobre **n'arrondissait pas l'impôt** (pas d'`arrondi_impot_multiple`
> dans son instantané) et il portait le **minimum de perception** de 1 200 F/an, soit
> 100 F/mois, hérité du Congo. Sans eux : 24 390 F au lieu de 24 487 F.

---

## 3. Ce que le Bénin aurait donné, sur le même salarié, le même brut

ENN-0002, octobre 2026, brut **310 433 F**, même bulletin, deux droits.

| | Congo (ce qui a été appliqué) | Bénin (ce qui aurait dû l'être) | Écart |
|---|---|---|---|
| Cotisation salariale | PVID 4 % → **12 417** | CNSS 3,6 % → **11 176** | −1 241 |
| Cotisations patronales | 84 842 (PVID 8 %, PF 10,03 %, AT 2,25 %, CAMU 4,55 %, FOND_CONS 2 %, ACPE 0,5 % — les six du **Congo**) | 60 224 (CNSS 15,4 % = 47 807 + VPS 4 % = 12 417) | **−24 618** |
| Charges déductibles | `["PVID"]` → rien ne se déduit | `[]` → rien ne se déduit | 0 |
| Abattement | 20 % → **47 683** | aucun → **0** | −47 683 |
| Base imposable | **238 413** | **310 000** (arrondi au millier inférieur) | +71 587 |
| Impôt | **24 487** | **35 400** | **+10 913** |
| Net à payer | **272 529** | **262 857** | **−9 672** |

**Bilan :** le bulletin d'octobre a **sous-prélevé 10 913 F d'impôt** et **payé 9 672 F de trop**
au salarié. Sur un an, au même brut : **≈ 131 000 F d'impôt en moins** et **≈ 116 000 F de
net en trop**.

**Le coût patronal, lui, baisse** : 84 842 F de cotisations congolaises contre 60 224 F de
cotisations béninoises, soit **24 618 F de moins par mois** (≈ 295 000 F/an). Le salarié a
été payé trop, l'employeur a cotisé trop — dans deux systèmes différents, et les deux
erreurs ne se compensent pas.

**Ce qui n'est PAS en jeu :** la base imposable béninoise (D1, décision du round 105) —
brut fiscal sans déduction de la CNSS. Elle est appliquée ici telle quelle. Le simulateur
donnait déjà 35 400 F pour ce brut ; c'est le **bulletin** qui ne l'a pas suivi.

---

## 4. Les autres bulletins

| Bulletin | Ce qu'il faut en faire |
|---|---|
| ENN-0002, **octobre** | Le seul vrai cas. Sous-prélevé de 10 913 F. Voir la décision §5. |
| ENN-0002, **avril** | Barème à une seule tranche (50 % entre 200 000 et 300 000 F), abattement 10 %. **La règle d'origine n'existe plus** : on ne peut pas reconstituer ce qu'il aurait dû porter, donc on ne peut pas le corriger — seulement le signaler. |
| ENN-0001, avril | Même barème improbable ; l'impôt sort à 0 parce que le brut (53 533 F) tombe sous la tranche. Rien à recalculer, tout à signaler. |
| Les 5 lignes à **0 F** (dont 2 supprimées) | Aucun montant en jeu. Leur défaut est **de forme** : ils affichent `BEN`/`COG` avec des règles congolaises. À documenter, pas à recalculer. |

⚠️ **Le cas d'avril est le plus instructif.** On ne peut pas « corriger » un bulletin dont
la règle de calcul a disparu de la configuration. C'est exactement l'argument en faveur de
l'instantané de config dans chaque bulletin (déjà en place) : sans lui, on ne saurait même
pas *comment* il a été calculé.

---

## 5. Décision : un écarts documenté, pas un recalcul

**Rectificatif ou écart documenté ?** → **écart documenté**, avec rectificatif *à la main*
pour le seul bulletin qui porte de l'argent.

Trois raisons, dans l'ordre de poids :

1. **Un bulletin remis ne se recalcule pas.** Les sept bulletins sont `status = "sent"`, et
   aucun n'a été ouvert par le salarié (`viewed_by_employee = false`). On ne réécrit pas un
   document déjà transmis ; on produit un document *rectificatif* qui le référence. La table
   le prévoit déjà : `is_rectification`, `original_payslip_id`, `rectification_reason`,
   `version`.
2. **Le logiciel ne connaît plus la règle d'avril.** Recalculer un bulletin avec la config
   d'aujourd'hui produirait un chiffre qui n'a jamais été vrai : ce serait remplacer une
   erreur par une autre, plus discrète. Un écart documenté dit la vérité ; un recalcul
   silencieux la fabrique.
3. **C'est l'entreprise qui remet les bulletins, pas moi** (règle permanente). Je produis le
   chiffre et sa preuve ; la remise et sa date lui appartiennent.

**Ce que je ne fais pas :** aucune écriture en base. Pas de `UPDATE` sur `employee_payslips`,
pas de rectificatif créé par moi, pas de config modifiée. Le §6 dit quoi faire ; c'est
l'entreprise qui l'exécute.

---

## 6. Ce qu'il faut faire, concrètement

**① Réparer la cause, pas seulement la conséquence.** Les bulletins d'octobre ont été
calculés avec le barème et les cotisations du **Congo** alors que l'entreprise est au
**Bénin**. Tant que ce n'est pas corrigé, **le prochain bulletin sera faux de la même façon**
— et cette fois, le simulateur d'a1/a2 dira la vérité sans que la paie la suive.

→ Dans « Configuration fiscale », remplacer barème et cotisations par ceux du Bénin
(le pays les propose : 0/10/15/19/30 %, CNSS 3,6/15,4, VPS 4 %). Le barème à 5 tranches
sans 40 % et la base sans déduction CNSS sont les règles voulues.

**② Émettre un rectificatif** pour ENN-0002 / octobre 2026 seulement :

- impôt : **24 487 → 35 400 F** (+10 913 F à retenir)
- cotisation salariale : 12 417 → 11 176 F (−1 241 F)
- net : 272 529 → 262 857 F (−9 672 F)
- motif à porter dans `rectification_reason` : « barème et cotisations congolais appliqués
  à une entreprise béninoise ; recalculé selon le barème béninois (0/10/15/19/30 %) et la
  base brute fiscale sans abattement ».
- `original_payslip_id` = identifiant du bulletin d'octobre ; `version` = 2.

**③ Ne pas toucher aux six autres.** Avril : on ne sait pas ce qu'il aurait dû dire.
Les cinq bulletins à 0 : aucun montant en jeu. On les documente (§1) et on s'arrête là.

**④ Payer la différence, ou la récupérer.** 10 913 F d'impôt en moins, c'est une dette
envers la DGI que l'entreprise régularise ; 9 672 F de net en trop, c'est une somme à
récupérer **avec l'accord écrit du salarié** (on ne retire pas d'office). Le double point
de vue — dette fiscale et créance salariale — n'est pas symétrique : la première est
certaine, la seconde dépend de l'accord.

---

## 7. Ce que ce dossier a appris sur le logiciel

Le défaut n'est pas « des règles congolaises se sont glissées au Bénin ». Le défaut est
que **le bulletin affiche `countryCode: "BEN"` et calcule en droit congolais sans que
rien ne le signale** : ni avertissement, ni blocage, ni « à vérifier ». Un utilisateur qui
ouvre ce bulletin lit « Bénin » et n'a aucun moyen de voir que le barème est étranger.

Le drapeau `impot_a_verifier` existait bien dans les bulletins d'octobre (`true`) — mais il
dit « ce pays n'a pas été vérifié », pas « **ce barème n'est pas celui de ce pays** ». Ce
sont deux contrôles différents, et le second n'existe nulle part.

→ Piste pour un prochain travail (non traité ici) : comparer, à la remise, le `countryCode`
du bulletin aux seuils du barème réellement enregistré, et refuser la remise en cas
d'incohérence. C'est une garde, pas un calcul.

---

## 8. Reproduire ce dossier

- Relevé : `employee_payslips` (colonnes `details->'taxation'`, `gross_salary`, `income_tax`,
  `employee_contributions`, `net_salary`, `total_deductions`, `status`, `viewed_by_employee`).
- Contre-épreuve : `services/taxationService.js`, fonctions `calculateSocialContributions`,
  `calculateTaxableIncome`, `calculateIncomeTax`, avec la config telle qu'enregistrée.
- Barème Bénin : `countries_payroll_config` où `country_code = 'BJ'` (`default_tax_brackets`,
  `default_contributions`, `calculation_rules`).
