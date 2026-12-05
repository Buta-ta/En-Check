# Fiche — Mes horaires, espace employé

## Identité et décision

- Route : `/employee/horaires` ; accès conditionné à la fonctionnalité planning et à la session employé.
- Le fondateur refuse les nouvelles propositions et demande de conserver la disposition existante, en la rhabillant en brut adouci et double feutre, avec le bloc supérieur entouré de bogolan. Voir D-023 : ce choix est limité à l'espace employé ; le Planning administrateur garde son Kuba.
- Références : `identite/CHARTE.md`, `identite/DECISIONS-ENTERINEES.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `identite/fiche-page-TEMPLATE.md`, `src/styles/tokens.css`, formes du kit (planche 24), modales D-020 (planche 27), `src/pages/employee/EmployeeHoraires.jsx` avant modification.
- Thèmes clair et sombre, au moyen des jetons ; aucune couleur écrite dans la page. Une seule toile et aucun texte sur le motif.

## Structure et métier à conserver

1. Coque employé harmonisée avec le tableau de bord, après correction demandée par le fondateur ; titre, boutons Calendrier/Semaine et unique action « Demander une modification » dans le bloc supérieur.
2. Chargement et absence de planning ; bandeau de demande en attente lorsqu'il existe.
3. Quatre tuiles existantes : horaires, pause, tolérance de retard et type de planning ; nom du planning.
4. À gauche, vue calendrier mensuelle navigable et sélection d'un jour, ou vue hebdomadaire ; à droite, jours fériés, détail du jour sélectionné et six dernières demandes.
5. Modale de demande existante : planning disponible ou horaires personnalisés, pause, jours et motif ; conserver validations, envoi et rafraîchissement. Ne pas inventer de données ni d'actions.
6. Petits écrans : garder toutes les commandes accessibles, grilles adaptables et défilement si nécessaire. États et statuts doivent rester lisibles en mots, pas en couleur seule.

## Formes et contraintes

- Jetons de `tokens.css`, texte 20/14/11 px, chiffres tabulaires, espacements 4–48 px, contours 2 px et ombres dures.
- Bouton principal plein, commandes secondaires contour, champs cadre, badges et messages ; modale D-020 avec fermeture clavier et deux actions au pied.
- Pas de seuils, de règles de calcul, de jours, de statuts ou de demandes inventés ; pas de couleurs ni ombres floues codées en dur.
- Le mode de consultation et l'envoi conservent les lectures, écritures, permissions et règles existantes.

## Recette

- V1 reconnaissable, V2 une action principale, V3 trois niveaux de lecture, V4 objets du kit, V5 tenue des listes et calendrier ; thèmes clair/sombre et mobile.
- Tests : accès, calendrier et changement de mois, semaine, sélection du jour, affichage des fériés et demandes, formulaire existant, envoi/erreur ; données simulées distinguées d'une validation réelle sous RLS.
- Vérifier build, lint, audit strict et captures de la page à 1440 px en clair et sombre avant fusion.

## Résultat

- Composition existante et coque employé conservées. Le bogolan entoure l'en-tête ; la sélection du jour est utilisable au clavier, et la modale rend le focus, accepte Échap et garde le focus à l'intérieur.
- Suite complète : 239 fichiers et 3 335 tests réussis ; les cinq tests spécifiques couvrent les deux vues, navigation, sélection, verrou, validation et envoi simulé. Build réussi et porte ESLint : 0 erreur, 7 avertissements préexistants.
- Captures avec données simulées, pas une session ni des données réelles : `docs/captures/mes-horaires-employe-clair.png` et `docs/captures/mes-horaires-employe-sombre.png`, 1440 px ; contrôle navigateur à 390 px : aucun débordement global, calendrier défilant ; modale et touche Échap contrôlées. Pas de validation des accès RLS avec une vraie session employé.
- `npm run charte -- --strict` reste NON CONFORME sur le dépôt : C1 3 720 couleurs en dur, C9 105 ombres floues, C10 307 rayons hors liste. Aucun de ces écarts n'est introduit par la nouvelle feuille ; la porte globale n'est pas satisfaite.
- Les comportements de chargement et de calcul préexistants sont conservés, notamment la distinction imparfaite entre absence de planning et certaines erreurs de lecture ; ce chantier est visuel et ne certifie pas les règles RLS.

## Correction de la navigation latérale

- La page utilisait encore l'ancienne coque sombre : elle utilise désormais la même navigation que le tableau de bord et les autres pages employé, sans changer le contenu métier ni les permissions.
- Tests avec la vraie coque : onglet actif, fonctionnalités visibles selon les droits, bascule de thème, navigation mobile, déconnexion, calendrier et demandes ; suite : 239 fichiers, 3 337 tests réussis ; build et lint réussis (7 avertissements préexistants).
- Captures clair et sombre 1440 px mises à jour avec données simulées ; navigateur également contrôlé à 390 px, sans débordement de la page, avec ouverture et fermeture du menu et bascule du thème. Aucune validation RLS avec une vraie session employé.
- Audit strict global toujours non conforme sur les écarts préexistants C1/C9/C10 ; aucun nouvel écart de cette nature introduit par la correction.
