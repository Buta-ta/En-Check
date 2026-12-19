# Revue de sécurité — migration Planning/Paie

**Date :** 2026-10-15 (UTC)
**Projet live inspecté en lecture seule :** `cxggndvhwdolbtyezjde`
**Branche :** `arena/bfd9d01b-en-check`

## Portée et décision

Revue statique initiale de `supabase/migrations/20261219172413_planning_exception_dates_et_protection_bulletins.sql`, comparaison ciblée avec le schéma live et tests PGlite des RPC Planning/Paie. La correction isolée de l’archive est auditée séparément dans [`employee-payslips-archive-access-live.md`](./employee-payslips-archive-access-live.md).

Lors de l’inspection initiale, le registre live consulté s’arrêtait à `20261219033200_planning_titre_carte_permissions`. Les observations de cette revue sont historiques lorsqu’elles précèdent l’application de `20261219221725`; l’état de production post-application est consigné ci-dessous. L’application a ensuite été explicitement autorisée par l’utilisateur.

## État de production — migration appliquée après le snapshot ci-dessous

La migration `planning_paie_verrous_confirmation` est enregistrée dans Supabase sous la version **`20261219221725`**, identique au nom de fichier local. Après application, le catalogue confirme les cinq tables nouvelles avec RLS activée et aucun privilège direct de lecture/écriture pour `authenticated` ni de lecture pour `anon`; les 14 triggers attendus sont présents et actifs. La définition live de `encheck_horaire_exception_datee_lire` contient le contrôle `encheck_planning_manager_cible_autorise`. `authenticated` ne peut plus exécuter l'ancien endpoint d'établissement v1; le nouvel endpoint v2 lui est accordé. DB, REST et Auth sont `ACTIVE_HEALTHY`.

Il s'agit de vérifications de registre, catalogue et santé, pas d'un appel Auth/PostgREST avec JWT utilisateur réel. Aucune ligne de bulletin n'a été lue ou modifiée. Le flux `FichesPaie.jsx` conserve toutefois `publishPayrollBatch`: libération et insertion restent deux opérations distinctes, le calcul v2 n'est pas raccordé à l'écran et ne recalcule pas les montants côté serveur. Les privilèges CRUD directs `authenticated` sur `employee_payslips` restent soumis aux politiques RLS et triggers existants. Ces limites ne sont pas résolues par cette migration et ne doivent pas être présentées comme une paie complètement atomique ou recalculée côté serveur.

## Snapshot pré-application — vérifications en lecture seule

Au moment du relevé précédent, le registre live contenait les versions `20261219171916` (durcissement archive), `20261219172413` (exceptions/protections bulletins) et `20261219172452` (protections cases horaires), mais pas encore la nouvelle migration. Les RPC Paie historiques et `encheck_planning_protections_lire` étaient présentes. La définition de lecture des exceptions n'imposait pas encore le périmètre direct du manager; la migration installée depuis a ajouté ce contrôle.

Dans ce snapshot, RLS était activée sur l’archive avec la politique permissive historique et la politique restrictive `employee_payslips_archive_admin_only`; `anon` n’avait pas `SELECT`. `authenticated` conservait les privilèges CRUD directs sur `employee_payslips`. Aucune ligne de bulletin n’avait été lue et aucune écriture DDL/DML n’avait été faite lors de ce relevé historique.

## Défaut trouvé et corrigé dans la candidate

Le catalogue live montre que `public.admins.role` est nullable. En PL/pgSQL, `NULL NOT IN (...)` produit `NULL`, et une condition `IF NULL` ne déclenche pas le refus. Plusieurs gardes de rôle de la candidate pouvaient donc laisser passer une identité admin active dont le rôle serait `NULL`.

