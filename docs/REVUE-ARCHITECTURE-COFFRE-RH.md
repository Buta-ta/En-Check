# Revue d’architecture — coffre RH configurable

**Date : 27 novembre 2026**  
**Périmètre :** dossiers configurables, actions groupées et cadrage d’une éventuelle signature RH sur la branche `arena/e7ea3c4c-en-check`.  
**Statut :** revue du code et des documents locaux; aucune migration appliquée au projet Supabase.

## Documents consultés

- `ANALYSE-IA2/SYNTHESE-POUR-ARBITRE.md` et `ANALYSE-IA2/README-EXECUTION.md` : la synthèse IA DEV 2 porte principalement sur l’architecture de clôture automatique des pointages, la protection paie/pointage, les migrations testées et les limites de déploiement. Elle ne définit pas directement le coffre RH, les obligations documentaires par pays ni la signature électronique.
- `docs/ARCHITECTURE-ET-BRANCHE-BENIN.md` : séparation socle neutre / fiche pays / moteurs; le socle explique comment prouver, les fiches pays portent les règles.
- `docs/METHODE-BASES-JURIDIQUES-PAYS.md` : règle de ne pas appliquer une règle de mémoire, sources primaires, niveau de preuve, loi / convention / entreprise, refus explicite si `INCONNU`, `A_CONFIRMER` ou conflit.
- `docs/DEVELOPPEMENT-DROIT-ET-FICHES-PAYS.md` et `docs/RAPPORT-189-SOCLE-JURIDIQUE.md` : mécanisme de règles versionnées, datées, sourcées; prudence contre les règles non branchées ou les réglages d’entreprise présentés à tort comme du droit.

Aucun document externe de Google Drive/Docs n’a été identifié par ID dans le dépôt; cette revue porte sur les fichiers locaux ci-dessus.

## Vérification de la fonctionnalité RH

- Dossiers et événements sont rattachés à `enterprise_id`; documents à `enterprise_id` et `employee_id`. La lecture entreprise passe par une RPC qui contrôle l’accès à l’entreprise et la permission `employees/read`. Les actions groupées contrôlent la permission `employees/update`, l’entreprise unique du lot, et la cible de dossier.
- Aucun code de pays, article, taux, convention ou échéance juridique n’est codé dans ces composants ou dans la migration du coffre.
- `expires_on` est une échéance opérationnelle renseignée par l’administrateur; `require_expiry` est une convention de saisie configurée par l’entreprise. Ces valeurs ne sont pas calculées à partir du pays et ne constituent pas une règle de conservation. Aucune suppression automatique n’est déclenchée à l’échéance.
- `default_employee_visible` est un réglage de partage par défaut de l’entreprise, pas une analyse juridique du droit d’accès. Il reste soumis aux contrôles RLS et Storage existants.
- La migration ne rétablit pas d’accès anonyme et ne retire pas les grants des objets Storage gérés par Supabase.

Une précision a été ajoutée dans l’interface et les commentaires SQL pour éviter de présenter une échéance ou une visibilité paramétrée comme une conclusion de conformité légale.

## Décision sur la signature

Le benchmark Factorial consigné dans `docs/BENCHMARK-PAGE-EMPLOYES-CONCURRENTS.md` atteste des demandes de signature, modèles et envois en masse, mais pas du niveau de preuve juridique ou du prestataire. Le fondateur a choisi de suspendre l’implémentation jusqu’à un cadrage juridique du Bénin et des documents concernés. Aucun flux interne n’est donc présenté comme signature valide; les éventuels fournisseurs et adaptateurs resteront à choisir après ce cadrage.

## Vérifications et limites

- Tests pays / socle exécutés : `architecturePays.test.js`, `domainesHorsSocle.test.js`, `socleJuridiqueSql.test.js`, `socleVersionne.test.js` — **106 tests réussis**.
- Tests ciblés du coffre RH précédemment exécutés : **19 tests réussis** (dossiers, accès, actions groupées et interfaces).
- La suite complète ne passe pas dans l’environnement actuel : le dernier run a rapporté 367/405 fichiers de test réussis; plusieurs échecs sont liés aux variables Supabase absentes ou à `localStorage` indisponible dans les tests Node.
- Le connecteur Supabase n’expose qu’un projet `en-check` et une branche `main` par défaut; aucun staging/preview branch n’est actuellement disponible. Aucune branche distante n’a été créée et aucune migration n’a été exécutée à distance.
- Il n’y a ni `psql`, ni serveur PostgreSQL, ni Docker disponibles dans le workspace; le SQL du coffre a été exécuté dans les tests PGlite, pas sur une instance PostgreSQL réelle.

## Suite sûre

1. Finir la revue de diff et les tests locaux ciblés, sans modifier les documents préexistants d’autres chantiers.
2. Obtenir un environnement Supabase de recette distinct avant toute vérification distante de migration/RLS avec de vrais comptes de test.
3. N’appliquer la migration au projet de production qu’après recette et décision explicite.
4. Garder la signature en attente de l’avis juridique et ne pas créer de promesse de conformité multi-pays sans sources pays vérifiées.
