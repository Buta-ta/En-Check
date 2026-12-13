# DETTE CNSS — AVRIL 2026, EN-NOUS

**Ce que c'est.** Les cotisations sociales d'avril 2026 ont été retenues sur une
base de **15 000 F** au taux de **20 %**, alors que le modèle béninois dit
**3,6 %** sur **le salaire brut entier**, sans plafond.

**Ce que ça a produit.** 3 000 F retenus au lieu de 9 532 F. L'employeur a
donc versé **6 532 F de moins que dû** à la CNSS pour ce seul salarié.

**Ce que ce n'est pas.** Ce n'est pas une erreur de barème fiscal. L'impôt sur
le revenu d'avril est un sujet distinct, traité dans
`REGISTRE-ecarts-paie-en-nous.md`. Ici il s'agit de la **déclaration sociale**.

---

## Les chiffres, tels qu'ils sortent de la base

| | valeur |
|---|---|
| Brut d'avril (BIYOKILA) | 264 791 F |
| Base de cotisation retenue | 15 000 F *(plafonnée)* |
| Taux salarial retenu | 20 % |
| Cotisation salariale retenue | **3 000 F** |
| Taux du modèle béninois | 3,6 % |
| Cotisation salariale due | **9 532 F** |
| **Sous-retenue** | **6 532 F** |
| Part patronale retenue (30 %) | 4 500 F |
| Part patronale due (15,4 %) | **40 778 F** |
| **Sous-versement patronal** | **36 278 F** |
| **Total dû à la CNSS en plus** | **42 810 F** *(avril, un salarié)* |

> Les 40 778 F et 36 278 F sont calculés sur le brut entier, conformément au
> modèle béninois (`max_base: null` — pas de plafond). Si le fondateur confirme
> qu'un plafond légal s'applique, le chiffre change : c'est le premier point à
> trancher.

## D'où venait le 15 000 F

Ce n'est pas une règle béninoise. C'est une **ligne de brouillon restée en
place** : plafond 15 000 F, taux 20/30 %, sur un salaire de 264 791 F. Aucune
législation ne produit ces trois nombres ensemble.

La ligne existe toujours, active, dans `enterprise_payroll_contributions`.
Elle a depuis été remplacée par le modèle béninois (3,6 % / 15,4 %) — vérifié
en base le 24/10/2026 — mais **rien n'empêche de la recréer à l'identique**.

## Ce qui reste ouvert — et qui n'est pas de mon ressort

1. **Qu'a-t-on déclaré à la CNSS pour avril ?** La base ne le sait pas. Si la
   déclaration a porté les 3 000 F, il y a une **régularisation à faire** ; si
   elle a porté 9 532 F, c'est le salarié qui a payé plus que retenu, et le
   problème est ailleurs. **Seul le fondateur peut répondre.**

2. **Un plafond légal s'applique-t-il ?** Le modèle actuel dit non
   (`max_base: null`). La loi béninoise a pu changer. À vérifier avec un
   comptable avant de régulariser.

3. **Mai à septembre 2026.** La même configuration était en place. Personne
   n'a pointé sur ces mois (0 pointage mesuré), donc il n'y a probablement
   **pas de bulletin à corriger** — mais c'est une absence de preuve, pas une
   preuve d'absence.

## Ce que le code fait maintenant

- Un bulletin calculé avec un barème d'un **autre pays** que l'entreprise est
  **refusé à l'envoi** (`PayrollIncoherent`), sans dérogation possible.
  Ce contrôle aurait arrêté avril avant remise.
- La revue des règles (`encheck_config_pays_a_la_date`) répond désormais
  « quelle version s'appliquait en avril ».

## Ce que le code ne fait pas

Il ne corrige pas les cotisations d'avril. **Un bulletin remis ne se modifie
pas : il se rectifie**, et une rectification de cotisations n'a de sens que
lorsqu'on sait ce qui a été déclaré. Tant que le point 1 est ouvert, agir
serait deviner.
