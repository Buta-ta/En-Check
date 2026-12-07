# Messages système — fiche de page

## Contrat — 8 novembre 2026

- Route `/system-messages`, réservée au super-administrateur par la route existante ; `/push-notifications` redirige vers l'onglet push. Motif existant : toile de Korhogo. Références : `CHARTE.md`, `PROTOCOLE-IMPLEMENTATION.md`, `CARTE-POST-IT.md` et jetons `--charte-*`.
- Reprendre la page comme Administrateurs et Mon compte : brut adouci, double feutre, notes à bande intérieure et pli sans rognage, papier et ombres dures ; remettre la coque et le rail partagés, retirer les raccourcis et le bouton de thème de la page. Encadrer le bloc supérieur du motif existant sans poser de texte sur le motif.
- Préserver les trois onglets annonces, notifications push et e-mails ; périodes, compteurs, listes, filtres, formulaires, ciblage, aperçu, confirmation, envois, suppression, historique, relance et export. Ne modifier aucune protection, règle d'accès ou donnée réelle.
- Garder le thème global, les statuts explicites, le clavier, les états vide, chargement et erreur. Palette et formes issues des jetons ; pas de nouvelles couleurs en dur ni ombre floue. Vérifier clair, sombre et mobile avec données simulées, sans envoi réel.

## Résultat

- Coque et rail partagés rétablis ; raccourcis et bouton de thème de l'en-tête retirés. Motif Korhogo autour de l'en-tête, chiffres en notes, double feutre, formulaires et panneaux en papier. Les trois parcours et les règles d'accès restent inchangés.
- Chromium avec données simulées : clair, sombre à 1440 px et mobile à 390 px ; les trois onglets s'ouvrent et aucun débordement horizontal n'a été constaté. Captures `docs/captures/messages-brut-{clair,sombre,mobile}.png`. Aucun envoi ni écriture réelle ; les sessions réelles n'ont pas été testées.
- Suite complète : 3 699 tests réussis ; 88 tests ciblés après ajout d'un test du rail. Build et lint CI réussis (7 avertissements existants). Audit strict global toujours non conforme : 3 686 couleurs en dur, 104 ombres floues et 307 rayons hors liste, inchangés.
