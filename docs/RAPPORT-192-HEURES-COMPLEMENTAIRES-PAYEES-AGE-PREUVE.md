# RAPPORT 192 — Les heures complémentaires payées, et l'âge de la preuve

**Branche** `arena/723c0479-en-check` · **PR** #563 · **Date** 2026-10-24

---

## Ce qui était demandé

Deux lignes du rapport 191, reprises telles quelles par le fondateur :

1. « Le taux dans le **montant payé** — lu et affiché, pas encore recalculé en paie » ;
2. « **R7 — âge de la preuve** — non commencé ».

Elles se répondent : brancher un taux dans la paie sans brancher l'âge de sa
source, c'est introduire un chiffre dont personne ne peut dire depuis quand.

---

## 1. Le taux entre dans le montant payé

### Le défaut, tel qu'il était

Le round 191 avait rendu le taux **saisissable**, **gardé en base**, **lu** et
**affiché**. Il ne changeait pas un franc. Pire : la paie ne connaissait même
pas les heures complémentaires.

`getEmployeeEnCheckData` ne calculait jamais la durée contractuelle — elle
n'était donc jamais transmise à `tranchesContractuelles`. Les heures
complémentaires n'existaient que dans **le constat de l'écran**, jamais dans le
calcul qui écrit de l'argent.

### Le piège qui a failli être refait

L'endroit naturel pour ajouter le paiement était le bloc des heures
supplémentaires — il est déjà là, il paie déjà des majorations. Mais il est
gardé par `totalOvertimeAllMinutes > 0`.

Un temps partiel à 20 h qui travaille 25 h **n'a aucune heure supplémentaire** :
il ne dépasse pas 40 h. Branchées dans ce bloc, ses heures complémentaires
n'auraient été payées **pour personne** — c'est-à-dire, précisément, pour la
population que la loi protège (arrêté 469, art. 5).

Le bloc a donc été placé **hors** de cette condition.

### Ce qui a été codé

| Objet | Rôle |
|---|---|
| `src/lib/valorisationHeuresComplementaires.js` | pur : heures × taux horaire × (1 + majoration) — ou rien |
| `verifierTauxPayable` | rejoue la recevabilité de la preuve au moment de payer, pas seulement à la saisie |
| `getEmployeeEnCheckData` | calcule désormais les semaines contractuelles et porte `heuresComplementaires` |
| `buildPayrollSlip` | écrit la ligne d'EARNING, ou n'écrit rien |
| `FichesPaie.jsx` | transmet la durée contractuelle (mensuelle → hebdomadaire) et le taux du lot |
| `recalculEntreprisesBjn.js` | **le même** calcul : un recalcul ne doit pas payer autrement que la paie |

### Les trois états, qui ne se confondent pas

| État | Ce que ça veut dire | Ce qu'il faut faire |
|---|---|---|
| `payable: false, raison: 'aucun_taux'` | rien n'est fixé | saisir un taux |
| `payable: false, raison: 'taux_a_verifier'` | un taux existe, sa preuve ne le fonde pas | relire le texte |
| `payable: false, raison: 'taux_horaire_inconnu'` | le salaire n'est pas renseigné | compléter le profil |
| `payable: true` | le montant, avec sa source et son article | rien |

**Un taux à 0 % n'est pas une absence de taux.** Une convention peut ne prévoir
aucune majoration : l'heure vaut alors le taux horaire plein. Rendre zéro
paierait un temps de travail à rien.

**`Number('') === 0`.** Une valeur vide passerait pour « 0 % ». Le module teste
`null` / `''` avant toute conversion — la leçon du round 191, rejouée ici.

### Ce qui n'est pas versé quand ça ne doit pas l'être

Aucun taux, source non lue, article qui ne nomme aucun article, décision
d'entreprise sans motif, taux hors bornes : **aucune ligne de bulletin**. Pas
une ligne à zéro franc — un bulletin qui affiche « 0 F » laisse croire qu'on a
regardé et conclu zéro.

Mais le bulletin **porte quand même le fait** dans `heures_complementaires` :
les heures, la raison, le motif. Le silence n'est pas une réponse.

---

## 2. R7 — l'âge de la preuve, jusque dans le calcul

### Ce qui existait

`ageDeLaPreuve(jours)` savait écrire « non revérifiée depuis 1 an et 2 mois ».
Il servait à **un seul endroit** : l'écran du socle, pour un super-administrateur.
Un employeur ne l'a jamais vu.

### Ce que le branchement du round 191 a changé

Une valeur du socle entre maintenant dans le barème qui calcule la paie. Ce
chiffre a un âge — et cet âge n'accompagnait pas le calcul.

### Ce qui a été codé

