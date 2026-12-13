# Le détail par jour — 130 mots au lieu de 351

Capture du **13/12/2026**. Deux images, une seule idée : **un fait, un endroit.**

| Fichier | Ce qu'il montre |
| --- | --- |
| `apres.png` | La liste après : une bande de semaine, puis une ligne par jour avec ses quatre chiffres et ses deux signes. |
| `balance-du-10-12.png` | Ce que le signe ⚖️ du 10/12 ouvre : la règle de l'article 146, ses textes, et ce qu'ils ne disent pas. |

## Le défaut, mesuré

Sur les cinq journées collées par le responsable (07, 08, 09, 10 et 11/12), la
page écrivait **351 mots**. **244 (70 %) étaient deux phrases recopiées à
l'identique sur chaque jour** :

- « Semaine du 07/12 au 13/12 · 66 h 46 travaillées — semaine incomplète :
  5 jours chargés sur 7. » (27 mots × 5) → parle de la **semaine** ;
- « Seuil de 8 h appliqué — Horaires personnalisés incomplets : … » (34 mots
  × 5) → parle de l'**entreprise**, pas du jour.

## Le principe retenu

| Fait | Où il s'écrit |
| --- | --- |
| la semaine (total, incomplétude, n/7) | la bande, **une fois** |
| les horaires personnalisés manquants | le panneau ⏱️ du jour, sous « À corriger », avec les champs à renseigner |
| le calcul d'une journée | l'horloge ⏱️ de **sa** ligne |
| la règle de droit | la balance ⚖️, **seulement** quand une règle est en jeu |

Résultat : **130 mots** (bande 21 + lignes 109), soit **221 mots en moins
(63 %)**. Aucune phrase n'est supprimée : chacune a déménagé derrière un signe.

## Deux signes, deux panneaux

Ce que la capture `balance-du-10-12.png` a servi à corriger : les deux boutons
d'une ligne ouvraient d'abord la **même** fenêtre. Un bouton qui annonce « la
règle de droit appliquée au 10/12 » et qui ouvre une explication de calcul sans
un seul texte de loi promet autre chose que ce qu'il donne.

- ⏱️ `vue="calcul"` — d'où viennent les quatre chiffres. **Sans sources** : le
  repli « seuil de l'entreprise à défaut de planning » est une décision du
  produit, pas une mécanique prévue par la loi.
- ⚖️ `vue="droit"` — ce que la loi dit de cette journée-là, avec les textes du
  domaine `temps_travail`, **parce que c'est lui qui porte le plafond**
  (art. 146). Le domaine `heures_supplementaires` porte les majorations, pas le
  plafond : le citer ici serait à côté.

Ce que la loi ne dit pas est écrit : l'article 146 s'ouvre par « sauf
dérogations fixées par arrêté ». Aucun de ces arrêtés n'a été lu, et le panneau
le dit plutôt que de présenter le plafond comme infranchissable.

## Ce qui reste en clair, jamais derrière un signe

**« Plafond dépassé »**. La charte (C7) interdit de porter un état par la seule
couleur, et un pictogramme ne dit pas qu'une journée est hors cadre légal. Le
mot reste dans la ligne ; la balance explique pourquoi.

## Défauts vus sur la capture et corrigés dans la même passe

1. La bande écrivait `07/12/2026`, la ligne du dessous `2026-12-07` (champ ISO
   affiché tel quel). La ligne passe par `jourCourt()`.
2. Le titre des textes composait « les textes **de du** Bénin »
   (`PanneauDroit.jsx`). Corrigé, et un test le garde.
3. Les deux titres de panneau disaient la date en ISO ; ils redisent maintenant
   la ligne d'où ils s'ouvrent (`10/12/2026`).

## Les tests

- `src/services/__tests__/ecranCumulSemaine.test.jsx` — 7 tests : bande une
  seule fois avec 42 h 27, bornes et incomplétude, phrase non recopiée, quatre
  `.lj` avec `dl` + signe, dates au format français, une seule balance, et
  **⏱️ / ⚖️ ouvrent deux panneaux différents**.
- `src/services/__tests__/plafondBranche.test.js` — le constat de dépassement
  remonte bien jusqu'à l'écran (tableau → ligne → modale).
- `src/services/__tests__/marqueurDroit.test.jsx` — le titre des textes ne
  bégaie plus la préposition.
