# Fiche — Heures supplémentaires de l'espace employé

## Références

- Route `/employee/heures` ; option 2 choisie : `maquettes/espace-employe-heures-supplementaires.png` (locale, hors dépôt). Les données et règles de calcul de la maquette sont fictives et ne font pas autorité.
- Références : `identite/CHARTE.md`, `identite/DECISIONS-ENTERINEES.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `src/styles/tokens.css`, fiches du tableau de bord, Mes tâches et Mes congés.
- Coque employé du tableau de bord ; en-tête inspiré de la maquette, avec une bande Aso-oké sans texte, conformément à la charte pour les heures supplémentaires. La bande remplace le cadre bogolan de la maquette pour respecter la charte.

## Structure et métier

1. Navigation employé conditionnelle, logo, profil, thème, déconnexion, authentification et verrou de fonctionnalité existants.
2. Titre et navigation mensuelle précédente/suivante ; ne pas inventer de changement de mois futur ni d'action.
3. Quatre mesures existantes : total travaillé, heures supplémentaires, jours travaillés et jours avec heures supplémentaires. En cas de chargement ou d'erreur, ne pas afficher des zéros comme des données.
4. Détail mensuel : date, arrivée, départ, durée travaillée et heures supplémentaires, référence contractuelle, taux et jour férié lorsqu'ils existent ; total de période. Les chiffres et seuils de l'image ne doivent pas être introduits en dur. Conserver le moteur central et la logique des pointages sans changer la paie.
5. Section « Mes pauses » existante : une pause par ligne, date, horaires, durée et anomalie ou en cours, total et note ; elle reste masquée s'il n'y a pas de données ou en cas d'erreur. Ne jamais montrer la cause de fermeture réservée à l'administration. La section existante ne dépend pas du sélecteur de mois : ne pas la présenter comme mensuelle.
6. États distincts de chargement, erreur et vide ; thèmes clair/sombre, mobile ; conserver les permissions et utiliser les données réelles.

## Vérifications

- Tests de calcul, chargement, erreurs, navigation des mois et historique, pauses et permissions ; pas de seuil légal ou taux inventé.
- Captures clair/sombre à 1440 px et mobile : indiquer si les données sont simulées et vérifier l'absence de débordement.

## Résultat

- Implémentation en cours de validation : navigation UTC, moteur de calcul et historique des pauses conservés ; erreurs et réponses tardives traitées explicitement. Le sélecteur n'affecte pas l'historique des pauses.
- Suite complète avant ajout du dernier test ciblé : 237 fichiers et 3 328 tests réussis ; tests ciblés supplémentaires : 11 réussis. Build réussi ; porte ESLint : 0 erreur, 7 avertissements préexistants.
- Audit global `npm run charte -- --strict` : échec C1, C9 et C10 sur le dépôt (3 800 couleurs, 105 ombres, 307 rayons). Cette porte reste bloquante ; ne pas fusionner en l'état.
- Captures clair/sombre à 1440 px et contrôle mobile non réalisés : navigateur non disponible dans cet environnement. Revue visuelle encore nécessaire.
- Lectures des droits Supabase et des politiques effectuées, sans modification de la base ; les tests de la page simulent les données et ne prouvent pas l'accès avec une vraie session employé. Validation des horaires, réglages et fériés sous RLS requise.
- Les limites préexistantes du regroupement UTC et des pointages aux frontières de mois restent inchangées ; ce travail ne modifie pas le calcul de paie.
