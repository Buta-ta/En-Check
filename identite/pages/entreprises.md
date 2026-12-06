# Fiche — Entreprises et abonnements

## Identité et périmètre

- Route principale `/entreprises`, registre réservé au super-administrateur par la page ; l'ancienne adresse `/abonnements` reste protégée et redirige vers la vue intégrée.
- Le fondateur demande de réunir « Abonnements » dans « Entreprises » et de retravailler les deux ; il a confirmé la page de gestion des entreprises et autorisé cette fiche.
- Références : `identite/CHARTE.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `identite/DECISIONS-ENTERINEES.md`, `src/styles/tokens.css`, `src/pages/Entreprises.jsx`, `src/pages/Abonnements.jsx`, `src/services/featureService.js`. Motif Korhogo existant, pas de second motif.

## Structure et métier à préserver

1. Registre existant : recherche, cartes et détails, identité, pays fiscal, modules, licence, compteurs, ajout, modification, retrait et accès aux administrateurs. Conserver les champs et validations, les thèmes et le retour.
2. Une vue intégrée « Abonnements » et un accès depuis chaque fiche d'entreprise ; l'ancien lien continue d'ouvrir cette vue. Ne plus avoir deux entrées séparées dans la navigation.
3. Pour chaque entreprise, y compris les entreprises inactives que l'ancien écran affichait : plan, options explicites, options incluses dans le plan, modules et accès, date d'expiration et avertissement sur les désaccords ; aucun abonnement existant ne doit disparaître.
4. Les plans et options continuent d'écrire uniquement dans `abonnements`. Les modules continuent d'être modifiés via la fiche entreprise ; une option payante nécessite les deux, et un abonnement expiré ferme l'accès. Ne pas confondre `license_type` et `plan`.
5. L'accès commercial reste réservé au super-administrateur ; les règles RLS restent autoritaires. Pas d'écriture ni de migration des abonnements existants à l'ouverture ; pas de données fictives dans la page.
6. États chargement, erreur, vide, absence d'abonnement, sélection d'une entreprise et enregistrement ; éviter les écritures simultanées depuis l'écran. Préserver les parcours de création et de modification d'entreprise.

## Formes et recette

- Jetons de charte, contours d'encre, ombres dures et mots explicites pour les états. Thèmes clair/sombre, tableau d'options défilable sur mobile ; contrôles accessibles au clavier.
- Vérifier le chemin ancien, les permissions, la séparation modules/abonnements, plans inclus, options, expiration, entreprises inactives et erreurs. Aucune validation réelle de la base ni modification de production sans contrôle distinct.
- Mesurer audit strict et lint, build, tests ciblés ; captures clair et sombre en 1440 px et vérification mobile avec données simulées.

## Résultat

- La vue commerciale est intégrée au registre ; chaque fiche ouverte y mène en filtrant son entreprise et l’ancienne route redirige vers elle. L’entrée séparée de navigation est supprimée.
- Plans issus du service métier ; options ajoutées distinguées des options incluses, module et expiration visibles. L’écran n’écrit que dans `abonnements`, interdit les écritures simultanées depuis la vue et vérifie que la base a renvoyé une ligne.
- Suite complète : 257 fichiers, 3 614 tests réussis (avant les tout derniers cas ajoutés), puis 9 tests d’intégration ciblés réussis sur la version finale. Build réussi ; lint CI : 0 erreur, 7 avertissements préexistants. L’audit strict global reste en échec sur C1, C9 et C10, dette existante du dépôt.
- Captures à 1440 px : `docs/captures/entreprises-abonnements-clair.png` et `docs/captures/entreprises-abonnements-sombre.png`. Vérification mobile à 390 px : pas de débordement global, défilement du tableau, changement de vue, sélection et écriture simulée.
- Les captures et tests d’intégration utilisent des données et une API Supabase simulées ; les permissions et la RLS n’ont pas été vérifiées avec une vraie session ni une base réelle. Aucune modification de production effectuée.

## Correctif des droits d’abonnement

- La base appliquait une règle de rattachement à l’entreprise sans accès global pour le super-administrateur : les abonnements invisibles pouvaient être pris pour des abonnements absents, puis leur création ou modification était refusée.
- Migration `20261206100116_abonnements_super_admin` appliquée sur Supabase : lecture, création et modification pour le super-administrateur authentifié, sans retirer les gardes de session, MFA et rôle personnalisé. Les écritures directes par un administrateur ordinaire sont désormais refusées ; sa lecture des entreprises rattachées reste inchangée. Aucun abonnement existant n’a été modifié par la migration.
- Tests PostgreSQL isolés des RLS et tests de l’écran (création, modification, option, droits et gardes) ; contrôles complémentaires sur la base réelle avec identités et claims simulés dans des transactions annulées : lecture globale, insertion, mise à jour et refus d’écriture d’un administrateur ordinaire. Ce ne sont pas des tests avec le JWT réel de l’utilisateur ; une vérification dans son navigateur reste nécessaire.
- Interface inchangée, captures existantes toujours applicables. Build et lint CI réussis ; audit strict global toujours non conforme C1/C9/C10, dette existante.

## Reprise visuelle — brut adouci

- Demande : retravailler l’ensemble de la page Entreprises, registre, détails, formulaires et vue Abonnements, en peau brut adouci et double feutre, sans changer les données ni les règles de gestion.
- Composition : conserver le motif Korhogo assigné, le registre et son panneau, les deux vues, les raccourcis et toutes les actions ; reprendre l’en-tête, les cartes, les champs, les boutons, les panneaux et les fenêtres en papier, contours francs et ombres dures, selon `identite/CARTE-POST-IT.md` et les jetons de la charte.
- Recette : thèmes clair et sombre, mobile, recherche, dépliage, formulaire complet, navigation vers les abonnements et états de chargement/erreur, avec données simulées ; ne pas écrire de données réelles ni modifier les politiques d’accès.

### Résultat de la reprise visuelle

- Registre, détails, formulaires et abonnements remis en papier : encres issues des jetons, têtes soulignées au double trait, cartes post-it à bande de colle et pli, fenêtres à double feutre sans flou. Le motif Korhogo et les parcours existants sont conservés.
- L’indication erronée « chaque module est facturé » est remplacée par la distinction entre module et abonnement ; la bascule de thème indique désormais l’action proposée.
- Captures à 1440 px : `docs/captures/entreprises-brut-clair.png`, `entreprises-brut-sombre.png`, `entreprises-brut-abonnements-clair.png`, `entreprises-brut-abonnements-sombre.png`, `entreprises-brut-formulaire-clair.png` et `entreprises-brut-formulaire-sombre.png`. Navigation, dépliage, fenêtre et modification d’option essayés en navigateur sur données simulées ; à 390 px, la page ne déborde pas et le tableau défile dans sa région.
- Suite complète : 258 fichiers et 3 623 tests réussis ; test ciblé final du registre : 27 réussis. Build réussi ; porte lint : 0 erreur, 7 avertissements préexistants. Audit strict global toujours en échec C1/C9/C10 : 3 686 couleurs en dur, 104 ombres floues, 307 rayons hors liste dans le dépôt (contre 3 720 / 105 / 307 auparavant). Aucune base réelle ni politique d’accès modifiée pour cette refonte.

## Retouche demandée — cadre, rail et abonnements repliables

- Retirer les raccourcis et le bouton de thème de l’en-tête ; le thème reste disponible dans la barre latérale partagée. Remettre la coque admin avec son rail et son sélecteur d’entreprise.
- Déplacer le motif Korhogo existant autour du seul bloc supérieur, sans texte sur le motif ; retirer les bandes autonomes en haut et en bas de page.
- Chaque fiche d’abonnement devient pliable et dépliable au clavier. Son état d’ouverture est mémorisé dans le navigateur, séparément pour chaque administrateur et entreprise ; aucun plan ni option n’est modifié par le pliage. Les changements commerciaux continuent d’être enregistrés dans Supabase comme auparavant.

### Résultat de la retouche

Cadre Korhogo sur les quatre côtés du bloc supérieur, rail et sidebar partagés, raccourcis et commande de thème retirés de la page. Chaque abonnement peut être replié indépendamment ; l'état est local au navigateur et à l'administrateur. Captures sur données simulées : `docs/captures/entreprises-rail-cadre-clair.png`, `entreprises-rail-cadre-sombre.png`, `entreprises-rail-cadre-mobile.png`, et les trois captures `entreprises-abonnements-replies-*`. Aucune donnée réelle n'a été modifiée lors de cette vérification.

Vérifications : 3 626 tests réussis ; build réussi ; porte de lint CI sans erreur (7 avertissements existants). Le lint complet reste en échec sur la dette du dépôt (283 erreurs et 64 avertissements). L'audit strict global reste non conforme sur C1, C9 et C10, avec les mêmes comptes que précédemment : 3 686 couleurs, 104 ombres et 307 rayons ; aucune validation réelle d'une session navigateur n'a été effectuée.
