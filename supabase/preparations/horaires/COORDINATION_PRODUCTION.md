# Semaine personnalisable — état et blocages de livraison

## Décision actuelle : pas de bascule

Le prototype et les parcours de recette ne sont pas déployés. Les fonctions SQL
n'ont pas de droits d'exécution client et les routes publiques n'activent pas
le mode interne. Aucun marqueur d'entreprise n'a été inséré. Il est dangereux
d'activer le système pour une entreprise avant de rendre cohérents tous ses
clients et les calculs : cela pourrait notamment donner une pause ou un total
erroné sans que l'utilisateur en soit averti.

## Ce qui est prêt pour une recette locale

- Éditeur partagé à sept jours, date d'effet et copie sélective ; Planning et
  fiche y accèdent dans un mode interne non activé, y compris pour préparer le
  brouillon d'une nouvelle personne. Sa sauvegarde après création est séparée.
- Exception datée future, suppression par nouvelle version, contrôle
  optimiste et réactualisation ; pas de changement de l'horaire habituel.
- Lectures groupées à date avec coupure future par entreprise et refus des
  horaires inconnus ; prototypes de photographie et de gardes SQL privées.
- Tests locaux incluant PGlite. Ils n'établissent pas les droits réels, les
  transactions concurrentes réelles ni la compatibilité avec les appareils.

## Blocages qui concernent les équipes dépendantes

| Périmètre | État exact | Travail avant activation |
| --- | --- | --- |
| Nouvelle fiche | Un brouillon versionné existe dans le mode interne ; sa sauvegarde suit la création de la personne dans un second appel et les échecs sont signalés. | Tester le parcours complet et la reprise des échecs, décider si une transaction atomique est requise ; traiter les paramètres initialement inconnus et la date minimale parfois trop restrictive. |
| App Pointage Flutter | La branche `main` inspectée au commit `78d8ca7c5069b1f022237e50cded1c1184a15e48` utilise encore `encheck_pause_prevue`. Elle met en cache par salarié et jour ; hors ligne ou sur erreur elle renvoie `trouvee: false`. | Migrer les parcours salarié et borne vers des appels authentifiés compatibles avec la coupure, distinguer indisponible / repos / sans pause, gérer le cache et tester mise à jour ainsi qu'anciens appareils. Aucun changement Flutter n'a été effectué dans ce dépôt. |
| Cache Pointage | La clé actuelle ne comprend ni entreprise ni version ; le cache est relu même en ligne au cours de la journée. Une correction peut donc rester invisible. | Définir la durée de vie, l'invalidation après correction ou changement de périmètre, et le comportement hors ligne ; ne pas transformer une absence de données en absence de pause. |
| Calculs et page Pointages | Les adaptateurs de lectures et heures attendues sont expérimentaux ; les paramètres de bascule et tolérance, les frontières et les autres lecteurs ne sont pas harmonisés. | Relier et vérifier l'ensemble du moteur et des écrans avant toute utilisation opérationnelle ou paie. |
| Base et droits | Le 8 novembre 2026, contrôle en lecture seule : `encheck_pause_prevue` est `SECURITY DEFINER`, exécutable par `anon` et `authenticated` ; aucune fonction `encheck_semaine_%` n'était présente en production. | Revue sécurité, concurrence réelle, sauvegarde et retour arrière, tests de comptes et jetons légitimes, isolation entreprises et plan de retrait de l'ancien accès. Ne pas révoquer l'ancien accès avant migration des clients. |
| Anciens clients | Une date future ne suffit pas à invalider un cache déjà rempli ni à mettre à jour un appareil ancien. | Organiser l'inventaire / mise à jour ou un mécanisme serveur de compatibilité sûr, puis vérifier explicitement les appareils encore en circulation. |
| Transferts, nouveaux salariés, modèles | La reprise et les gardes sont des prototypes conservateurs et peuvent bloquer les opérations anciennes ; la création de nouveaux modèles et le transfert historisé ne sont pas finalisés. | Compléter et tester les parcours avant de préparer les migrations définitives. |

## Recette limitée de production, en dernier recours

Après résolution des blocages et revue des migrations, définir une entreprise et
des comptes de test autorisés, une sauvegarde vérifiée, un retour arrière
praticable et une fenêtre. Tester d'abord les refus et l'isolation, puis une
semaine future, une exception, une correction concurrente, la fiche, le
pointage salarié et borne, un redémarrage et le hors-ligne. Vérifier les données
avant coupure et les calculs, puis documenter les résultats et donner une
validation explicite avant toute activation réelle. Les tests locaux actuels ne
valent pas validation de cette recette. Aucun test d'écriture en production
n'a été effectué pour cette fonctionnalité.