La migration candidate vérifie maintenant explicitement `v_role IS NULL` avant ses listes de rôles, dans les RPC Planning/Paie concernées : lecture et enregistrement d’exceptions, réglages, préparations/corrections, lecture d’historique, établissement, lecture et remise des bulletins. Le garde de correction ponctuelle qui était déjà fail-closed le reste. Les tests PGlite ajoutés vérifient que le cas `role = NULL` est refusé en Planning et en Paie.

Aucune valeur de la table `admins` n’a été lue : **l’existence d’un compte actif sans rôle en production n’est pas établie**. Le correctif est préventif et fermé par défaut.

La revue a aussi relevé un ordre de verrous à corriger : le trigger historique `encheck_archiver_bulletin_trg` s’exécute avant les triggers `BEFORE` dont le nom commence par `encheck_planning_`. Lors d’une mise à jour qui change salarié/entreprise, il pouvait donc prendre le verrou de l’ancienne identité avant le verrou ordonné de la candidate. Le trigger de verrouillage Paie porte maintenant le préfixe `encheck_00_`, afin d’être exécuté avant l’archivage historique. Un test vérifie cet ordre par nom; il ne simule pas deux transactions concurrentes.

## Compatibilité avec l’état live

Le projet live possède déjà `public.encheck_horaire_exception_datee`, son index `encheck_horaire_exception_datee_lecture_idx` et les fonctions `encheck_horaire_exception_datee_lire(uuid,uuid,date,date)` et `encheck_horaire_exception_datee_enregistrer(uuid,uuid,jsonb)`. La table contient les colonnes attendues; ses contraintes autorisent déjà l’état `entreprise`.

La première version de la candidate aurait échoué sur cet état : création de l’index sans `IF NOT EXISTS` et `CREATE FUNCTION` alors que fonctions et index existent. La candidate a été corrigée :

- index créé avec `IF NOT EXISTS`;
- RPC existantes remplacées avec `CREATE OR REPLACE` et signatures/retours compatibles;
- contraintes d’état nommées explicitement retirées puis recréées pour conserver `entreprise`;
- définition intermédiaire redondante de la RPC d’écriture supprimée afin qu’une seule version complète soit installée.

Un test PGlite reproduit les noms d’index, fonctions et contraintes live, exécute le DDL de compatibilité et confirme le remplacement. Cela réduit le risque de conflit de schéma, sans remplacer une migration réelle sur une copie représentative de la base.

## Contrôles d’accès et invariants examinés

- Les nouvelles tables Planning/Paie activent RLS; les privilèges directs de `PUBLIC`, `anon` et `authenticated` sont révoqués. Les photographies et événements de paie ne sont lisibles que par les RPC autorisées; l’accès direct à leurs tables n’est pas accordé aux clients.
- Les RPC exposées retirent `EXECUTE` à `PUBLIC`/`anon` et l’accordent à `authenticated`. Le scan statique des 20 fonctions trouve 19 `SECURITY DEFINER`, toutes avec `search_path = pg_catalog, public`; l’unique `SECURITY INVOKER` est le trigger d’immutabilité des événements de paie, qui ne fait que lever une exception et n’est pas une RPC cliente.
- Les RPC Planning contrôlent l’identité admin, le canal/session, les règles MFA existantes, l’entreprise, le module Planning et les permissions nécessaires. Pour les écritures/corrections et la lecture d’historique, le manager est limité au subordonné direct actif; il ne peut pas modifier une période protégée par un bulletin. La migration appliquée `20261219221725` ajoute également ce contrôle à la lecture quotidienne des exceptions. Les rôles personnalisés sont refusés par les parcours d’écriture/correction; la lecture générale reste soumise aux permissions du helper.
- Les écritures Planning, lignes de paie et insertions d’archives partagent un verrou transactionnel salarié/période. La migration verrouille les tables de bulletins et d’archives pendant le backfill du registre, puis installe les triggers; un élément illisible annule la transaction plutôt que de laisser un intervalle non protégé.
- L’établissement de bulletin crée une photographie immuable et réserve la période; la remise réutilise cette photographie, est idempotente après une réponse réseau ambiguë et insère le bulletin dans une transaction séparée. Le test couvre l’établissement, la lecture autorisée, la remise et la seconde tentative.
- L’archive reste séparée du registre Planning. Son correctif autonome est enregistré live sous `20261219171916`; l’état de ses politiques et de ses ACL est récapitulé dans [`employee-payslips-archive-access-live.md`](./employee-payslips-archive-access-live.md). La migration `20261219221725` est désormais appliquée; elle ne remplace pas l’audit distinct de l’archive.
- Le modèle MFA reste conditionnel via `encheck_mfa_access_allowed()`; la migration n’impose pas AAL2 à tous les admins.

