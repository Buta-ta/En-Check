# Rapport 177 — Chantiers 2 & 3 et moteur de recalcul

**Date** : 24 octobre 2026 · **Commit** : `70fd1da` · **Suite** : 351 fichiers / 5057 tests / 0 échec

---

## Chantier 3 — Le guide des heures supplémentaires dit d'où vient son barème

**Avant** : `OvertimeDashboard` affichait « 25 % / 50 % » comme s'il s'agissait de la loi, pour toutes les entreprises, quel que soit leur pays.

**Après** : le guide lit `country_code` de l'entreprise et affiche le barème du pays — seuil 40 h, 41ᵉ-48ᵉ heure à 12 %, au-delà 35 % — avec l'article. Sans fiche pays, il écrit : *« les valeurs par défaut du produit, pas un taux légal »*.

> ⚠️ Cette dernière phrase est le point important. Un défaut d'usine présenté comme un taux légal est un mensonge par omission : l'entreprise croit respecter la loi alors qu'elle applique un réglage.

## Chantier 2 — Les congés confrontés au plancher

| | Produit (défaut) | Art. 158 | Écart |
|---|---|---|---|
| Par mois | 1,75 j | 2 j ouvrables | — |
| Par an | **21 j** | **24 j** | **−3 j / salarié** |

`confronterCongesAuPlancher` rend trois états : `INFRACTION`, `PLANCHER`, `FAVORABLE` (au-dessus du plancher = légal). Il **distingue le défaut produit** de la faute de l'entreprise et **nomme l'article**.

`Planning.jsx` chargeait déjà `enterprises` en `select('*')` mais n'en gardait que l'heure d'auto-close : une entreprise béninoise voyait ses journées calculées sans que la durée légale de 40 h ni le plafond de 12 h soient seulement chargés.

## Recalcul de la paie — ce qui est fait, ce qui reste

### Ce que le fondateur a demandé
« Un recalcul des bulletins pour toutes nos entreprises répertoriées au Bénin, effet immédiat, même pour les anciennes fiches de paie. »

### Ce qui a été construit : `recalculPays.js`

C'est un module de **périmètre et d'écart**. Il n'écrit rien.

| Garde-fou | Ce qu'il empêche |
|---|---|
| Périmètre strict | `BJ` ne ramasse ni `CG`, ni `BJF`, ni un pays vide. Un `includes('BJ')` aurait attrapé `BJF`. |
| Écart au franc | Un écart de 0,004 FCFA est un flottant, pas un écart. Sinon : des milliers de rectifications pour rien. |
| Baisses triées en premier | Un humain doit voir la baisse avant de faire défiler 200 hausses. |
| Baisse non confirmée = **sautée** | Le salarié a déjà reçu l'argent. La rectification ne part pas sans décision explicite — et le rapport dit combien ont été laissées. |
| Écriture déléguée | `rectifierBulletin` refuse déjà : original introuvable, bulletin déjà remplacé, rectification d'une rectification, motif vide. Un second chemin d'écriture dupliquerait ces gardes — et la copie serait celle qui en manquerait une. |

### « Effet immédiat » : ce que ça veut dire exactement

Un bulletin remis est un document : son numéro, sa date d'envoi et le PDF que le salarié possède pointent dessus. On ne l'écrase pas.

- l'original garde sa ligne, son numéro, sa date d'envoi ;
- il est marqué `est_vivant = false` (la période se libère) ;
- la rectification s'ajoute **à côté**, `is_rectification = true`.

« Immédiat » = la rectification existe tout de suite. Ce n'est pas un délai, c'est une trace.

### ⚠️ Ce qui n'est PAS encore branché

**`payrollService.js` ligne 956 paie toujours au jour.** Tant que `constat_legal` n'est pas consommé par la paie, un recalcul massif reproduirait les mêmes montants.

L'ordre est donc : **brancher `constat_legal` dans la paie, PUIS** lancer le recalcul. L'inverse produirait des rectifications à zéro franc.

### Un défaut trouvé par les tests

`appliquerRecalcul` lisait `l.sens`, que `classerLot` ajoute — mais `preparerRecalcul` rend les lignes **brutes**, sans ce champ. Un appelant passant `preparerRecalcul().lignes` directement obtenait `sens === undefined`, donc **aucune baisse n'était bloquée**. Le test l'a attrapé ; le sens est désormais recalculé localement quand il manque.

---

## État du dépôt

| | |
|---|---|
| Tête | `70fd1da` |
| Branche | `arena/c90b9158-en-check` (poussée) |
| Suite | 351 fichiers / 5057 tests / 0 échec |
| Couverture BJ | 12/13 règles (bloquant : `retenue_sur_salaire`) |
