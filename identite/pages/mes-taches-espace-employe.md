# Fiche — Mes tâches de l'espace employé

## Identité et références

- Route `/employee/taches`. Maquette : option 1 choisie, `maquettes/espace-employe-mes-taches.png` (locale, hors dépôt). Les exemples et quantités de la maquette ne sont pas des données réelles.
- Références : `identite/CHARTE.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `src/styles/tokens.css`, `identite/pages/tableau-de-bord-espace-employe.md`, `src/pages/employee/EmployeeDashboard.css` et `src/pages/Remunerations.css`.
- La page reprend la coque et la navigation employé du tableau de bord, sans toucher aux autres pages. Un cadre bogolan entoure les quatre côtés du bloc titre, avec plaque papier intérieure et sans texte sur le motif ; mêmes images horizontale et verticale et même épaisseur que le tableau de bord.

## Structure et métier

1. Navigation employé avec logo En-Check, entreprise, profil, thème, déconnexion et options selon les modules.
2. Titre « Mes tâches », nombre de tâches filtrées, rafraîchissement et filtre de statut existant.
3. Liste en lignes-cartes à trois zones : statut, priorité, équipe ou individuel, catégorie, échéance et temps ; titre, description, exigences, commentaires admin et personnels, et preuves envoyées ; actions selon l'état. Sur mobile les zones s'empilent.
4. Actions inchangées : marquer vue, démarrer, mettre en pause, reprendre, terminer ; états terminée en attente de validation, validée et rejetée. Ne pas fabriquer des tâches, compteurs ou statuts.
5. La fenêtre « Terminer la tâche » garde son commentaire, les documents, images et caméra autorisés et les validations métier existantes, puis ferme seulement après succès ; la fenêtre est accessible au clavier.
6. Conserver l'authentification, le verrou de module, les services métier, l'accès individuel/équipe, les erreurs et la logique de temps. Prévoir chargement, vide, filtre vide et erreur sans confondre une panne avec une liste vide.

## Formes et interdits

- Jetons de la charte, papier, contours d'encre, ombres dures et statuts écrits. Aucun nouveau droit, changement de schéma ni action métier fictive. Les couleurs ne sont pas l'unique information.
- Pas de navigation administrateur ni sélection d'entreprise. Les pièces jointes restent des données réelles et les exemples de la maquette ne sont pas intégrés.
- Formes de la maison : champs cadres, boutons contour et pleine, badges lisibles, carte de message et dialogue de 560 px maximum avec deux actions principales.

## Recette

- Le cadre bogolan entoure entièrement le titre ; logo et navigation employé sont identiques au tableau de bord.
- Filtres, statuts, temps, équipe, exigences, commentaires et pièces jointes reflètent les données réelles.
- Chaque action appelle le même service et conserve les conditions de statut et les erreurs ; la fenêtre conserve les trois types de preuve autorisés.
- Vérifier chargement, vide, erreur, rafraîchissement, petits écrans et thèmes clair/sombre.
- Captures réelles clair/sombre à 1440 px et mobile requises avant revue visuelle et fusion.

## Résultat

- Tests ciblés : 133 réussis (dont six pour cette page) ; suite complète : 233 fichiers et 3 309 tests réussis. Compilation et porte ESLint réussies, avec avertissements existants.
- Audit global : non conforme C1, C9 et C10 sur la dette existante ; C3, C4, C5 et C7 nécessitent une revue manuelle.
- Captures à 1440 px clair/sombre et à 390 px : `docs/captures/mes-taches/`. Elles utilisent un employé et des tâches fictifs, avec réponses réseau simulées. Pas de débordement horizontal mesuré. Le cadre et les statuts textuels sont visibles, sans texte sur le motif ; le rendu doit encore être confirmé par le fondateur et en session réelle.
- La liste utilise des boutons contour pour ne pas multiplier les actions de poids maximal ; la confirmation de la fenêtre est la seule action pleine affichée quand elle est ouverte.