## Limites Paie non résolues par la migration appliquée

Les trois RPC d’établissement/lecture/remise (`encheck_paie_bulletin_etablir_v1`, `encheck_paie_etablissements_lire_v1`, `encheck_paie_etablissement_remettre_v1`) sont présentes en production et couvertes par les tests du SQL local, mais aucun appelant correspondant n’a été trouvé sous `src/`. Elles ne remplacent donc pas encore le flux de l’écran.

Le flux actuel de `src/pages/FichesPaie.jsx` calcule les lignes dans le navigateur via `PayrollService.buildPayrollSlip`, construit les montants et le JSON `details` dans `buildPayslipData`, puis appelle `publishPayrollBatch` (`src/services/payrollDelivery.js`). Ce service vérifie côté client la devise, les identités, les doublons, le brut/net fini et certaines incohérences fiscales, lit les bulletins qui occupent la période, libère un éventuel bulletin vivant par une requête `UPDATE`, puis fait l’`upsert` par une autre requête. Ces écritures ne forment pas une transaction atomique; le commentaire du service avertit qu’il faut une transaction serveur avant la bascule d’une entreprise. La RPC v2 ajoutée par la migration appliquée n’est pas raccordée à ce flux.

La migration appliquée ajoute un endpoint serveur plus strict sur l’identité admin, le canal, le MFA, l’accès à l’entreprise, le format/taille de la photographie, les dates, l’égalité entre identité/période demandées et celles du JSON, la présence de brut/net numériques finis et l’absence de chevauchement/doublon. La remise reprend ensuite une photographie stockée immuablement et est idempotente. Toutefois, le serveur **ne recalcule pas** le bulletin et ne vérifie pas les relations arithmétiques entre gains, brut, retenues, impôt, contributions et net. Les montants, le contenu fiscal de `details` et l’indicateur `impot_a_verifier` sont fournis par l’appelant. La garde fiscale exige, si cet indicateur client est vrai, une confirmation dont `acknowledged`, `confirmed_by` et un `confirmed_at` non vide sont eux aussi fournis dans le JSON; elle ne prouve pas que le client a affiché l’avertissement. L’établissement lui-même ne reçoit pas de jeton/accusé de prévisualisation distinct.

Pour les corrections Planning d’une période protégée, `p_motif` et `p_confirmation` sont contrôlés (motif non vide, confirmation booléenne vraie, et rôle admin pour une période protégée), mais restent des paramètres envoyés par le client. Ils documentent le parcours UI et l’audit; ils ne constituent pas une preuve cryptographique qu’un humain a vu la boîte de dialogue.

**Décisions métier à laisser ouvertes :** faut-il considérer la photographie calculée par le client comme autorité, ou calculer/recalculer côté serveur; quelles égalités/règles arithmétiques, bornes de signe/montant et longueurs de période doivent bloquer un bulletin; la devise doit-elle être comparée à celle de l’entreprise; faut-il signer/horodater côté serveur un aperçu confirmé; la confirmation d’établissement doit-elle être obligatoire; et quelle politique de rectification/transaction atomique doit remplacer l’`UPDATE` puis l’`upsert` actuels? Aucune de ces décisions n’est tranchée implicitement par cet audit. Les tests prouvent les validations codées et le comportement de la simulation, pas la fidélité de la formule de paie ni la réalité d’un consentement humain.