| Objet | Rôle |
|---|---|
| `src/lib/fraicheurDeLaPreuve.js` | trois tons : `frais`, `ancien` (> 365 j), `inconnu` — et un quatrième, `aucune`, quand il n'y a rien à dater |
| `baremeSocleBranche` | porte `fraicheur` et `fraicheurTexte` avec chaque barème |
| `baremeDuSocle` | garde `lu_le` (il était lu dans le `select` puis **jeté**) et l'agrège |
| `valorisationHeuresComplementaires` | porte `fraicheurPreuve` avec le montant |
| `payrollService` | le bulletin porte `fraicheur_preuve` |
| `HeuresSupplementaires.jsx` | affiche l'âge sous le barème |
| `TauxHeuresComplementaires.jsx` | demande la **date de lecture** — sans elle, chaque bulletin dira « âge inconnu » |

### 🔴 Ce que R7 ne fait PAS

**Il ne retire aucune règle.** Une source lue en 2019 continue de fonder le
montant. Le droit ne périme pas au bout de douze mois, et retirer une règle
parce qu'elle est vieille remplacerait un droit par une politique de
maintenance.

Le produit **compte, nomme, et dit** — et il paie. C'est la règle de la maison.

### Les deux confusions que le module refuse

| Confusion | Ce qu'elle produirait |
|---|---|
| `null` traité comme `0` jour | une source jamais datée passerait pour « relue ce matin » |
| `inconnu` traité comme `frais` | « 3 sources sur 4 relues » affiché comme un barème vérifié |

Dans les deux cas, c'est une **ignorance transformée en preuve** — le défaut que
le round 189 avait déjà payé une fois.

---

## 3. Un test de poids qui a fait son travail

Deux tests gardaient `FichesPaie.jsx` sous **2 000 lignes** : « au-delà, la
logique doit sortir dans un composant ». Mes ajouts l'ont poussée à 2 019.

J'aurais pu compacter des commentaires. J'ai déplacé la lecture dans
`contexteHeuresComplementaires()` — c'est de la logique, pas de la mise en forme.
La page est redescendue à 1 998.

Un garde-fou qui casse n'est pas toujours un obstacle. Celui-ci avait raison.

---

## 4. Ce qui n'est pas fait

| Point | État |
|---|---|
| **Une période à cheval sur deux taux** | Le taux est lu à la **fin** de la période. Un taux entré en vigueur le 20 s'applique à tout le mois. C'est signalé (`partiel`), pas découpé — découper sans le dire produirait deux lignes inexplicables. |
| **L'écran du constat ne montre pas encore l'âge du taux** | Il est dans le bulletin (`fraicheur_preuve`) et dans le barème ; le constat affiche les heures, pas encore la fraîcheur. |
| **R2 → R7 de l'audit algorithmique** | L'audit `AUDIT-ALGORITHMES-ET-ANTICIPATION.md` nomme un R7 différent (insight prescriptif). Les deux listes de recommandations ne portent pas la même numérotation ; celle suivie ici est celle des rapports 189-192. |

---

## 5. Les chiffres

```
Suite complète : 425 fichiers / 6 033 tests — tous verts
Référence avant ce round : 421 fichiers / 5 956 tests
Build : OK (vite build)
```

| Fichier de test ajouté | Tests |
|---|---|
| `valorisationHeuresComplementaires.test.js` | 29 |
| `fraicheurDeLaPreuve.test.js` | 21 |
| `heuresComplementairesDansLaPaie.test.js` | 14 |
| `ligneHeuresComplementairesBulletin.test.js` | 9 |
| `socleBrancheAuBareme.test.jsx` (complété : R7) | +4 |
| `TauxHeuresComplementaires.test.jsx` (complété) | 16 |

---

## 6. Un exemple, pour vérifier qu'on parle de la même chose

Awa, temps partiel à **20 h/semaine**, contrat 86,67 h/mois, salaire
**259 995 F**, convention qui fixe **10 %** (art. 66, lue le 01/09/2026).
Elle travaille **25 h** dans la semaine.

| | Avant | Après |
|---|---|---|
| Heures supplémentaires | 0 (elle ne dépasse pas 40 h) | 0 |
| Heures complémentaires | **comptées à l'écran** | **comptées et payées** |
| Montant | — | 5 × (259 995 / 173,33) × 1,10 = **8 250 F** |
| Preuve au bulletin | — | `art. 66`, convention lue il y a 1 mois |

Si le taux n'existe pas : la ligne **n'apparaît pas**, et le bulletin porte
`raison: 'aucun_taux'`, `heures: 5`. L'argent n'est pas versé ; le fait ne
disparaît pas.

---

> Le produit compte, cite l'article et dit son ignorance ; il n'invente ni taux
> ni conformité, et ne donne jamais d'ordre au nom de la loi.

Ce round n'a inventé aucun taux. Il a payé ceux qui étaient fondés, refusé les
autres, et daté chaque preuve qui entre dans un bulletin.
