# Loading Jours fériés — calendrier partagé

## Choix et réalisation

Scène 2 choisie par l’utilisateur : cinq collègues, dont un homme noir et une
femme noire distincts et visibles, réunis autour du calendrier. Aucun nouveau
dessin généré après le choix. Source locale PNG 2048 × 2048, livrée en WebP
1024 × 1024 (environ 217 Ko). La source reste dans `docs/maquettes/` ignoré,
conformément au dépôt. Les huit calques ajoutent environ 460 Ko : décor,
calendrier, fiche et cinq silhouettes. Fabrication reproductible à partir du
WebP livré : `scripts/generer-calques-feries.py` (Pillow, numpy, OpenCV).
Les pixels voisins sont étendus sous les contours pour les faibles rotations,
pas pour reconstituer une autre scène ou déplacer les personnages largement.

`JoursFeriesLoading` emprunte réellement `EmployesLoadingScreen` et son
`CarteCouvertureChargement` : aucune nouvelle coque, aucun changement CSS
partagé. Même double contour, carte 560 px, plateau 16:9, étapes, progression,
marque et bouton Passer. L’image carrée entière tient au centre du plateau :
marges latérales plutôt que couper une personne, les pieds ou le calendrier.
Décor fixe ; silhouettes, calendrier et fiche bougent doucement, deux cases se
teintent. Aucun geste ne valide une demande ou ne modifie une date.

## Contrat de chargement

- Même introduction 2600 ms qu’Employés ; Passer et réduction des mouvements
  ne libèrent que cette introduction, jamais les lectures.
- Pas de progression par minuterie : une seule lecture agrégée existante rend
  les quatre groupes. Le 8 % est le repère initial du composant partagé, **pas
  une mesure de débit**. Les quatre groupes ne sont terminés/100 % qu’au retour
  du registre. Pas d’assertion intermédiaire inventée « fêtes déjà lues ».
- Erreur réseau : sortie immédiate vers l’erreur et Réessayer, même si
  l’introduction n’est pas finie. Pas de calendrier périmé affiché.
- Le registre reste monté sous un wrapper `hidden` durant les lectures pour
  conserver année/filtres après une écriture ; invisible et retiré de l’arbre
  accessible. Changement d’entreprise : clé existante et annulation conservées.
- Bascule atomique après décodage de tous les calques. Erreur d’un calque :
  image entière fixe. Erreur de l’image entière : informations et Passer restent
  disponibles. Mouvement réduit : illustration entière fixe, fond sans animation.

## Vérifications

- **92 tests / 6 fichiers verts** : culturalLoadingScreens, joursFeriesLoading,
  joursFeriesLesotho, joursFeriesBenin, joursFeriesEcritures, feriesParPays.
  Scénarios : lenteur + Passer, minuterie 2599/2600 ms, réduction des mouvements,
  erreurs réseau/images/décodage, changement d’entreprise et réponse ancienne,
  maintien de l’année après écriture/relecture. Droits/écritures existants testés.
- Build production et ESLint ciblé réussis ; `git diff --check` propre.
- Chromium : 1440 clair/sombre, 1024, 390, 320, nom long, mouvement réduit,
  données prêtes et référence Employés. Aucun débordement horizontal ni erreur
  JS, calques décodés, animation active hors préférence réduite. Voir
  `mesures.json` et les neuf captures. Même largeur et plateau que la référence ;
  la hauteur de carte reste libre selon les textes, pas de hauteur forcée.
- Captures en montage isolé des **vrais composants** + styles globaux, avec
  nom et état simulés pour figer l’écran. Ce ne sont pas des captures d’une
  session authentifiée ni une validation de RLS ou de production. La page et
  son câblage sont couverts par les tests DOM avec lectures simulées.
- Audit strict global : **NON CONFORME**, 2 PASS / 3 FAIL / 7 MANUEL / 3 N/A,
  mêmes statuts que la base `901732a` ; `audit-comparaison.json`. Aucun verdict
  de conformité globale, ni correction des écarts préexistants dans ce lot.

Aucune modification du bloc compact validé, du registre métier, des services,
des pays couverts, des droits ou des règles juridiques.
