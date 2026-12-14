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
