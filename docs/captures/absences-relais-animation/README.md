# Absences — personnages animés comme sur Employés

## Demande et résultat

L'illustration choisie du calendrier des relais est conservée. Le mouvement
quasi imperceptible d'une copie de fiche est remplacé par le même principe que
la file Employés : un décor fixe et des silhouettes indépendantes, découpées
dans l'image existante, avec des balancements décalés.

- Collaborateur : légère avancée vers le calendrier, avec sa main **et la fiche**.
- Collègue à gauche : mouvement d'écoute, après le premier geste.
- Responsable à droite : léger mouvement avec son dossier et sa fiche de relais.
- Deux cases se teintent ensuite, sans coche ou statut d'approbation.

Boucle de 3,6 secondes ; image entière, sans zoom ni déplacement du calendrier.
L'animation n'est pas un indicateur d'état métier. Étapes, accès, pourcentage,
dataReady, plancher, bouton Passer et fond des quatre pays restent inchangés.
Les composants Employés/Planning/Pauses ne sont pas modifiés.

## Fabrication des calques

`scripts/generer-calques-absences.py` découpe les trois silhouettes, la fiche
avec son porteur, le dossier avec la responsable. Aucun personnage ou texte
n'est régénéré. Les liserés du décor cachés derrière les silhouettes sont
reconstruits par prolongement des pixels voisins ; seuls quelques pixels sont
révélés par les mouvements. Quatre WebP supplémentaires, environ 360 Kio au total.

Outil de fabrication facultatif, pas une dépendance runtime : Python avec
Pillow, numpy et opencv-python-headless. Depuis la racine :
`python3 scripts/generer-calques-absences.py`.

## Repli sûr

L'image complète reste dessous. Les calques ne sont révélés ensemble qu'après
le chargement **et le décodage** des quatre fichiers, pour éviter une scène
partielle lors de `decoding=async`. Échec réseau ou de décodage : l'illustration
fixe reste visible, avec le chargement et Passer utilisables.
`prefers-reduced-motion: reduce` cache les calques animés et montre l'image fixe.
Aucun événement de fin d'animation n'est relié à la sortie ou aux données.

## Preuves

- `apercu-anime.gif` : une boucle de la vraie scène du composant, 18 captures
  Chromium espacées de 200 ms dans la chronologie CSS (5 images/s).
- Sept captures : 1440×900 clair/sombre, 1180×720, 1024×600, 390×844,
  320×568 et 812×375.
- `mesures.json` : trois transforms distincts évoluent ; décor et image de
  référence sans transform ; pays exacts FR/BJ/CG/SN ; pas de débordement
  horizontal, aucune erreur JS relevée. Reduced-motion, Passer, état prêt à
  100 %, échec réseau de chacun des quatre calques vérifiés dans Chromium.

Montage isolé du vrai composant et des vrais assets, avec les jetons/styles des
composants et une entreprise fictive EN-NOUS : pas une session authentifiée ni
une validation du chargement réseau métier. Les captures sont des preuves de
présentation et de comportement local, pas de déploiement.

95 tests ciblés verts (6 fichiers), build Vite/PWA réussi, ESLint du décor et des
tests modifiés propre, diff sans erreur d'espacement. L'audit charte strict global
reste NON CONFORME ; sa sortie JSON est identique à la base `9ea8b14` hors date
(2 PASS, 3 FAIL). Aucun nouvel écart automatique ; pas de conformité globale annoncée.
