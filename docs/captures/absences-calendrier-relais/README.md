# Absences — le calendrier des relais, option 2 choisie

## Illustration et animation

L'image retenue `maquettes/absences-calendrier-des-relais.png` a été convertie
sans redessin en `public/images/absences-loading-relais.webp` (1672 × 941 px,
environ 243 Kio). Le PNG de choix reste une référence locale, hors Git.

La scène est affichée **en entier**, sans les cadrages zoomés du Planning.
L'animation utilise une copie de la même image, masquée sur la fiche de demande,
pour un léger mouvement de pose, inférieur à deux pixels à la taille desktop.
Deux cases déjà colorées reçoivent ensuite une teinte douce. La scène de base
reste toujours présente ; aucun nouveau texte, calendrier ou signe d'approbation
n'est dessiné. Le calendrier illustré est décoratif, pas celui des données réelles.
La fiche reste une demande : aucune animation ne modifie son statut.

En reduced-motion, la copie masquée et les teintes sont cachées : l'illustration
choisie reste fixe et entière, tout comme le fond cartographique partagé.

## Intégration

La carte de chargement existante est réutilisée avec deux options de présentation
facultatives (classe de scène et décoration). Les autres écrans ne les passent
pas : leurs images et leurs cadrages restent inchangés. Activation du même fond
cartographique que sur Employés/Planning : FR, BJ, CG et SN seulement.

Les quatre étapes Absences, les titres selon les accès, dataReady, le plancher
de la page et Passer sont conservés. Pas de onIntroDone relié à la sortie ; la fin
d'une animation ou d'une étape ne libère pas les données. Aucun backend modifié.
Si l'image échoue, la scène disparaît et les informations/boutons restent présents.

## Vérification navigateur

Vrai composant AbsencesLoadingScreen et vrais assets, entreprise fictive EN-NOUS.
Montage isolé, pas une session authentifiée ni un test réseau de données métier.
Six formats : 1440×900 clair/sombre, 1180×720, 1024×600, 390×844, 320×568,
812×375. Captures prises à l'étape 4, avec la fiche reposée et les cases teintées.

Assertions : image sans transform/zoom, quatre codes exacts FR/BJ/CG/SN, pas de
débordement horizontal ; transform de la fiche et opacité des cases effectivement
différents entre 0 et 2500 ms ; Passer cliquable ; reduced-motion sans décor animé.
Cas supplémentaires : accès en attente, état prêt à 100 %, nom long à 320 px,
image volontairement indisponible. Aucun de ces cas ne rend le bouton inaccessible.
Aucune erreur JavaScript détectée. Résultats dans `mesures.json`.

92 tests ciblés verts (six fichiers), build Vite/PWA réussi. ESLint du nouveau
composant et des tests modifiés sans erreur. Audit charte strict global toujours
NON CONFORME (dette existante), aucune conformité globale annoncée.

Comparaison de l'audit JSON à la base `7663df9` : résultats identiques, à
l'horodatage d'exécution près (2 PASS, 3 FAIL). Aucun nouvel écart automatique.
