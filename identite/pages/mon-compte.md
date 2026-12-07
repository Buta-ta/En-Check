# Mon compte — fiche de page

## Contrat — 8 novembre 2026

- Route `/mon-compte`, accessible aux administrateurs après contrôle de la session par le serveur. La page et Administrateurs partagent des composants et une feuille de styles : limiter la reprise aux deux pages demandées.
- Demande : peau « brut adouci » et double feutre sur l'ensemble du compte personnel, cohérente avec le registre Administrateurs et `identite/CARTE-POST-IT.md`. Garder le motif Abomey, les parcours de retour et les commandes de navigation et de thème existants.
- Conserver les trois rubriques Profil, Sécurité et Préférences et leurs champs, états, contrôles, messages et écritures : photo et recadrage, profil, vérification MFA, mot de passe, e-mail, sessions, alertes, préférences, droits et diagnostic. Ne pas changer les autorisations ou les données réelles.
- Papier, encre, traits, espacements et états issus des jetons `--charte-*`, aucune couleur ajoutée en dur, aucune ombre floue ; titres lisibles au double feutre, cartes à bande de colle et pli sans contenu rogné, fenêtres et panneaux en papier. Garder les mots des statuts et une hiérarchie d'actions lisible, y compris en mode sombre et au clavier.
- Recette : captures clair/sombre à 1440 px et mobile ; contrôler les trois onglets, défilement et champs, formulaires et navigation sur données simulées, sans écriture réelle ; tests existants, build, lint CI, audit strict et résultat documenté.

## Résultat

- Panneaux papier à bande de colle et pli, titres à double trait, champs et commandes en jetons ; motif et navigation existants préservés. Le sélecteur de photo est maintenant accessible au clavier.
- Un défaut préexistant empêchait l’affichage des préférences chargées : import manquant du sceau corrigé et couvert par un test. Aucune règle d'accès ni donnée réelle modifiée.
- Chromium avec identité et services simulés : profil, sécurité et préférences ouverts en clair, sombre (1440 px) et mobile (390 px), sans débordement horizontal. Captures `docs/captures/compte-brut-{clair,sombre,mobile}.png`. Les opérations sensibles et une session réelle n'ont pas été validées dans le navigateur.
- 3 652 tests réussis avec variables Supabase fictives ; build et lint CI réussis (7 avertissements préexistants). Sans ces variables, 22 suites ne démarrent pas. Audit global C1/C9/C10 toujours en échec : 3 686 couleurs en dur, 104 ombres floues et 307 rayons hors liste, inchangés.
