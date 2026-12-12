# Round 190 — R3, R4, R5, R6 : le contrat, vérifié

> **Ce qui a été livré.** Quatre rouges, un seul fil : le produit doit pouvoir
> dire ce qu'il ne sait pas. Chacun de ces lots a trouvé soit un contrôle qui
> existait et que **rien n'appelait**, soit une donnée que **rien ne créait**.
>
> **Ce qui n'a pas été fait, et volontairement :** aucun taux de majoration des
> heures complémentaires n'est calculé. Aucun contrat type n'est généré. Aucune
> capture d'écran n'a pu être produite (Playwright indisponible dans la
> sandbox) — dette déclarée, pas oubli.

---

## 1. R5 — un temps partiel n'a pas le seuil de 40 h

### Le défaut, tel qu'il était

Le produit appliquait le seuil des heures supplémentaires — 40 h par semaine,
loi 98-004 art. 142 — **à tout le monde**. Un salarié dont le contrat prévoit
20 h et qui en travaille 30 ne produit alors **aucune** heure supplémentaire :
il produit **10 heures complémentaires**. L'ancien code les comptait comme du
temps normal, ou les ignorait.

### Ce que dit le droit

| Texte | Ce qu'il fixe |
|---|---|
| Loi 2017-05, art. 14 | le temps partiel est inférieur **d'au moins un cinquième** à la durée légale (32 h et moins) |
| Arrêté n° 469/MFPTRA/DC/SGM/DGT/DNT/SRT du 31/12/2004, art. 5 | les heures complémentaires sont **plafonnées au dixième** de la durée du contrat ; elles ne peuvent **pas atteindre** la durée légale ; le refus n'est pas une faute |
| Aucun texte national lu | **ne fixe le taux de majoration** des heures complémentaires — il relève de la convention collective de branche |

### Ce qui a été codé

| Objet | Rôle |
|---|---|
| `decompteHebdomadaire.tranchesContractuelles` | sépare normales / complémentaires / supplémentaires selon la durée du contrat |
| `hoursCalculator` | lit `employee_payroll_profiles`, remonte la durée dans `constat_legal` |
| `constatHeuresComplementaires` | regroupe par salarié, trie par gravité (mur avant plafond) |
| `ConstatHeuresComplementaires.jsx` | l'encadré de l'écran des heures supplémentaires |
| `contratTravail.heuresHebdomadairesDepuisMensuel` | la conversion mensuel → hebdo, **qui était recopiée quatre fois** |

### Comportements prouvés (17 + 11 tests)

- 20 h de contrat, 30 h travaillées → 20 normales + **10 complémentaires** + 0 sup ;
- 42 h pour 20 h de contrat → 20 + 20 + **2 supplémentaires** (le cas que l'ancien code ratait) ;
- 50 h → complémentaires plafonnées à 20, **jamais au-delà du mur** ;
- le plafond **suit le contrat** : 20 h → 2 h ; 30 h → 3 h ;
- `null`, `0`, `NaN`, `''` → `contratManquant`, 0 complémentaire — **jamais un temps plein supposé** ;
- **39 h n'est pas un temps partiel** (le seuil est au cinquième, pas à la durée légale).

### 🔴 La ligne rouge tenue

**Aucun taux n'est inventé.** Les 10 % et 25 % sont français (L3123-29) et
n'ont rien à faire ici. L'écran écrit : « Le produit ne calcule aucun montant
pour ces heures. »

---

## 2. R4 — vérifier le contrat saisi, pas générer un document

### Le défaut

`controlerContrat` existait depuis R1 : il savait confronter un CDD sans terme,
un essai hors limite, un temps partiel. **Aucune page ne l'appelait.** La fiche
salarié affichait le type, la date de fin, la classification — et ne vérifiait
rien.

### Ce qui a été codé

`VerificationContrat.jsx` : la saisie confrontée à la fiche pays, article cité,
champ fautif nommé. La fiche enregistre enfin l'essai (`essai_jours`,
`essai_renouvele`), sans quoi le contrôle n'avait aucune donnée réelle.

### ⚠️ Ce que l'écran refuse de dire

> « Aucun point relevé sur les champs saisis. **Ce n'est pas une attestation de
> conformité du contrat** : le produit ne lit pas le document signé, il ne
> vérifie que les données de cette fiche. »

