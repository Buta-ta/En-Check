# Badge : prénom et nom non rognés

## Constat reproduit

Le nom est dans une colonne flex de hauteur contrainte (badge 300 × 520 px).
`overflow: hidden` autorisait son élément à rétrécir : pour « Chacha BIYOKILA »,
23 px de texte étaient comprimés dans environ 17,66 px. Les lettres étaient
coupées par le bas. La combinaison nowrap/ellipsis tronquait aussi les noms longs.

## Correction locale

Le nom ne rétrécit plus ; retour à la ligne permis, y compris à l'intérieur d'un
mot trop large, sans ellipse ni masque. Pour les noms de plus de 18 caractères,
les petits espaces au-dessus du portrait, du nom et du QR sont resserrés pour
loger deux lignes sans chevaucher les données ou le QR. Les tailles de police
existantes sont conservées (20 / 17,5 / 15,5 px selon la longueur).
Le SVG du QR est en bloc : il ne réserve plus un espace de ligne de base inutile.

Dimensions du badge **300 × 520 px**, portrait **104 × 104 px**, QR **108 × 108 px**
et export **900 × 1560 px** inchangés. Aucune donnée employé, destination du QR,
photo, palette, motif ou action de partage/téléchargement changée.

## Vérifications

Vrai composant BadgeEmploye, données de démonstration, sans session authentifiée.
Portrait représenté par ses initiales ; pas de copie de la photo de l'employé.
Chromium, fenêtres 1440, 390 et 360 px, avant/après avec le composant de base.
Cinq cas : nom signalé, nom composé long, mot long, longueur intermédiaire,
accents/apostrophe. Le nom de démonstration long occupe deux lignes.

Assertions après : rectangles de texte entièrement dans le titre, aucun
chevauchement entre les blocs et avec le pied, dimensions du badge inchangées.
Avant : rognage reproduit dans les cinq cas. Après : aucun rognage détecté dans
ces quinze configurations. Ce contrôle ne constitue pas une garantie pour toute
longueur arbitraire ni pour des postes/départements arbitrairement longs.

`mesures.json` contient les mesures. Captures avant/après à 1440 px, clair/sombre
après ; cas long à 360 px. `short-export.png` et `long-export.png` sont des
**exports via le vrai bouton Télécharger et html2canvas**, pas des captures recadrées.
Les deux PNG exportés ont été relus visuellement : nom complet et QR visibles.

32 tests ciblés verts (badge et vocabulaire renommé), build Vite/PWA réussi.
Audit charte strict global toujours NON CONFORME (dette existante).
