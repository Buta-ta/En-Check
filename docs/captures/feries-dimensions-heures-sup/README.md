# Réduction du bloc Fériés — référence Heures supplémentaires

Le fondateur a demandé de conserver ce bloc mais de le mettre à la taille de
celui d’Heures supplémentaires. Référence vérifiée dans le code puis rendue :
`EnTeteBento`, classe `.eb-cadre`. Aucune modification de ce composant ni de sa
page. Aucun changement d’information, de droits ou de service de jours fériés.

## Ajustement

- Largeur identique : 92,2 % de la colonne de page, maximum 1400 px ; 96 % sous
  640 px. Un support local neutralise les gouttières du registre seulement pour
  ce bloc, afin de comparer les mêmes largeurs disponibles.
- Sceau 72 → 48 px, lisière 24 → 18 px sur ordinateur (12 px mobile inchangé).
- Espacements intérieurs réduits ; titre et informations restent sur un rang
  jusqu’à 900 px au lieu de passer sur deux dès 1250 px.
- Hauteur minimale de référence 187 px, **pas de hauteur fixe** : un nom long
  ou un téléphone peut agrandir le cadre sans couper/masquer les informations.
- Tissu sur les quatre côtés, double feutre, icônes, informations et lien vers
  la fiche pays conservés. Aucun changement de typographie des valeurs.

## Mesures navigateur (même largeur disponible pour les deux composants)

| Fenêtre | Fériés avant (L × H) | Fériés après | Heures sup |
|---|---|---|---|
| 1440, clair/sombre | 1376 × 267,30 | 1327,67 × 187 | 1327,67 × 187 |
| 1024 | 960 × 363,30 | 944,13 × 187 | 944,13 × 187 |
| 390 | 366 × 387,67 | 374,39 × 307,67 | 374,39 × 282,02 |
| 320 | 296 × 407,67 | 307,19 × 325,67 | 307,19 × 285,02 |

Mobile : largeur identique et hauteur réduite, mais pas forcée à celle d’un
composant au contenu différent. Avec un nom d’entreprise très long, le cadre
atteint 269 px à 1440 au lieu de 353 px auparavant, sans texte coupé.

Mesures machine : `before.json`, `after.json`. Captures du bloc en clair/sombre,
1024, 390, 320 et avec nom long. Montage isolé des **deux vrais composants**,
CSS global et CSS de leurs pages ; données fictives, pas de session connectée.
L’ouverture du lien est testée via son callback ; les tests de page vérifient le
dialogue réel. Pas de validation de production ou de déploiement.

## Vérifications

- 82 tests verts / 5 fichiers, dont un nouveau verrou des règles de largeur.
- Build Vite/PWA réussi, ESLint JSX/test propre, `git diff --check` propre.
- Chromium : aucune erreur JS ni débordement horizontal, six configurations,
  comparaison des largeurs avec tolérance inférieure à 1 px, lien fiche cliquable.
- Audit charte strict global NON CONFORME, mêmes statuts que la base `b40b6e5`
  (2 PASS, 3 FAIL, 7 manuels, 3 non applicables). Comparatif JSON joint ; pas de
  conformité globale annoncée.
