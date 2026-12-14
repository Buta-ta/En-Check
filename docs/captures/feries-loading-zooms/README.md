# Jours fériés — zooms sur les personnages, ouverture courte

## Demande et correction

Le fondateur préfère des zooms sur les personnages, pas les petites rotations
des silhouettes. Il trouve les 7 secondes excessives et l’arrêt à 100 % étrange.
Ce lot remplace ce comportement, sans changer l’illustration choisie.

- Un seul mouvement de caméra sur le même WebP : duo de gauche, femme noire
  au centre, duo de droite, retour à l’ensemble. Zooms/panoramiques CSS, pas de
  pivot de silhouettes ni de nouvelle génération. Les cinq collègues sont dans
  la vue d’ensemble ; les vues rapprochées recadrent temporairement la scène.
- Les huit calques découpés ne sont plus chargés. L’image entière reste le repli
  jusqu’au décodage de l’image de caméra (même URL, cache navigateur partagé).
- Introduction de **2200 ms depuis le montage**, pas 7 s après décodage. Les
  images lentes ne prolongent plus l’attente ; Passer reste disponible. Si la
  lecture dépasse cette introduction, sortie dès son résultat, sans nouveau délai.
- Suppression du pourcentage ET de la barre de progression sur cette page :
  le registre est une seule lecture agrégée, pas une progression intermédiaire
  mesurable. Pas de faux 95 %, ni de compteur 100 % affiché pendant la caméra.
  Les étapes restent liées aux données et le texte dit « Ouverture » quand elles
  sont disponibles. L’état aria-busy reste celui des données.
- Ajout d’une option `afficherProgression` à EmployesLoadingScreen, activée par
  défaut : aucune autre page ne perd son compteur. Même carte, marque et fond.
  Le timer partagé existant est réutilisé avec `dureeMin={2200}`.
- Préférence de réduction des mouvements : image entière fixe, pas de délai
  décoratif. Erreurs réseau prioritaires, lectures anciennes annulées, filtres
  conservés et Passer ne terminant jamais les requêtes : contrats inchangés.

## Vérification

**97 tests verts / 6 fichiers** : culturalLoadingScreens, joursFeriesLoading,
joursFeriesLesotho, joursFeriesBenin, joursFeriesEcritures, feriesParPays.
Tests adaptés à la nouvelle décision : pas de 100 % avant/après dataReady,
compteur Employés inchangé, image de caméra identique à la source retenue,
décodage/repli, 2199/2200 ms même sans images, changement de callback sans
redémarrage, données tardives affichées immédiatement, nettoyage au démontage,
réduction des mouvements, erreurs et écritures existantes.

Build production et diff check réussis. ESLint des deux composants spécifiques
réussit. Le composant partagé EmployesLoadingScreen conserve **quatre erreurs
préexistantes** : deux exports Fast Refresh et deux accès de refs pendant rendu.
Vérification du même fichier avant/après via ESLint JSON : règles/messages
identiques, aucune erreur ajoutée (`lint-comparaison.json`). Pas de conformité
lint globale revendiquée ni de refactor hors périmètre.

Audit strict global **NON CONFORME**, mêmes statuts que `21a5557f` : 2 PASS /
3 FAIL / 7 MANUEL / 3 N/A (`audit-comparaison.json`).

## Recette Chromium

Vrai composant + styles globaux dans un montage isolé, données/nom simulés :
pas de session authentifiée ni validation de production/RLS.

- Captures 1440 clair (ensemble/gauche/centre/droite), 1440 sombre, 390 et 320.
  Les animations sont mises en pause à des instants précis pour les captures.
  Matrices CSS distinctes enregistrées pour vérifier zoom ET déplacement.
- Aucun compteur/barre, aucun débordement horizontal, aucune erreur JS.
- En lecture rapide : environ 2,2 s (légère marge de scheduling Chromium).
- Image retardée de 3,5 s : ouverture du calendrier vers 2,2 s malgré l’image
  encore en vol ; plus d’attente de décodage ajoutée à l’introduction.
- Lecture simulée à 4,5 s : ouverture vers 4,5 s, pas de 2,2 s supplémentaires.
- Mouvement réduit : sortie immédiate une fois les données là.
- Passer pendant lecture en cours : écran maintenu, pas de faux résultat.
- Référence Employés : compteur 100 % toujours présent par défaut.

Mesures et assertions dans `mesures.json`. Captures PNG = vues fixes de
l’animation, pas une vidéo. Aucun service/droit/calcul métier modifié.
