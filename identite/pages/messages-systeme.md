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

## Correctif — suppression des notifications push

- La production dispose d'une politique RLS de suppression réservée au super-administrateur, mais le rôle connecté ne possède pas le droit SQL DELETE sur `push_logs`. Donner l'accès uniquement à une fonction bornée soumise à la RLS via un rôle non connectable ; conserver les gardes d'identité, session, MFA et rôles personnalisés. Ne pas accorder DELETE direct aux anciens clients, dont la suppression groupée est trop large.
- Une suppression individuelle doit confirmer qu'une ligne a effectivement été retirée. La suppression groupée ne doit viser que les entrées chargées annoncées dans la confirmation (période et limite comprises), sans toucher aux entrées anciennes ou non chargées. Signaler les résultats partiels et les échecs, et garder la confirmation « EFFACER ». Aucune suppression de données réelles pendant les vérifications.

### Résultat du correctif

- La suppression passe par une fonction bornée à 500 identifiants, exécutée par un rôle non connectable et sans contournement RLS. Les clients ne peuvent pas supprimer directement ; les contrôles de super-administrateur, session, MFA et droits personnalisés restent actifs. Les migrations appliquées en production sont `20261207144159`, `20261207144322` et `20261207144429`.
- La confirmation groupée précise qu'elle concerne les entrées chargées de la période, indépendamment des filtres ; les entrées plus anciennes ou non chargées sont conservées. Les résultats partiels, refus et réponses incertaines sont signalés dans l'interface.
- Vérification serveur sur lignes fictives dans des transactions annulées : suppression autorisée pour un super-administrateur simulé, refus sans session ; aucun historique réel effacé. Revendications simulées non signées : ce n'est pas un test de session utilisateur réelle. RLS, non-appartenance au rôle technique, absence de droit direct et droits anonymes vérifiés.
- 3 747 tests réussis, build et lint CI réussis (7 avertissements préexistants). Audit strict global inchangé et non conforme (C1/C9/C10). La page conserve ses captures de la reprise visuelle précédente.
