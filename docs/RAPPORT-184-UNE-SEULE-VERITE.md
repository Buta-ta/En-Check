# Rapport 184 — une seule vérité pour la journée travaillée

**Date** : 24 octobre 2026
**Branche** : `arena/a41175df-en-check`, depuis `a6149ec` (main après PR #552)
**Périmètre** : entreprises enregistrées au Bénin dans En-Check
**Objet** : les trois chantiers demandés par le fondateur — « Enchaîne ces 3 travaux. »

---

## 1. Le constat, en une ligne

Le même salarié, le même jour, le même produit, **quatre calculs** — et c'est
la paie, la seule qui écrit de l'argent, qui se trompait.

Cas réel relevé sur les données de production d'En-Nous.
Hippo BIYOKILA, **10/12/2026** :

| | |
|---|---|
| Entrée | 06:51:27.972 UTC — soit **07:51** heure du Bénin |
| Sortie | 23:44:13.611 UTC — soit **00:44** heure du Bénin, le lendemain civil |
| Durée réelle | 60 766 s = **16 h 52 min 46 s** |

Ce que chaque écran en faisait :

| Écran | Règle appliquée | Résultat |
|---|---|---|
| Page Pointages | seuils lus en base (20 h) | 16 h 53 ✓ |
| Page Heures sup | borne propre (18 h) | 16 h 53 ✓ |
| **Paie / bulletins** | **« <= 16 » codé en dur** | **0 min** ✗ |
| **Rapports** | **copie du calcul de la paie** | **0 min** ✗ |

Un salarié qui pointe 16 h 53 sortait avec un bulletin à zéro pour la journée.

---

## 2. Chantier 1 — la paie lit les seuils de pointage

**Ce qui existait déjà et n'était pas lu.** En-Nous avait posé en base, le
16/10, un réglage motivé noir sur blanc :

```
appariement_heures = 20
« gardes réelles au-delà de 16 h (sortie après minuit).
  Cas déclencheur : ENN-0002 — 15/10 08:54:39 → 16/10 01:14 = 16 h 19. »
```

La page Pointages lisait ce réglage. La paie, non : elle appelait
`calculateWorkedMinutesByDay` **sans aucun seuil**, donc avec le défaut de 16 h.

**Correction.** `loadPayrollSourceData` charge `chargerSeuilsPointage(enterpriseId)`
et rend `seuilsPointage` ; `getEmployeeEnCheckData` le transmet à
`calculateWorkedMinutesByDay`. Deux appelants alimentés :
`FichesPaie.jsx:583` et `recalculEntreprisesBjn.js:111`.

**Garde.** Un échec de lecture des seuils ne bloque pas la paie : on retombe
sur les valeurs par défaut. Refuser d'établir un bulletin parce qu'une table de
réglages est indisponible serait pire que le défaut qu'on corrige.

**Résultat** : la journée du 10/12 passe de **0 min** à **1013 min** au
bulletin — le chiffre affiché par la page Pointages.

---

## 3. Chantier 2 — le refus devient un calcul marqué

**Avant.** Horaires personnalisés incomplets (`use_custom_hours = true` avec
`custom_start_time` / `custom_end_time` **null**) : la durée contractuelle
tombait à **zéro seconde**. Tout le temps pointé devenait « heures
supplémentaires ». Un taux de 100 % appliqué à une journée entière.

C'est exactement l'état d'Hippo en base.

**Décision du fondateur (round 184).** On ne refuse plus de calculer. On
applique le **seuil de l'entreprise** (`daily_threshold`, 8 h) et **on marque
la provenance**.

| Situation | Durée contractuelle | Code |
|---|---|---|
| Horaires perso incomplets | 8 h (seuil entreprise) | `seuil_entreprise_planning_incomplet` |
| Idem, ≥ 6 h réellement pointées | 8 h | `seuil_entreprise_journee_entiere` |
| Plage horaire incohérente (fin ≤ début) | 8 h | `plage_invalide` |
| Planning complet | planning | *(aucune marque — zéro bruit)* |

`resolution.seuilAppliqueHeures = 8` est porté jusqu'à l'écran, qui affiche
« Seuil de 8 h appliqué — motif » au lieu d'un refus muet.

**Le seuil ZÉRO silencieux reste interdit.** C'était le défaut d'origine.

**Effet sur le cas Hippo (17 h pointées, seuil 8 h)** :
2 h normales + 7 h majorées — et non plus 17 h majorées.

---

## 4. Chantier 3 — un seul module de résolution de journée

**Le module** : `src/services/minuteJournee.js`

- `seuilAppariementHeures(seuils)` — lit `seuils.appariementHeures`, retombe sur
  `SEUILS_PAR_DEFAUT` (16 h) si absent, **refuse** les valeurs absurdes
  (0, négatif, texte) plutôt que de les appliquer.
- `minutesTravailleesParJour({ attendances, employeeId, seuils, jourSeulement })`
  — fenêtre de lecture J-1 → J+1 14:00 UTC, reprise < 8 h après la dernière
  sortie, appariement ≤ seuil, entrée non refermée = 0.

**Les quatre appelants, désormais branchés :**

| Endroit | Avant | Après |
|---|---|---|
| Paie (`payrollService`) | boucle recopiée, `<= 16` | appel du module |
| Rapports (`Rapports.jsx`) | copie conforme, `<= 16` | appel du module + seuils chargés en base |
| Heures sup salarié (`EmployeeHeures.jsx`) | boucle recopiée, `<= 16` | appel du module + seuils chargés en base |
| Pointages | seuils en base | inchangé (déjà juste) |

**La dette était écrite dans le code**, au-dessus de la copie de `Rapports.jsx` :

> « ceci est une COPIE conforme de `PayrollService.calculateWorkedMinutesByDay`.
> Deux copies = deux endroits à corriger ensemble […] À arbitrer séparément. »

Elle est arbitrée : le doublon est **supprimé**, pas seulement signalé.

**Ce que le module ne fait pas, volontairement.** Il ne remplace pas
`resoudrePointagesJournee` (`hoursCalculator.js`), qui reste le moteur complet :
garde de nuit, auto-clôture, pauses, estimations, anti-rebond. Le module traite
le cas simple — une entrée, une sortie — celui de la paie et des rapports.

---

## 5. Tests

| Fichier | Tests | Objet |
|---|---|---|
| `minuteJournee.test.js` | **17/17** | le module + vérification par lecture du source que les 4 écrans l'appellent et qu'aucun ne garde `diffHours <= 16` |
| `paieLitSeuilsPointage.test.js` | **7/7** | 10/12 = 0 min (défaut) vs 1013 min (seuils 20 h) ; entrée sans sortie = 0 ; pas de double comptage |
| `horairesIncompletsRefus.test.js` | **10/10** | seuil 8 h résolu ; 17 h → 2 h + 7 h ; `plage_invalide` ; planning complet → aucune marque |
| **Suite complète** | **5 261 / 0** | 373 fichiers (5 236 avant le round) |

Les tests de branchement lisent le texte source : `@testing-library/react`
n'existe pas dans ce dépôt, et un test unitaire du module passerait même si les
quatre écrans gardaient leur copie. Ce qu'il faut prouver ici, c'est la
**disparition de la copie**.


### Un défaut trouvé PAR le branchement, et corrigé

En branchant `EmployeeHeures.jsx` sur le module, un test existant est devenu
rouge : l'écran affichait **3 lignes** au lieu de 2.

La 3ᵉ était le **1er novembre** — un jour fantôme, sans un seul badge, affiché
« 0h00 / 8h00 prévu ». Cause : la fenêtre de lecture du 01/11 (J-1 → J+1 14:00
UTC) ramenait l'entrée du 02/11 ; la ligne était poussée parce qu'un badge
avait été *vu dans la fenêtre*, pas parce que du travail avait été fait.

L'ancien code masquait ce défaut par accident : il calculait lui-même sa
fenêtre et n'y trouvait rien. En passant au module partagé, la fenêtre est
devenue la même pour tous — et le défaut est apparu.

Garde ajoutée : `if (totalSeconds <= 0) continue`. Un jour férié réellement
pointé garde ses minutes ; un jour sans minute n'existe pas.

**Lint** : aucune régression. A/B par `git stash` sur les fichiers touchés —
`Rapports.jsx` 8 problèmes avant / 8 après, `EmployeeHeures.jsx` 2 / 2,
`payrollService.js` 3 / 3, `OvertimeDashboard.jsx` 2 / 2, `featureService.js` 1 / 1.
Les erreurs restantes sont **préexistantes** et documentées comme telles.

**Build** : production OK.

---

## 6. Ce qui n'est pas fait, et qui reste ouvert

- **`overtimePresentation.js`** garde `APPARIEMENT_MAX_H = 18`, une borne
  d'affichage pour la page Heures sup. Elle ne produit plus de divergence sur
  la paie, mais elle n'est pas le seuil de l'entreprise. À aligner un jour —
  ce n'est pas un bug tant qu'elle ne change aucun montant.
- **`hoursCalculator.js`** a sa propre notion d'appariement dans
  `resoudrePointagesJournee`. Le module partagé n'y est pas branché : le moteur
  complet a des besoins (pauses, estimations, clusters) que le module simple
  n'a pas. Divergence possible sur les cas complexes — à documenter ou à
  fusionner, pas à improviser.
- **Recalcul des bulletins déjà remis** : le branchement est fait, le
  déclencheur applicatif existe (round 180), mais **aucun recalcul n'a été
  lancé en production** dans ce round.

---

## 7. Sources

- Décision de décompte : **hebdomadaire** (24/10/2026), voir rapports 178-181.
- Réglages de pointage : `encheck_reglages_pointage`, entreprise En-Nous,
  `appariement_heures = 20` (posé le 16/10/2026).
- Données de pointage : `attendances`, En-Nous, 09-11/12/2026, lues en
  lecture seule.
- Doctrine « on invente, on marque, on n'encaisse pas » : arbitrage n°1 §4.1.
