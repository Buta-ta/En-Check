# Planning : seulement rendre deux fenêtres défilables

Périmètre demandé : « Nouveau modèle En-Check » et « Ajuster le planning du
collaborateur ». Même comportement pour leurs variantes d'édition/création.
Aucune autre fenêtre ne reçoit la classe `sk-modal-box--defilable`.

## Cause et correction

La limite de hauteur utilisait `--plq-decalage`, défini sur le bandeau mais pas
hérité par ces modales, sœurs du bandeau. Le calcul était invalide et devenait
`none` : le contenu pouvait dépasser de l'écran sans zone de défilement utile.

Correction CSS ciblée : repli de la variable dans la limite de hauteur,
`vh` puis `dvh`, corps flexible à hauteur minimale nulle et défilement vertical,
champs/titre/pied non compressibles. À une hauteur de fenêtre de 360 px ou moins,
toute la boîte défile pour rendre aussi le titre et les actions joignables.
Aucune couleur, taille de champ, police, largeur, marge interne ou action changée.

## Vérification

Montage navigateur avec **JSX des deux fenêtres extrait de Planning.jsx**, les
deux vraies feuilles PlanningAfroTech.css et PlanningPostIt.css, données fictives,
horaires personnalisés et pauses activées (version longue des deux formulaires).
Pas une session de production authentifiée ; sauvegarde réseau non testée ici.

Chromium, avant/après, pour les deux fenêtres : 1440×900, 1440×600, 1024×500,
390×640, 667×320, 320×480, 800×240. Assertions après défilement : boîte entièrement
dans le viewport, pied accessible, déplacement réel de scrollTop lorsque nécessaire,
aucun champ direct comprimé, aucun débordement horizontal et aucune erreur JS.

Exemples (hauteur totale du contenu / hauteur visible de sa zone de défilement) :

| Écran | Modèle | Collaborateur | Zone qui défile |
| --- | --- | --- | --- |
| 1440×900 | 445 / 445 px | 484 / 484 px | pas nécessaire |
| 1024×500 | 437 / 288 px | 476 / 252 px | corps |
| 390×640 | 579 / 378 px | 688 / 362 px | corps |
| 667×320 | 726 / 262 px | 813 / 262 px | fenêtre entière |
| 800×240 | 591 / 182 px | 666 / 182 px | fenêtre entière |

Les captures sont prises **après défilement vers le bas**, pour montrer l'aperçu,
les couleurs et les boutons de validation accessibles. 1440×600 en clair/sombre,
390×640 et 667×320 en clair, pour chacune des deux modales.
`mesures.json` contient les mesures complètes avant/après.

60 tests ciblés réussis, build Vite/PWA réussi. Vérification automatisée :
Planning.jsx est identique au commit de base après retrait des deux classes
ajoutées (ni contenu ni logique métier modifiés). L'audit charte strict global
reste NON CONFORME (dette existante).