Un écran qui aurait affiché « contrat conforme » aurait menti deux fois : sur le
document (il ne l'a pas lu) et sur les clauses (il ne les connaît pas).

---

## 3. R3 — la page Contrat unique

### Le défaut

Le contrat d'un salarié était éclaté sur **trois écrans** : le type et les dates
dans la fiche salarié, les heures et la rémunération dans Rémunérations, l'essai
**nulle part**. Aucun ne disait si l'ensemble tenait debout face à la loi.

### Ce qui a été codé

`/contrat/:id` réunit les trois sources et rend un constat. Elle **n'écrit
rien** : chaque correction renvoie à l'écran qui possède la donnée.

### Deux trous mis au jour, corrigés dans le même lot

| Trou | Constat | Correction |
|---|---|---|
| **L'essai n'existait pas en base** | la fiche écrit `essai_jours` depuis R4, mais **aucune migration ne créait la colonne**. En production, l'enregistrement d'une fiche aurait échoué sur `column "essai_jours" does not exist` — au pire endroit possible | migration `20261216090000_essai_contrat_colonnes.sql`, bornée 0–365 j, éprouvée dans un vrai Postgres (PGlite), rejouée deux fois |
| **Deux vocabulaires qui ne se parlaient pas** | la fiche enregistre `cadre / agent_maitrise / employe / ouvrier / stagiaire` ; la CCT raisonne en `occasionnel / execution / maitrise`. Aucun code ne faisait le pont | `categorieEssaiDepuisClassification` — pont explicite, qui **refuse d'inventer** une catégorie pour un stagiaire |

Sans le second, **tout contrôle d'essai lancé depuis un vrai salarié tombait sur
« catégorie non renseignée »** (`conforme: null`) et ne vérifiait donc rien,
pour tout le monde. Un contrôle qui ne s'exécute jamais n'est pas un contrôle.

---

## 4. R6 — un CDD qui finit, un essai qui s'achève

### Le défaut

`echeanceCDD` existait depuis R1, **sans appelant**. Un terme de CDD et une fin
d'essai sont des décisions à prendre ; elles passaient sans bruit.

### Ce qui a été codé

`echeancesContrat` rend chaque échéance avec son état **en mots** :

| État | Sens | Ce qu'il déclenche |
|---|---|---|
| `passee` | l'échéance a eu lieu | une décision n'a peut-être pas été prise |
| `proche` | 30 jours ou moins | c'est maintenant qu'on décide |
| `a_venir` | plus de 30 jours | rien à faire aujourd'hui, mais on sait quand |
| `inconnue` | la donnée manque | **une saisie**, pas une décision |

> ⚠️ `inconnue` n'est **jamais** rangée avec `a_venir`. « Loin » et « inconnu »
> ne se ressemblent que de loin.

### Support tranché : **les deux**

La question restait ouverte entre une page, la fiche 360, ou les deux. Les deux,
parce qu'elles répondent à deux questions différentes :

- la **carte de la fiche 360** répond à « ce salarié » ;
- **`/contrats`** répond à « qui, dans l'entreprise, arrive au terme ? » — un
  employeur qui gère vingt CDD n'ouvre pas vingt fiches.

### ⚠️ Trois silences qui ne veulent pas dire la même chose

| Valeur | Sens | Ce qu'on affiche |
|---|---|---|
| `null` | pas encore calculé | **rien** — pas de « aucune échéance » avant d'avoir regardé |
| `[]` | calculé, vraiment rien | une phrase le dit |
| des lignes | — | la plus urgente d'abord |

Aucun ordre n'est donné : la carte donne la date, pas la consigne.

---

## 5. Preuves

| Porte | Résultat |
|---|---|
| Suite complète | **411 fichiers / 5 816 tests verts** (5 737 avant ce lot) |
| Build | vert |
| Migration R4 | rejouée dans PGlite, y compris **deux fois de suite** |
| Charte `--strict` | aucun FAIL imputable à ce lot ; C1/C9/C10 restent en écart sur 182/106/320 fichiers **préexistants** |
| Valeurs en dur | aucun fichier ajouté ne porte de couleur, d'ombre ou de rayon en dur |
| Captures 1440 px | **non produites** — `playwright install` rend « Download failure, code=1 » dans cette sandbox. Dette déclarée dans les deux fiches de page |

---

## 6. Ce qui reste, et qu'il ne faut pas croire fait

1. **Le taux des heures complémentaires** doit devenir un **paramètre
   d'entreprise** avec les garde-fous de R1 : valeur + date d'effet + source +
   motif obligatoires, refusé sans source. Le module `sourceFondeRegle` existe ;
   le champ n'est pas encore posé.
2. **Le branchement du socle juridique (R1/R2) aux calculs.** La page
   Socle juridique enregistre et prouve ; elle ne change aucun bulletin. C'est
   écrit à l'écran, et c'est toujours vrai.
3. **Les captures** des pages Contrat et Socle juridique.
4. **La `FicheEmployeModal` ne porte pas `contract_hours_per_month`** : la durée
   se saisit dans Rémunérations. La page Contrat l'affiche, mais l'employeur qui
   corrige un temps partiel doit changer d'écran — et la page le dit.
