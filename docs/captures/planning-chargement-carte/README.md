# Planning — même fond de chargement que la page Employés

Activation de l'option existante `carteGeographique` dans PlanningLoadingScreen.
Aucun composant de carte ni style visuel dupliqué : même fond panoramique animé
à gauche et à droite, quatre pays FR/BJ/CG/SN, panneau compact à double contour.
Ni RD Congo ni autre pays ajouté. L'illustration Planning, ses cadrages animés,
les étapes, le rythme de progression, l'état prêt et Passer restent inchangés.
Les autres pages qui n'activent pas l'option ne changent pas.

## Vérifications

Montage navigateur avec le vrai PlanningLoadingScreen, la carte partagée et
l'image originale du Planning ; entreprise de démonstration EN-NOUS. Ce n'est
pas une session authentifiée de production.

Chromium : 1440×900 clair/sombre, 1180×720, 390×844, 320×568 et 812×375.
- Exactement quatre codes rendus : FR, BJ, CG, SN.
- Animation du fond active en mode normal ; coupée en reduced-motion.
- Aucun débordement horizontal ni erreur JavaScript.
- Scène `/images/planning-loading-scene.webp` et 95 % à la quatrième étape.
- Passer effectivement cliquable à chaque taille.
- État données prêtes : 100 % et « Le planning de la semaine est prêt ».

`mesures.json` conserve les résultats. Captures prises à la quatrième étape ;
le cadrage de l'illustration peut varier pendant sa transition, comme auparavant.
86 tests ciblés verts, cinq fichiers. Build Vite/PWA réussi.
ESLint du fichier de tests modifié sans erreur. Audit charte strict global
NON CONFORME sur la dette existante.
