# Correction — durée visible de l’animation Jours fériés

## Retour et causes

L’utilisateur signale un écran trop rapide et une illustration dont il ne voit
pas l’animation. L’introduction précédente expirait 2600 ms après montage,
y compris durant le chargement/décodage des images. Le dernier personnage avait
un décalage de 2 s, sur un cycle de 4,8 s, et les rotations étaient très faibles.

## Correction locale

- La durée devient **7000 ms après décodage de tous les calques** : un cycle
  complet même pour le personnage démarrant à 2 s. Le timer 2600 ms de la carte
  Employés n’est plus raccordé à la sortie des Jours fériés.
- Même illustration, même carte et même fond. Rotations des silhouettes de
  0,22° à 0,85°, feuilles de −0,18° à −0,6° ; gestes démarrant plus tôt et teinte
  des cases plus perceptible. Aucun geste n’a d’effet métier.
- Passer libère toujours l’introduction, jamais une lecture ; les erreurs réseau
  restent prioritaires. Préférence de réduction des mouvements : pas de délai
  décoratif, y compris si elle est activée pendant la scène.
- Erreur d’un calque : repli fixe et fin de l’introduction sans attendre un
  mouvement impossible. Images ne répondant jamais : garde-fou de 12 s pour
  ne pas bloquer la page ; Passer disponible pendant toute cette attente.
- Nettoyage des timers et écouteurs au changement d’état/démontage. Les données
  et callbacks actualisés ne redémarrent pas les 7 s. Aucun changement de service,
  de données, de droit ou de présentation du registre.

## Vérifications

**97 tests verts / 6 fichiers** : culturalLoadingScreens, joursFeriesLoading,
joursFeriesLesotho, joursFeriesBenin, joursFeriesEcritures, feriesParPays.
Tests ajoutés : décodage tardif + 6999/7000 ms, props actualisées sans reprise du
timer, annulation du garde-fou après décodage, images bloquées, échec média,
nettoyage au démontage et réduction des mouvements activée en cours de scène.
Test de page mis à jour : après 3 s sans décodage, la scène reste ; après le
décodage, le calendrier ne remplace la scène qu’au terme des 7 s.

Build production, ESLint ciblé et diff check réussis. Audit global strict
**NON CONFORME**, mêmes statuts que `79a2f667` : 2 PASS / 3 FAIL / 7 MANUEL /
3 N/A. Voir `audit-comparaison.json` ; aucune conformité globale annoncée.

## Recette Chromium réelle

Montage isolé du vrai composant JoursFeriesLoading avec sortie vers un marqueur
« Calendrier prêt ». État des données et nom simulés, pas de session authentifiée,
ni test RLS/production. Aucun débordement horizontal ou erreur JS observé.

`mesures.json` enregistre les instants DOM de révélation des calques et de sortie,
et les matrices CSS de la silhouette centrale à deux instants distincts :
**les transformations changent effectivement**, pas seulement le nom d’animation.
Les cas clair/sombre 1440 et mobile 390 gardent tous plus de 6990 ms de scène
visible. Avec chaque requête de calque retardée artificiellement de 3500 ms,
la scène reste elle aussi environ 7000 ms **après** révélation, pas après montage.
Mouvement réduit : sortie dès les données disponibles, sans attente des calques.
Passer pendant une lecture en cours : l’écran reste, aucun faux calendrier prêt.

Les captures PNG sont des arrêts sur image au cours de l’animation, pas des
preuves de mouvement à elles seules. Les mesures et assertions temporelles
ci-dessus constituent la recette du comportement demandé.
