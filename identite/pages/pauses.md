# Pauses — en-tête et navigation

## Contrat validé par l’utilisateur
Route `/pauses`. Conserver les commandes et la composition de l’en-tête
(`docs/maquettes/pauses-bandeau-spec.md`), mais remplacer l’ancien pied par le
composant partagé EnCheckBrandMark (tablette). Retirer le drapeau Bénin et
encadrer le bloc complet par le bogolan existant : bandes horizontales et
verticales répétées, sans texte sur le tissu. Clair/sombre et mobile conservés.
Cette demande remplace le motif antérieur de Pauses pour cet emplacement.

## Navigation
Corriger la source d’entreprise des modules pour les administrateurs non super :
la page ne chargeait les entreprises que pour super_admin mais en dépendait
pour tous les rôles. Ne pas forcer Planning visible : garder module_planning,
la fabrique sectionsNavAdmin et la sidebar/rail partagés. Charger seulement
l’entreprise concernée pour un non-super ; les contrôles serveur restent intacts.

## Recette
Logo partagé sans ancien pied ; un seul cadre bogolan complet, sans drapeau ;
commandes date/modes/CSV/ajout/profil intactes ; Planning présent pour module
activé, absent pour module désactivé ; pas de débordement mobile ajouté.
Pas de modification des pauses, des règles, des sauvegardes ou des autorisations.

## Résultat

Logo tablette partagé dans le sceau, suppression du drapeau autonome, cadre
bogolan sur les quatre côtés avec tissus existants répétés. Recomposition
mobile sous 480 px, sans ajout de couleur en dur.
Non-super : lecture ciblée de l’entreprise et résolution commune navigation /
sidebar ; modules explicitement désactivés toujours masqués, règle super inchangée.
44 tests verts, build Vite/PWA réussi, ESLint helper/tests propre, diff check propre.
Chromium : cinq rendus clair/sombre/mobile, commandes conservées, Planning visible
au module activé et absent au module désactivé, pas de débordement ni erreur JS.
Captures et limites : `docs/captures/pauses-entete-bogolan/` (montage isolé, pas
une session authentifiée). Audit charte strict NON CONFORME, JSON identique à la
base `0b75e0b` hors date ; pas de conformité globale annoncée.

## Chargement — scène de dépointage validée (15 octobre 2026)

### Contrat

Demande explicite du fondateur : une seule scène illustrée d'une salariée
qui dépointe pour aller en pause, avec ses collègues en attente et le lieu de
travail visible. Option 2 de `docs/maquettes/pauses-depointage-equipe.png`
retenue puis autorisation « code ça ». Le fond doit être celui du chargement
Employés, avec un effet de zoom. La demande ne modifie pas la page métier.

### Implémentation

- Illustration retenue convertie sans recomposition en
  `public/images/pauses-loading-equipe.webp` (1536 × 1024, environ 166 Kio).
  Le PNG de travail reste dans le dossier de maquettes ignoré par Git.
- `PausesLoadingScreen` emprunte toujours `EmployesLoadingScreen` et active
  maintenant `carteGeographique` : même fond, mêmes animations des continents
  et repères, mêmes thèmes, carte compacte et adaptation mobile qu'Employés.
- Une seule image, sans calques de personnages ni illustration supplémentaire.
  Plateau 3:2 respectant l'image retenue, sans bandes ajoutées.
- Zoom local de 2 200 ms : ensemble, salariée/tablette, collègues en attente,
  retour d'ensemble. Les cadrages sont adaptés à cette illustration, pas copiés
  du mur Planning. Le fond partagé n'est pas dupliqué ni modifié.
- Données prêtes : image d'ensemble fixe, compteur à 100 %. Mouvement réduit :
  aucun zoom, fond partagé fixe. Image en erreur : titre, progression et sortie
  restent utilisables grâce au repli existant du composant partagé.
- Barre, pourcentage, quatre étapes, bouton « Passer l’animation », minuteurs
  et conditions d'affichage de la page conservés. Aucun délai supplémentaire
  ni écriture métier. Les étapes décoratives ne prouvent pas une progression
  réelle des requêtes ; le comportement préexistant est inchangé.

### Résultat et limites

- **89 tests / 5 suites réussis** : nouvelle suite de 7 tests, câblage Planning,
  chargements culturels, Absences/relais et fond Employés. Tests de démontage,
  bouton de sortie, progression décorative plafonnée à 95 %, prêt à 100 %,
  image défaillante, WebP et repli mouvement réduit inclus.
- Build Vite/PWA réussi ; `git diff --check` réussi.
- ESLint : nouveau test sans diagnostic ; composant Pauses conserve son unique
  erreur préexistante `react-refresh/only-export-components` (constante exportée).
- Audit global strict **NON CONFORME** : 2 conformes, 3 écarts, 7 contrôles à
  l'œil, 3 non applicables ; aucune conformité globale revendiquée.
- Captures : `docs/captures/pauses-depointage/`, clair/sombre 1440 × 900,
  clair 390 × 844, sombre 320 × 740, mouvement réduit, état prêt, image bloquée.
  Vues d'ensemble et deux cadrages de zoom à 1440 px. Mesures `recette.json`.
- Recette Chromium du **vrai composant**, montée isolément sans authentification
  ni données métier. Aucun débordement horizontal ni erreur JavaScript dans les
  sept configurations ; image décodée, zoom actif, zoom arrêté au prêt/mouvement
  réduit et activation clavier du bouton vérifiés. Zoom figé à des instants
  déterministes pour les captures, fond animé laissé actif hors mouvement réduit.
- Pas de recette authentifiée du chargement complet, ni de vérification réseau
  Supabase/RLS dans ce montage. Écran Employés et logique de page Pauses intacts.
- Implémentation terminée localement, **non déployée**.
