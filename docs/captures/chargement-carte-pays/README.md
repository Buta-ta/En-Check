# Chargement Employés — carte vivante validée

## Composition

Maquette choisie : `maquettes/chargement-carte-encheck.png` (référence locale,
non versionnée). Carte du monde en pointillés sur tout le fond, panneau central
compact de 560 px maximum, double contour et ombre dure, illustration de la file
originale conservée. Progression réelle, étapes et sortie « Passer l'animation »
conservées : aucune attente supplémentaire pour faire voir la carte.

Les pays du catalogue actif ont leurs territoires en points cuivrés et leurs
repères géographiques. Tous respirent sur le même cycle de 5 secondes, sans lien
avec le pourcentage. Trois légendes seulement pour éviter une nuée de textes.
Sur petit écran le fond se recadre sans déformer la géographie ; certains repères
peuvent être hors champ ou derrière le panneau. La carte ne capte aucun geste.

## Périmètre des pays

Lecture **seule** de `public.countries_payroll_config`, filtre `is_active=true` :
22 codes, reportés explicitement dans `src/data/couvertureChargement.js`.
BF BJ CD CF CG CI CM CV FR GA GH GM GN GQ GW ML NE NG SL SN TD TG.
Ce catalogue commercial n'est **pas** une garantie de conformité juridique de tous
les modules. Pas d'amalgame avec les pays des jours fériés ou les fiches de droit.
Aucune donnée client, localisation d'employé ou coordonnée d'entreprise utilisée.

L'instantané ne s'actualise pas depuis le réseau à chaque chargement. Pour le
mettre à jour, relire le catalogue et régénérer le fond (voir NOTICE.md et script).
Aucune bibliothèque cartographique ni API de tuiles à l'exécution. Géométrie
Natural Earth 110m ; Cap-Vert représenté par un point, absent de cette résolution.

## Validation navigateur

Montage avec le vrai `EmployesLoadingScreen`, sa scène et ses calques réels,
étape 3, progression 80 %, nom d'entreprise fictif EN-NOUS. Ce montage n'est pas
une session authentifiée ; le branchement sur la vraie page est testé séparément.

Chromium : 1440×900 clair/sombre, 1180×720, 1024×600, 390×844, 320×568 et 812×375.
- Fond de la largeur de la page, aucun débordement horizontal.
- 22 pays rendus à chaque taille, animation active en fonctionnement normal.
- Version sans mouvement : carte fixe, fin de l'intro immédiate comme avant.
- Bouton Passer effectivement cliquable à chaque taille.
- Nom d'entreprise long sur téléphone : retour à la ligne sans débordement.
- Option désactivée : aucun fond géographique sur les écrans partagés.
- Aucune erreur JavaScript ni requête échouée (hors annulations de navigation).

En paysage bas, le contenu peut défiler verticalement pour préserver les actions.
Les captures sont pleines pages ; `mesures.json` conserve les rectangles utiles.
La lisibilité de la scène et des contrôles est relue en clair et sombre.

## Vérifications complémentaires

- 83 tests ciblés verts, 5 fichiers : carte, scène Employés, autres loadings,
  fiche collaborateur et câblage Planning.
- Build Vite/PWA réussi.
- ESLint : nouveaux fichiers sans erreur ; le composant partagé conserve ses
  4 erreurs préexistantes (exports de constantes et refs pendant le rendu),
  vérifiées aussi sur le fichier du commit de base.
- Audit charte strict global : NON CONFORME, dette globale connue.
- Aucun changement de backend, autorisations, calcul, timer, progression ou skip.
