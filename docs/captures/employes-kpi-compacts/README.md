# KPI Employés compacts

## Modification

Périmètre limité aux quatre KPI Effectif, Présents, Comptes de connexion et
En retard. Un conteneur dédié limite la rangée à 1120 px. Quatre colonnes si
l'espace disponible dépasse 900 px, deux colonnes limitées à 600 px au total
sinon, une colonne limitée à 360 px sous 480 px disponibles. Les seuils ne
comptent pas la sidebar dans la largeur utile des cartes.

Padding 12 px, espace interne 4 px, icônes 24 px, chiffres 32 px, courbe 16 px.
Aucune hauteur fixe ni texte tronqué. Les cartes de planning, fiches employés
et l'en-tête ne sont pas concernés. Les liens, boutons de filtre, dénominateurs,
moyenne et série de présences sont conservés.

## Vérification navigateur

Montage Chromium avec le JSX des quatre KPI extrait de `Employes.jsx`, la vraie
`Etincelle`, et les feuilles de style réellement importées par la page.
Données fictives calquées sur les cas de la capture (2 personnes, 0 présent,
moyenne 0,7, 2 comptes dont 1 ancien système). Sidebar simulée de 224 px au-dessus
de 820 px. Ce n'est pas une session authentifiée de production.

Avant/après comparés avec le CSS du commit de base 8fd1c9e. Rectangles mesurés
dans `mesures.json`. Assertions exécutées : aucun débordement horizontal de
page, aucun enfant direct des cartes dépassant son rectangle, rangée limitée
à 1120 px. Aucune erreur JavaScript. Cas complémentaires : suivi indisponible,
libellé long « horaires non renseignés », sur téléphone.

| Fenêtre | Carte Effectif avant → après | Ensemble KPI avant → après (hauteur) |
| --- | --- | --- |
| 1920 | 397 × 233 → 271 × 185 px | 233 → 185 px |
| 1440 | 277 × 233 → 271 × 185 px | 233 → 185 px |
| 1280 | 491 × 233 → 241 × 185 px | 440 → 185 px |
| 1180 | 441 × 233 → 294 × 185 px | 440 → 324 px |
| 1024 | 371 × 233 → 294 × 185 px | 440 → 324 px |
| 768 | 367 × 216 → 294 × 185 px | 398 → 324 px |
| 520 | 500 × 157 → 244 × 185 px | 702 → 345 px |
| 390 | 370 × 157 → 360 × 127 px | 702 → 588 px |

À 520 px, une carte peut être un peu plus haute car deux colonnes remplacent
une seule grande carte ; l'ensemble occupe moins de la moitié de sa hauteur.
Les hauteurs s'adaptent au contenu (la carte Présents contient plus de détails).

Captures : huit largeurs en clair et 1440 px en sombre.
127 tests ciblés verts (3 fichiers), build Vite/PWA réussi.
Audit charte strict : NON CONFORME, dette globale déjà connue.
