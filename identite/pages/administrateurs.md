# Administrateurs — fiche de page

## Contrat — 8 novembre 2026

- Route `/admins`, réservée au super-administrateur vérifié par le serveur. Motif attribué : appliqué d'Abomey. Références : `CHARTE.md`, décisions D-001, D-003 à D-006, D-016 à D-020, planche 24 et `PROTOCOLE-IMPLEMENTATION.md` ; jetons dans `src/styles/tokens.css`.
- Garder les comptes actifs et inactifs, les recherches, filtres, indicateurs, fiche détaillée, panneau de sélection, invitations, droits, sécurité, journal et leurs validations serveur. Ne modifier aucune règle de compte, de MFA, de permissions ni aucune donnée réelle pour les vérifications.
- Rendre la sidebar partagée et son rail avec sélection d'entreprise, déconnexion et thème global. La sélection du rail change le contexte partagé, pas le filtre explicite du répertoire ; ce dernier garde son comportement actuel.
- Retirer les raccourcis de cette page et la bascule de thème de son en-tête ; préserver le lien « Mon compte ». Retirer les bandes autonomes de haut et de bas et entourer le bloc supérieur du motif Abomey, sans déformation ni texte sur le motif.
- Préserver les états chargement, erreur, vide et formulaires, le clavier, le mode sombre et le téléphone. Ne pas affecter `Mon compte`, qui partage la feuille de styles.
- Utiliser les jetons et formes existants ; pas de nouvelle couleur codée en dur, ni ombre floue ni statut exprimé par la couleur seule. Une action principale par zone d'en-tête. Vérifier l'absence de débordement et les quatre côtés du cadre en clair, sombre et mobile.

## Résultat

- Sidebar et rail partagés rétablis, frise d'Abomey autour de l'en-tête ; raccourcis, bouton de thème de page et bandes autonomes retirés. Les routes, filtres et protections des comptes restent inchangés.
- Vérifications Chromium avec données simulées en clair et sombre à 1440 px et mobile à 390 px : cadre visible sur ses quatre côtés, sans débordement ; sélection d'entreprise et ouverture/fermeture des fiches et de l'invitation. Captures : `docs/captures/administrateurs-cadre-clair.png`, `administrateurs-cadre-sombre.png`, `administrateurs-cadre-mobile.png`. Aucune donnée réelle modifiée.
- 3 629 tests réussis ; build réussi ; porte de lint CI sans erreur et 7 avertissements préexistants. L'audit strict global reste en échec sur C1/C9/C10, à 3 686 couleurs en dur, 104 ombres floues et 307 rayons hors liste : dette préexistante inchangée. Les vérifications navigateur n'utilisent pas une session réelle.

## Reprise complète — brut adouci et double feutre

- Demande : reprendre toute la page, et non seulement le cadre et le rail, en papier brut adouci et double feutre ; garder le cadre Abomey, le rail, tous les comptes, les filtres, rôles, journaux, invitations, fiches et protections. Aucun changement de données ni de règles serveur.
- Indicateurs, tableau, panneau latéral, champs, actions et fenêtres reprennent les jetons de la charte et la grammaire `identite/CARTE-POST-IT.md`. Vérifier en clair, sombre et mobile, avec comptes simulés et sans écritures réelles ; préserver les états chargement, erreur, vide et les parcours au clavier.

### Résultat de la reprise

- Indicateurs en notes à colle et pli, titre au double feutre, registre et panneau en papier, commandes et fiche harmonisées. Cadre Abomey et coque préservés ; aucune modification des droits ou données.
- Chromium avec comptes simulés : clair, sombre (1440 px) et mobile (390 px), sans débordement horizontal ; sélection et ouverture/fermeture d'une fiche. Captures `docs/captures/admins-brut-{clair,sombre,mobile}.png`. Pas de session réelle ni d'écriture.
- 3 652 tests réussis avec variables Supabase fictives, build et lint CI réussis ; audit strict global inchangé en échec (C1/C9/C10 : 3 686 couleurs en dur, 104 ombres floues, 307 rayons hors liste).
