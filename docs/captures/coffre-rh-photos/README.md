# Correctif photos depuis la fiche individuelle

Captures Chromium à 1440 × 1000, clair/sombre, du modal réellement ouvert par
`EmployeeHrDocumentsHub`, avec réponses de base simulées (aucune donnée de production).
L’image de test est une illustration SVG locale, pas la photographie d’une personne.

Le chargement utilise **le service réel** `listerEmployesEtPaysRh`. Le faux client
ne renvoie que les colonnes demandées : sans `photo_url` dans la projection, l’image
disparaît et la vérification échoue. L’image est chargée (`naturalWidth > 0`),
affichée à 30 × 30 px dans un cadre de 32 px, recadrage `object-fit: cover`.
La seconde personne sans photo conserve ses initiales. Aucune erreur JavaScript.

Les tests React couvrent aussi les photos dans la liste et le détail des corrections,
ainsi que le repli sur initiales après une erreur de chargement de l’image.

Le correctif de titre est testé séparément : la page individuelle et son modal
utilisent le même générateur, alimenté par le vocabulaire de navigation existant.
`Collaborateurs`, `Équipe` et `Techniciens` restent tels que saisis, sans tentative
de fabriquer un singulier ou un accord. Sans renommage : « Fiche employé ».

Validation : 79 tests ciblés verts dans sept fichiers ; build Vite/PWA réussi ;
ESLint des sources modifiées sans erreur ni avertissement. Audit charte strict
non conforme sur les écarts historiques du dépôt. Aucune migration ni modification
de droits. La session authentifiée du responsable n’est pas simulée par ces captures.
