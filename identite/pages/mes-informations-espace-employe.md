# Fiche — Mes informations, espace employé

## Identité

- Route `/employee/informations` : ouverte à l'employé connecté, sans verrou de fonctionnalité.
- Le fondateur demande de retravailler la page et son affichage dans la barre latérale, dans la continuité des pages employé ; la fiche est rédigée avec son accord.
- Références : `identite/CHARTE.md`, `identite/DECISIONS-ENTERINEES.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `identite/fiche-page-TEMPLATE.md`, `src/styles/tokens.css`, kit planche 24, `maquettes/choix-informations-employe-1.png` (registre déjà retenu ; exemples fictifs).
- À la demande du fondateur, le bogolan encadre le bloc supérieur, sans texte sur le motif ; le registre ne porte plus de bande. Palette de jetons, thème clair et sombre.

## Structure et métier conservés

1. Coque partagée de l'espace employé, navigation conditionnelle et entrée « Mes informations » toujours visible, profil, thème et déconnexion ; lien actif sur la bonne page.
2. Titre, sous-titre, retour au tableau de bord, registre, nombre à consulter et bouton actualiser.
3. Tableau des informations réellement adressées à l'employé : date, texte figé émis, valeurs avant/après, état et action ; une valeur inconnue est un tiret. Pas d'événements inventés à partir de la maquette.
4. « J'ai lu » marque uniquement l'information choisie par l'employé connecté ; date et identité viennent de la base. Conserver l'information et sa première date de consultation. Marquer comme consultée ne signifie pas accepter un réglage.
5. États chargement, erreur, vide et données distingués, notamment ne pas annoncer « Tout est lu » sur erreur ou avant la fin du chargement. Garder la reprise en cas d'échec.
6. Sur mobile, préserver la lisibilité et toutes les colonnes ; défilement accessible si nécessaire. Aucun statut par la couleur seule.

## Formes et interdits

- Jetons de la charte, contours d'encre, ombres dures, texte lisible, tampon pointillé, tableau à filets ; action de lecture et actualisation en boutons contour.
- Pas de nouveaux réglages, filtres, compteurs ou données fictifs, pas d'écriture de données autre que la RPC de consultation existante ; accès fondé sur la session employé.
- V1 reconnaissable, V2 hiérarchie des actions, V3 trois niveaux de lecture, V4 objets du kit, V5 lisibilité du registre avec de nombreuses lignes.

## Vérifications

- Tests de lecture, marquage, erreurs, actualisation, absence de données, protection, thème et navigation ; données simulées distinguées d'une vraie session/RLS.
- Build, lint, audit strict et captures 1440 px clair et sombre ; vérifier le mobile et l'absence de débordement global.

## Résultat

- La coque commune remplace l'ancienne navigation, la page active est signalée ; le registre, les textes et l'action « J'ai lu » sont conservés. Les états erreur et chargement ne disent plus « Tout est lu » ; actualisation et autres lectures sont suspendues pendant un marquage, et une réponse sans date n'est pas présentée comme une confirmation.
- Suite complète avant ajout des deux derniers tests ciblés : 239 fichiers / 3 341 tests réussis. Après ajout : 42 tests ciblés réussis, dont les cas de chargement et de marquage concurrent. Build réussi ; porte ESLint : 0 erreur, 7 avertissements préexistants.
- Captures clair et sombre à 1440 px : `docs/captures/mes-informations-employe-clair.png` et `docs/captures/mes-informations-employe-sombre.png`. Données et réponse RPC simulées, pas de session employé réelle ; à 390 px le tableau est défilable et la page ne déborde pas. Navigation, thème et lecture ont été contrôlés en navigateur.
- Audit strict global toujours NON CONFORME, sur la dette préexistante : C1 3 720 couleurs, C9 105 ombres, C10 307 rayons. Aucun de ces écarts n'est ajouté par la nouvelle feuille. Validation de l'accès réel et du marquage sous RLS encore nécessaire.
- Vérification de la base active en lecture seule, avec identité SQL simulée et transaction annulée : la RPC de lecture renvoie les 4 informations du compte testé, une autre identité sans information en voit 0, et une tentative de marquer l'information d'autrui est refusée. Ce ne sont pas des sessions JWT réelles ni un essai de marquage sur une information réelle.
- Les trois RPC avaient un droit d'exécution explicite pour `anon` malgré la révocation à `public`. La migration `20261203000001_informations_revoquer_anon.sql` le retire ; elle a été appliquée à la base active et les droits `anon`, `authenticated`, `service_role` ont été revérifiés. 55 tests ciblés réussis, dont 13 tests SQL PGlite (données fictives et privilèges). Un test fonctionnel avec une vraie session employé reste nécessaire.
- L'audit strict est inchangé : les 3 720 occurrences C1 se trouvent dans 167 fichiers ; corriger globalement suppose de reprendre d'autres pages et documents, chacun selon sa fiche et les décisions applicables. Une substitution automatique de couleurs, ombres ou rayons pourrait altérer l'interface ou les documents générés ; aucun contournement du vérificateur ni remplacement en masse n'a été fait.

### Retouche du cadre supérieur

- À la demande du fondateur : bande du registre retirée et motif déplacé autour des quatre côtés du bloc supérieur, comme sur « Mes horaires » ; aucun texte sur le motif, aucune modification du registre ou des actions.
- 43 tests ciblés réussis ; build réussi ; porte ESLint 0 erreur et 7 avertissements préexistants. Audit strict global inchangé : C1 3 720 occurrences, C9 105 ombres, C10 307 rayons.
- Captures clair et sombre à 1440 px actualisées avec session et RPC simulées ; contrôle navigateur à 390 px sans débordement global, tableau défilant et action de lecture simulée. Pas de validation avec une vraie session employé.

### Vérification d'adresse pour le résumé quotidien — en préparation

- Le fondateur a autorisé l'ajout d'une adresse personnelle vérifiée pour le résumé quotidien, indépendamment de l'identifiant technique de connexion. Cette demande étend l'interdit de nouveaux réglages ci-dessus pour ce seul usage ; le registre et sa lecture restent inchangés.
- L'adresse ne doit recevoir de résumé qu'après confirmation, être liée à la session, à la fiche employé et à l'entreprise, et perdre sa confirmation lors d'un changement. Aucune adresse de la fiche non vérifiée ne fait foi.
- La confirmation et l'envoi restent à implémenter et à tester, notamment expiration et usage unique du lien, limitation des demandes, isolation des entreprises, modification et révocation d'adresse, et absence d'envoi pendant les tests. Prévoir états accessibles, captures clair/sombre/mobile et contrôles RLS réels avant déploiement.

- Phase de test : composant de saisie et vérification déployable séparément, courriel de confirmation lié à la session employé et valable 30 minutes. Le texte précise que le résumé dépend de l’activation par l’entreprise et de la disponibilité du service. Tests UI, SQL simulé et fonction serveur simulée réussis ; le parcours complet avec une vraie session et les captures de cette modification restent à vérifier.

### Courriel de confirmation — demande de mise en forme

- Le fondateur demande d'habiller le courriel de confirmation en brut adouci à double feutre. Le lien, sa durée de 30 minutes, son usage unique, l'obligation de session employé et la version texte restent inchangés. Un seul bouton d'action, texte lisible sans images, mise en page adaptable en courrier HTML ; aucune donnée personnelle additionnelle.
- Les couleurs inline nécessaires aux clients de messagerie sont dérivées automatiquement des jetons de `src/styles/tokens.css` ; leur copie générée doit être vérifiée par test. Les clients qui retirent les styles conservent le contenu et le lien.

- Résultat : courriel HTML et texte alternatif avec lien identique et contrôles conservés ; couleurs projetées depuis les jetons. Tests automatisés de contenu et d'échappement, sans véritable envoi. La présentation peut varier selon le logiciel de messagerie ; captures et revue réelle dans les clients de courriel non effectuées.
