# Rectification : quatre pays couverts et animation des deux côtés

## Périmètre faisant foi

Confirmation directe du responsable produit : **France, Bénin, Congo et Sénégal**.
Congo = Congo-Brazzaville, code CG, et non RD Congo/CD. La Côte d'Ivoire n'en fait
pas partie. La liste des pays configurés en base n'est plus utilisée comme preuve
de couverture. Pas de modification de la base, de la paie ou du droit.

Les quatre territoires, repères et noms géographiques sont rendus. Le nom du Congo
et son point correspondent bien à CG. Tous les autres repères cuivre sont retirés.
Sur téléphone, une discrète légende rappelle ces quatre noms lorsque le panneau
masque la géographie. Les positions réelles ne sont ni déplacées ni dupliquées.

## Animation

Le fond panoramique est agrandi et recadré verticalement pour donner aussi de la
place aux continents à gauche. Surtout, **les continents neutres s'animent aussi** :
leur opacité respire de 0,28 à 0,46, sur le même cycle de cinq secondes que les pays
couverts. Cela ne les transforme pas en pays couverts : ils restent en encre douce,
jamais en cuivre. Aucun pays fictif ajouté à gauche pour décorer.

Scène centrale, progression réelle, durée et bouton Passer conservés. Variante
réservée à l'annuaire, autres pages inchangées. Reduced-motion coupe également
la nouvelle animation des continents.

## Validation

Montage Chromium sur le vrai composant et ses images, données de démonstration,
étape 2 / 55 %. Pas une session de production authentifiée.
Six formats : 1440×900 clair/sombre, 1180×720, 1024×600, 390×844, 320×568, 812×375.
Assertions : exactement FR/BJ/CG/SN dans le DOM, aucun débordement horizontal,
opacité des continents effectivement différente à 0 et 2500 ms de l'animation,
Passer cliquable, reduced-motion sans animation, aucune erreur JavaScript.
Les captures 1440 px montrent les quatre noms et les continents à gauche du panneau.
Les mesures sont dans `mesures.json`.

84 tests ciblés verts (cinq fichiers), build réussi, ESLint des sources modifiées
sans erreur. Audit charte strict global toujours NON CONFORME (dette existante).
