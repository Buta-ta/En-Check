# Bascule de l'index Paie — préparation et tests

La migration locale `20261223095000_paie_index_rectification_rpc.sql` transfère
la rectification historique vers une RPC soumise à la RLS, retire INSERT direct
aux rôles Auth, et remplace l'index complet par un index partiel vivant.
Les anciens clients qui insèrent directement seront refusés : ils doivent être
mis à jour. La bascule n'a pas été appliquée en production. Les tests de droits
ci-dessous simulent les identités et ne remplacent pas une recette Auth/MFA réelle.

Le chemin actuel de remise `publishPayrollBatch` utilise la RPC atomique
`encheck_paie_remettre_lot_v1`. Le dépôt contient aussi des écritures directes
(rectification historique et paiement) : elles ne montrent pas d'upsert sur la
clé historique, mais elles doivent être incluses dans l'inventaire. Les clients
externes, les onglets ouverts et les versions anciennes ne sont pas observables
à partir du dépôt. La présence d'une RPC ne prouve pas leur migration.

`bascule.sql` est un ancien prototype transactionnel, non exécuté en production. Son
attestation volontaire n'est pas une détection d'anciens clients. Avant de
l'activer : inventorier consommateurs et versions, migrer les écritures
concernées et empêcher l'accès des anciens clients, observer leur disparition,
prévoir sauvegarde/restauration et retour arrière (impossible sans traitement
préalable si plusieurs lignes inactives existent), puis intégrer atomiquement
la bascule avec la RPC de finalisation adaptée et validation fiscale serveur.
L'ancien `ON CONFLICT` sans prédicat échouera après bascule : ne pas prétendre
qu'il reste compatible. L'index partiel ne protège qu'un vivant par période ;
il ne résout pas à lui seul tous les conflits de périodes chevauchantes.

## Observation de production (lecture seule)

L'inspection de `pg_stat_statements` a trouvé trois variantes PostgREST
`INSERT ... ON CONFLICT` sur `employee_payslips` (14 appels cumulés). Elles
ciblaient quatre colonnes ; les compteurs ne permettent pas de dater ces appels
ni d'identifier les versions utilisées aujourd'hui. Cela confirme l'existence
historique de clients directs, pas leur disparition. Le résultat ne justifie
pas une bascule. `audit_lecture_seule.sql` permet de réexaminer les compteurs
sans afficher les requêtes ni les données ; zéro ne prouverait pas non plus
qu'un client dormant ne reviendra jamais.

## Test PostgreSQL isolé

`test-concurrence.cjs` crée puis détruit une base de test sur une instance locale
accessible par socket Unix. Il faut fournir le paquet Node `pg` et un rôle local
ayant `CREATEDB`; ne jamais pointer vers une instance contenant des données de
production. Variables facultatives : `EN_CHECK_TEST_PG_MODULE`,
`EN_CHECK_TEST_PG_SOCKET`, `EN_CHECK_TEST_PG_PORT`, `EN_CHECK_TEST_PG_USER`.
Exemple local : `node supabase/preparations/paie-index-rectification/test-concurrence.cjs`.
Le test vérifie la finalisation concurrente, la conservation de l'historique et
l'unicité d'un bulletin vivant avec les identités de test simulées.

## Activation partielle en production

La migration Supabase `20261223121647` (`paie_index_periode_vivante_preparation`)
a activé les deux index, après vérification transactionnelle et sans modifier de
bulletin. Contrôle en lecture seule : neuf lignes présentes, aucun doublon vivant,
index valides. Le SQL appliqué est conservé dans `20261223121647_index_applique.sql`.

## Déploiement du parcours en production

Les six migrations locales 90000–95000 du commit `7accef36f3f9383e1b3123f737fba726a52cd316` ont été appliquées dans l'ordre en une transaction Supabase `20261223123052` (`paie_conflits_rectifications_lot_20261223`). Le contenu de chaque fichier a été vérifié par SHA-256 avant exécution. Cette migration distante utilise les réponses temporaires de `pg_net` : elle ne constitue pas un script autonome rejouable ; les fichiers versionnés restent la référence. Ne pas lancer de synchronisation globale ni réparer l'historique divergent sans analyse.

La migration `20261223123110` (`paie_rectification_rpc_execute_authenticated`) a accordé l'exécution de la RPC historique au rôle authenticated au nom du propriétaire dédié. Les options préexistantes du rôle postgres ont été restaurées. La migration locale 95000 a ensuite été corrigée pour accorder le droit avant la révocation du rôle propriétaire et autoriser le transfert sur PostgreSQL 17.

Contrôles après application : neuf bulletins, deux index valides, tables et RPC présentes ; INSERT direct authenticated révoqué comme prévu par la migration, exécution de la RPC historique accordée. Les anciens clients utilisant un upsert direct restent incompatibles. Ces vérifications ne remplacent pas une recette authentifiée MFA.
