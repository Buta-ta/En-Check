# Suppression manuelle : concurrence, reprise et dépôts incomplets

Document de conception, non activé. Le prototype SQL dans `supabase/preparations/conventions-suppression/` ne garantit pas ces propriétés : **ne pas l'appliquer en production**. Il n'y a ni suppression automatique ni autorisation de migration dans cette note.

## Point bloquant identifié

Une politique RLS peut voir une autorisation valide au début d'une requête Storage, tandis qu'une autre transaction révoque la décision ou constate encore l'objet. La suppression peut ensuite aboutir après la révocation ou après le rapprochement. Un simple `SELECT FOR UPDATE` dans la préparation ou une expiration ne sérialise pas la requête HTTP Storage et ne résout pas cette course. La vérification de présence ne doit donc pas être annoncée comme un résultat final tant qu'une opération peut encore être en vol. Les dépendances Storage internes, privilèges et politiques réelles devront être vérifiés avec le chantier socle ; ne pas contourner l'API Storage par une suppression directe SQL des métadonnées de l'objet.

## Contrat à réaliser et à valider

- La confirmation finale identifie clairement l'entreprise, le document, la version de la décision et le caractère irréversible. Elle est distincte de la revue et faite par une personne autorisée avec MFA ; le serveur construit le chemin exact depuis ses données, jamais depuis une entrée libre.
- Un identifiant d'opération unique est stable pour une même demande ; sa réémission par le même acteur et pour le même document retourne son état, sans nouvelle suppression. Un identifiant associé à une autre demande est refusé. Une seule opération non terminale par document, même sous appels concurrents ; conserver l'historique immuable des actions et transitions, sans contenu documentaire.
- Un mécanisme de sérialisation réellement partagé entre **décision, autorisation, suppression et rapprochement** est requis. Si Storage ne permet pas une telle garantie de bout en bout, interdire tout état final fondé sur une simple lecture concurrente et concevoir un protocole serveur à état incertain, limitation stricte des appels et vérification différée après extinction prouvée des opérations. Un délai supposé ou l'expiration d'un jeton n'est pas une preuve d'extinction.
- Toute modification de décision ou perte de droits avant l'envoi doit bloquer l'envoi. Définir explicitement la sémantique si elle survient pendant l'appel : pas de promesse de révocation immédiate sans garantie démontrée. Les contrôles entreprise, droits, MFA et acteur s'appliquent aux demandes, consultations sensibles et reprises.
- États distincts : préparation, appel en cours, résultat incertain, objet absent constaté, intervention humaine requise. Journaliser demandeur, décision/version, confirmation, transitions et horodatages serveur ; ne pas assimiler absence à une preuve de suppression par cet acteur. Après timeout, crash, réponse perdue ou erreur ambiguë : pas de nouvel appel aveugle, pas de succès déclaré. La reprise doit d'abord examiner l'état et les preuves disponibles.
- Aucune nouvelle autorisation ne doit être créée automatiquement après expiration, erreur ou intervention. La reprise humaine, si possible après rapprochement sûr, exige une nouvelle confirmation et préserve l'historique.

## Dépôts incomplets

La réservation, l'envoi et la finalisation ne sont pas atomiques. Présence ou absence de finalisation ne prouve pas à elle seule la présence ou l'absence du fichier. L'écran de revue devra distinguer réservation incomplète, objet vérifié présent, objet absent constaté et état indéterminé, sans révéler à une entreprise des objets d'une autre. Avant toute action, vérifier les dépôts en cours et interdire qu'une finalisation ou un nouvel envoi recrée un objet pendant ou après la suppression ; définir une fermeture atomique de la réservation et une stratégie pour les transferts déjà en vol. Si cette garantie n'est pas démontrée, l'opération reste en intervention humaine, sans effacement automatique.

## Vérifications à prévoir avant activation

Tester avec le service Storage et le MFA réels, en environnement approprié : double clic et demandes simultanées ; révocation avant et pendant appel ; rapprochement avant réponse ; expiration ; timeout suivi d'un succès tardif ; redémarrage du serveur ; réessai d'une même clé et collision ; changement de droits ou d'entreprise ; finalisation et envoi concurrents d'un dépôt incomplet ; conservation d'une trace lisible et absence de suppression d'un autre objet. Les tests SQL locaux seuls ne démontrent pas ces propriétés. Aucun déploiement de migration sans validation préalable.