## Observation séparée : politiques de `admins`

Une revue live dédiée est consignée dans [`admins-access-live.md`](./admins-access-live.md). RLS est activée, mais `authenticated` a `SELECT` table-level et sur chaque colonne, y compris `password_hash`. La politique permissive `encheck_admins_lecture_connectee` filtre l’existence d’un admin courant, pas la ligne lue; pour un compte sans rôle personnalisé, le helper restrictif retourne `true`. Le catalogue décrit donc un chemin potentiel de lecture de plusieurs profils et de `password_hash` derrière les contrôles session/MFA.

Aucune ligne `admins` ni valeur `password_hash` n’a été lue et aucun JWT/PostgREST réel n’a été testé : ne pas confondre cette conclusion sur les règles cataloguées avec une reproduction d’accès effectif. Le client `src/pages/Admins.jsx` ne sélectionne plus que des colonnes explicites sans `password_hash` dans cette branche, mais les ACL/RLS serveur live n’ont pas été changées.

## Tests et limites de preuve

- `npx vitest run supabase/preparations/planning-regles --reporter=dot` : **100 tests réussis, 10 fichiers**. Les fichiers séparés de candidats Paie et Planning passent respectivement **9/9** et **25/25**; la vérification archive/PGLite compare aussi le correctif autonome à la politique/ACL intégrée.
- `npx vitest run src/services/__tests__/adminsListSecurity.test.js --reporter=dot` : **2/2**; le retour liste/insert de l’écran Admins n’inclut pas `password_hash`.
- Suite complète `npm test -- --reporter=dot` : **583 fichiers, 7 602 tests réussis et 1 échec attendu**; code de sortie 0. Des avertissements React `act(...)` et des logs d’erreurs attendues de tests restent visibles.
- `npx eslint src --config eslint.gate.config.js` : **0 erreur, 9 avertissements**. Le dernier lint global connu reste en échec (**307 erreurs / 57 avertissements**); il n’a pas été relancé dans cette passe.
- `npm run build` : **réussi**. Avertissements Rollup/Vite existants : exports signalés (`@supabase/supabase-js`, `FilePdf`, `chargerTauxHeuresComplementaires`), imports statiques/dynamiques mélangés et gros bundles.
- Les tests PGlite utilisent des identités/helpers simulés; ils ne valident pas Auth, JWT, PostgREST, le RLS effectif de production, une migration complète sur une copie représentative ni les courses concurrentes en environnement réel. Aucun compte utilisateur n’a été utilisé pour une lecture/écriture live.

## Suite de sécurisation — preuves et décisions encore manquantes

1. La migration a été appliquée directement au projet de production sur autorisation de l’utilisateur; elle n’a pas été rejouée sur une copie représentative avant application. Les tests PGlite et les contrôles de catalogue réduisent certains risques, sans prouver le déroulement complet sur toutes les données ni les courses concurrentes.
2. Ajouter une recette Auth/PostgREST avec comptes de test (admin, manager, compte sans rôle et MFA selon obligation) avant de déclarer les garanties d’accès vérifiées en bout en bout; aucune ligne de bulletin réelle ne doit servir au test.
3. Raccorder ou retirer explicitement les nouveaux endpoints Paie : l’écran `FichesPaie.jsx` utilise encore `publishPayrollBatch`, qui libère puis insère en deux requêtes; les calculs du bulletin restent fournis par le client et ne sont pas recalculés par le serveur.
4. Examiner séparément les privilèges et politiques de lecture `admins`, ainsi que les privilèges CRUD directs `authenticated` sur `employee_payslips`; cette migration ne les remplace pas.
5. Confirmer séparément la fusion de la PR #709 et le déploiement Vercel de production; l’application Supabase, à elle seule, ne prouve pas que le code web a été livré.
