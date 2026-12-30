# Suppression manuelle des conventions — prototype non activé

Un prototype SQL est préparé hors migrations dans `supabase/preparations/conventions-suppression/prototype.sql`, avec des tests PGlite ciblés. Il ne doit pas être appliqué en production en l'état. Aucune suppression n'est disponible dans l'interface.

## Approche et limites

Après une décision de revue « envisager la suppression », une confirmation distincte déclenche une autorisation courte pour un document complet, son chemin vérifié côté serveur et son demandeur, sous contrôle entreprise, droits et MFA. Storage reste séparé de la base : le rapprochement indique « absence constatée » ou « à vérifier », jamais une preuve de qui a supprimé. Les métadonnées restent conservées. Le prototype bloque les nouvelles tentatives après rapprochement ; il ne traite pas encore les dépôts incomplets ni les opérations de reprise.

Les tests locaux vérifient notamment le refus sans revue, MFA, droits et tenant, la séparation des demandeurs, le changement de décision et le rapprochement. Ils simulent le stockage et l'identité ; ils ne valident ni le service Storage réel, ni le MFA réel, ni toutes les courses concurrentes.

## Avant toute activation

- Revoir et coordonner avec l'autre chantier les migrations, politiques réellement déployées et le modèle d'audit, y compris la conservation et la minimisation des métadonnées.
- Traiter la concurrence entre révocation, suppression Storage et rapprochement ; garantir qu'un état final n'est pas enregistré pendant une opération en vol. Vérifier également l'expiration et l'accès des rôles personnalisés.
- Prévoir idempotence des demandes, erreurs réseau, reprises, autorisations expirées et traitement manuel des dépôts incomplets sans suppression automatique.
- Concevoir l'interface de confirmation distincte, sans autorisation réutilisable par une autre personne ; tester les scénarios réels Storage, MFA et isolation avant déploiement.
- Aucune migration de production sans validation préalable. Aucun raccordement aux règles pays, au moteur ou aux conventions sans coordination.

## Autres chantiers

Le parcours RH demeure une saisie de faits et une somme sans conclusion juridique ni effet paie. Les textes et versions restent à vérifier sur sources fiables ; la piste Togo reste documentaire et non intégrée. Le raccordement au socle attend la coordination, puis l'extension et les retours utilisateurs se feront progressivement.
