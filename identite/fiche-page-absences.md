# Fiche Absences — chargement « Le calendrier des relais »

## Demande validée

Route `/absences`. Remplacer l'ancienne illustration de chemise par la scène
choisie option 2 : une responsable et deux collaborateurs devant un calendrier
mural, demande de congé et transmission du travail. Papier ivoire, cuivre,
vert sauge ; pas de signe de maladie ni d'approbation automatique.
Référence locale : `maquettes/absences-calendrier-des-relais.png`.
Contexte de page existant : `docs/ABSENCES-CHEMISE.md`, `docs/ABSENCES-TRANSAT.md`.

## Périmètre

Réutiliser la carte de chargement commune. Illustration intégrale, mouvement
discret de la fiche puis teinte de deux cases. Même fond cartographique que sur
Employés/Planning : France, Bénin, Congo-Brazzaville (Congo) et Sénégal.
En mode de mouvement réduit : image et carte fixes, sans animation additionnelle.

Ne pas modifier données, droits, calculs, demandes, états d'approbation,
étapes, libellés d'accès, logique dataReady ou temporisation de la page.
Pas de sortie déclenchée par la fin de l'introduction ; Passer garde son rôle.
Les autres illustrations, notamment les cadrages du Planning, restent intactes.

## Résultat — 15/10/2026

Image choisie convertie en WebP (1672 × 941 px, environ 243 Kio), sans nouvelle
génération ni redessin. Copie masquée sur la fiche pour un mouvement très léger,
deux cases décoratives, sans texte ou statut inventé. Deux options de présentation
facultatives dans le composant commun ; classe locale annulant ses zooms Planning.

Captures et mesures : `docs/captures/absences-calendrier-relais/` : six formats,
clair/sombre 1440 px, mobile et paysage bas. Image entière, fiche/cases animées,
quatre pays exacts, pas de débordement horizontal ni erreur JS détecté ; accès,
état prêt, titre long, image indisponible, skip et reduced-motion vérifiés.
Montage sur vrais composants et images, données fictives, pas une session connectée.
92 tests ciblés verts, build réussi, ESLint ciblé propre. Audit charte strict global
NON CONFORME sur la dette existante ; pas de conformité globale annoncée.

## Ajustement demandé — animation comme Employés

La demande « animes cette image […] comme […] employés » remplace le seul
micro-mouvement de fiche par trois silhouettes animées indépendamment, en
conservant l'image choisie et le décor fixe. Découpe locale, pas de nouvelle
illustration : collaborateur et fiche ensemble, collègue à gauche, responsable
et dossier ensemble. Boucle décalée de 3,6 s ; pas de zoom ni d'action métier.
Comme Employés, les calques ne remplacent l'image fixe que lorsqu'ils sont tous
chargés. Échec d'un calque ou préférence de mouvement réduit : image fixe entière.

### Résultat de l'ajustement

Quatre WebP supplémentaires (environ 360 Kio), script de découpe reproductible,
aucun changement du composant partagé. Bascule après décodage des quatre calques ;
repli sur l'image fixe si un fichier échoue. Trois animations de personnages
séparées, fiche/main solidaires, calendrier fixe. Pas de changement métier.

Preuves : `docs/captures/absences-relais-animation/`, dont aperçu GIF de la vraie
scène et sept captures clair/sombre/mobile/paysage. Chromium : trois transforms
évoluent, décor fixe, aucun débordement horizontal ni erreur JS, reduced-motion,
Passer, 100 % sur dataReady, échec de chacun des quatre calques vérifiés.
Montage isolé, entreprise fictive, pas de session authentifiée.
95 tests ciblés verts, build Vite/PWA réussi, ESLint décor/tests propre.
Audit charte strict NON CONFORME, JSON identique à la base `9ea8b14` hors date.
