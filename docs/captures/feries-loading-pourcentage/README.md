# Rétablissement du pourcentage — Jours fériés

Correction explicite du fondateur : la suppression du pourcentage n’avait pas
été demandée. Une seule ligne de production retirée : `afficherProgression={false}`
dans JoursFeriesLoading. Le composant Employés partagé affiche de nouveau son
compteur et sa barre par défaut. Aucun changement de zoom, d’illustration, de
CSS, de durée (2200 ms), de lecture ou de droits.

97 tests verts / 6 fichiers : culturalLoadingScreens, joursFeriesLoading,
joursFeriesLesotho, joursFeriesBenin, joursFeriesEcritures, feriesParPays.
Assertions mises à jour : pourcentage/barre visibles en clair et sombre,
8 % en attente, 100 % uniquement après dataReady, ouverture toujours à 2200 ms
sans attendre les images ; données tardives sans délai rejoué. Les tests
existants couvrent Passer, erreurs, isolation et réduction des mouvements.
Build production, ESLint du composant modifié et diff check réussis.
Audit strict global NON CONFORME : 2 PASS / 3 FAIL / 7 MANUEL / 3 N/A ; aucune
conformité globale annoncée.

Chromium, vrais composants dans un montage isolé : 1440 clair/sombre, mobile
390 et état prêt. Compteur et barre vérifiés dans le DOM, zoom conservé, aucun
débordement horizontal ou erreur JS. Captures avec caméra figée à 990 ms pour
faciliter la comparaison. `mesures.json` contient les résultats. Nom et état des
données simulés ; pas de session authentifiée ni validation de production/RLS.
Les pourcentages restent les repères du composant partagé, pas une mesure de débit.
