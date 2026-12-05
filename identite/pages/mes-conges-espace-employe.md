# Fiche — Mes congés de l'espace employé

## Références

- Route `/employee/conges` ; première maquette choisie : `maquettes/espace-employe-mes-conges.png` (locale, hors dépôt). Les noms, types, priorités, soldes, dates et textes de cet exemple ne sont pas des données réelles ni de nouveaux champs.
- Références : `identite/CHARTE.md`, `identite/DECISIONS-ENTERINEES.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `src/styles/tokens.css`, fiches « Mes tâches » et tableau de bord employé.
- Coque du tableau employé et cadre bogolan sur les quatre côtés du titre, selon la maquette validée ; plaque intérieure, sans texte sur le motif.

## Structure et métier conservé

1. Navigation employé conditionnelle, logo, profil, thème et déconnexion ; accès et module congés inchangés.
2. En-tête « Mes congés », actions existantes jours fériés et nouvelle demande.
3. Quatre soldes calculés réels : acquis, pris, en attente et restant, plus information de calcul disponible. Un échec ou un chargement ne devient pas un zéro fictif.
4. Panneau des jours fériés non travaillés ; filtres toutes, en attente, approuvées, refusées ; liste en cartes horizontales à trois zones, sur mobile empilées. Afficher les types, dates et durées calendaires, motifs, commentaires de décision et dates de soumission réellement disponibles. Aucun titre ou priorité inventé.
5. Voir et télécharger le justificatif existant ; annulation uniquement des demandes en attente avec confirmation et traitement existant.
6. Formulaire de demande : types existants, dates, motif facultatif, justificatif PDF/JPG/PNG/WebP jusqu'à 5 Mo, décompte calendaire et ouvré, fériés de la période, validation et notification existantes. Ne pas modifier les règles de calcul ou autorisations métier.
7. États de chargement, d'erreur et vide distincts ; dialogue accessible au clavier, thèmes clair et sombre.

## Formes et vérifications

- Utiliser jetons de charte, statuts textuels et boutons du kit ; une action principale de poids maximal, aucune donnée ni action inventée.
- Tester les soldes, erreurs, filtres, différents états de demandes, formulaire, annulation, documents, jours fériés et permissions. Captures clair/sombre à 1440 px et mobile ; préciser si les données des captures sont simulées.

## Résultat

- Suite complète : 234 fichiers et 3 316 tests réussis ; 22 tests ciblés espace employé et 111 tests jours fériés réussis. Après ajustement d’affichage, les sept tests de la page sont à nouveau réussis. Build et porte ESLint réussis (avertissements existants).
- Audit strict global non conforme C1, C9 et C10 sur la dette existante du dépôt. C3/C4/C5/C7 requièrent une revue ; aucun texte ne recouvre le cadre et les statuts sont écrits.
- Captures clair/sombre 1440 px et mobile 390 px dans `docs/captures/mes-conges/` : employé, demandes et réponses réseau fictifs ; pas de débordement horizontal observé. Vérification à poursuivre en session employé réelle.

## Correctif — lecture du solde employé

- Le portail calcule le solde en lecture seule : il ne tente plus d'écrire dans `employee_leave_balances`, écriture réservée à l'administration. Le recalcul administrateur conserve son écriture.
- La fonction `encheck_employee_leave_config` ne renvoie que les quatre paramètres de congés de l'entreprise de l'employé authentifié actif, sans ouvrir la table de paie. Les échecs de chargement des fériés ou du report restent visibles plutôt que de produire un solde fictif.
- Migration `20261202000001_employee_parametres_conges.sql` appliquée à la base connectée. La correspondance avec le compte employé testé a été vérifiée au niveau SQL ; la validation dans une vraie session navigateur reste à faire après déploiement.
