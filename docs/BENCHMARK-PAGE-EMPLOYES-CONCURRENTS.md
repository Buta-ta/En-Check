# Benchmark concurrentiel — fonctionnalités des pages Employés

**Mémo de cadrage — 27 novembre 2026**  
**Statut : objectif confirmé ; inventaire des écarts à poursuivre.**

## Objectif produit confirmé

Le chantier dont parlait le fondateur porte sur les **fonctionnalités que les concurrents proposent dans leurs pages Employés et qu’En-Check ne propose pas encore**. Il faut comparer les capacités, les parcours et les informations disponibles sur ces pages, puis identifier les manques d’En-Check et décider lesquels combler.

Ce n’est **pas** une demande de dresser la liste générale des PR ouvertes, des TODO du dépôt ou des chantiers de paie, de pointage ou de sécurité sans lien démontré avec cette comparaison.

## Correction de cadrage à conserver

Le 27 novembre 2026, à la question « que reste-t-il à faire pour les autres fonctionnalités ? », la réponse a présenté des PR ouvertes et des feuilles de route techniques. Le fondateur a corrigé : il parlait des fonctionnalités présentes sur les pages Employés des concurrents et absentes d’En-Check. **La réponse précédente avait donc perdu le sujet de la discussion.**

La modale Organigramme livrée dans la PR #548 est une fonctionnalité d’En-Check, mais elle ne constitue pas à elle seule l’inventaire ni la résolution des écarts concurrentiels de la page Employés.

## Fondations produit déjà présentes

L’analyse part de parcours En-Check existants et recommande de les prolonger, pas de créer un deuxième SIRH parallèle :

- la page Employés et sa fiche individuelle détaillée ;
- l’espace employé et « Mes tâches » ;
- les tâches génériques et leurs pièces jointes ;
- le fil d’activité/historique déjà présent sur certaines fiches.

**Distinction impérative :** « Mes informations » dans l’espace employé est un registre d’informations émises par l’entreprise et de confirmation de lecture. Ce n’est pas un formulaire de modification du dossier salarié. Une demande de correction doit avoir son propre parcours, sans transformer ce registre.

## Écarts et capacités cibles issus de l’analyse fournie

1. Organigramme consultable et organisation des rattachements.
2. Coffre de documents RH avec catégories, échéances et visibilité salarié.
3. Historique des changements du dossier.
4. Consultation par le salarié des informations renseignées dans sa fiche employé.
5. Parcours d’arrivée et de départ réutilisant les tâches existantes.

Le lot de parité initial proposé est : organigramme consultable, documents privés avec échéances, historique de changements, consultation du dossier salarié dans l’espace employé, puis checklists d’arrivée/de départ. Une demande de correction soumise par le salarié et approuvée par l’administration est une fonctionnalité distincte; elle est maintenant explicitement demandée et implémentée sur la branche active, sans modifier le registre « Mes informations ».

## État vérifié depuis cette analyse

| Capacité | État à la reprise | Note |
|---|---|---|
| Organigramme | **Livré** — PR #548 fusionnée | Une modale unique Vue/Organiser, photos de profil, entrée depuis la fiche Employé. Cela clôt la capacité de consultation/configuration de base, pas automatiquement « Mon équipe ». |
| Coffre de documents RH | **Livré le 27 novembre 2026** | L’audit initial trouvait seulement des justificatifs épars. Depuis, un coffre par salarié avec catégories, échéances facultatives et visibilité explicite est déployé; voir « Relevé d’exécution » et le benchmark concurrentiel sourcé plus bas. |
| Historique du dossier | **Journal admin livré ; lecture salarié livrée dans ce lot** | Le trigger DB couvre les changements de `employees`; avant/après sensibles sont masqués. La nouvelle RPC salarié est liée à la session et filtre sur une liste blanche de champs. |
| Consultation du dossier salarié côté employé | **Livrée et fusionnée — PR #559** | La section « Mon dossier salarié » est placée dans « Mes informations » immédiatement avant « Registre des informations ». Elle affiche en lecture seule les champs RH de sa propre fiche via une RPC sans identifiant fourni par le navigateur; mots de passe, hachages, PIN, jeton QR et détails de connexion sont exclus. La RPC est déployée et ses droits ont été vérifiés. |
| Demande de correction du dossier par le salarié | **Implémentée sur la branche active — non déployée** | Le salarié propose des changements sur une liste blanche de champs depuis « Mes informations »; la demande reste en attente jusqu’à décision d’un admin autorisé. L’approbation applique les valeurs atomiquement, refuse les demandes obsolètes et déclenche l’historique existant. Migration, RPC, interfaces salarié/admin et tests sont locaux; migration et recette réelle restent à faire. |
| Arrivée / départ | Partiel / à construire | « Mes tâches » existe ; les modèles et le contexte de parcours RH restent à vérifier. |
| « Mon équipe » côté employé | À explorer | Explicitement facultatif dans l’analyse initiale. |

Dans l’analyse initiale, les noms de concurrents, captures/URLs et observations n’étaient pas fournis. Les capacités ci-dessus restent donc des **cibles/écarts proposés par cette analyse**, pas des preuves concurrentielles. Un benchmark sourcé ultérieur est consigné plus bas; il ne valide que les fonctions et produits explicitement documentés dans ses sources.

## Audit de couverture et décision — 27 novembre 2026

### Historique RH

- `20261127000002_employee_profile_history.sql` installe un trigger `AFTER INSERT OR UPDATE OR DELETE` sur `public.employees` : l’historique n’est pas limité à une page ou à un formulaire particulier. Les changements métier sont capturés au niveau DB, les seules colonnes ignorées sont `created_at` et `updated_at`, et un PATCH ne changeant que ces horodatages ne crée pas d’événement.
- Le journal est en lecture directe interdite et append-only. La RPC admin vérifie l’accès à l’entreprise et la permission personnalisée `employees/read`. `Employee360.jsx` la rend via `EmployeeChangeHistory`.
- Les champs sensibles connus (identifiants, secrets, données naissance/familiales, données bancaires, paie et santé, notamment) sont masqués dans les valeurs `before/after` dès l’écriture.
- **Écart confirmé** : avant ce lot, la RPC admin rejetait les employés; aucun parcours d’historique personnel n’était présent dans l’espace salarié.
- **Décision livrée le 27 novembre** : ajouter « Historique de mon dossier » à l’espace employé. La RPC `encheck_employee_own_change_history` déduit le salarié depuis `auth.uid()`, exige une fiche active avec portail activé, limite le nombre de lignes, et ne renvoie les valeurs que pour une liste blanche de champs ordinaires. Elle n’accepte aucun identifiant de fiche fourni par le navigateur. L’écran est en lecture seule et ne se substitue ni à « Mes informations » ni à une future demande de correction.
- Limite à garder visible : la lecture salarié ne révèle pas les valeurs des champs sensibles; elle omet aussi tout champ non inscrit à la liste blanche. L’accès cesse si la fiche est désactivée. L’historique n’est pas encore présenté comme un export légal ou une piste d’audit immuable externe.

### Documents et stockage

Audit ciblé du code et des migrations locales :

- `src/pages/Absences.jsx` envoie des fichiers dans le bucket `documents`, sous `absences/...`, puis persiste une URL issue de `getPublicUrl` dans `absences.document_url`.
- `src/pages/employee/EmployeeConges.jsx` utilise le même bucket sous `leave_requests/...`, stocke une URL dans la demande et expose aussi une suppression par chemin extrait de cette URL.
- `src/services/taskService.js` utilise également `documents` pour des pièces jointes sous `tasks/<task>/<employee>/...` et persiste `file_url` ainsi que `file_path` dans les métadonnées de la pièce jointe.
- La recherche complète de déclarations de buckets/politiques Storage dans `supabase/migrations` n’a trouvé que la configuration et les politiques `admin-avatars`, plus des migrations distinctes pour d’autres usages ciblés; aucune politique documentaire RH générale ni création locale du bucket `documents` n’a été trouvée.
- **Configuration effective vérifiée le 27 novembre 2026** dans le projet Supabase `en-check` via l’intégration Supabase : le bucket `documents` est `public = true`, sans limite de taille ni liste MIME. Il contient 4 objets au moment de la vérification : 1 sous `absences/` et 3 sous `tasks/`.
- Les politiques Storage actives `documents flreew_0`, `_1` et `_2` s’appliquaient au rôle `public` et autorisaient respectivement `SELECT`, `DELETE` et `INSERT` sur tous les objets de `documents`, sans condition autre que le bucket. Trois politiques transversales (`encheck_face_private_read`, `encheck_face_broker_upload`, `encheck_face_no_client_delete/update`) excluaient seulement le bucket facial et ouvraient donc aussi les autres buckets aux requêtes anonymes. **L’exposition dépassait ainsi les URL publiques du seul bucket `documents`.**
- Au premier audit, `storage.buckets` accordait `SELECT/INSERT/UPDATE/DELETE` à `anon` et `authenticated`, avec policies publiques `UPDATE/DELETE` sans filtre. La migration a retiré ces policies publiques; la policy de lecture publique demeure.
- Les objets présents dans `documents` : 1 chemin `absences/` et 3 `tasks/`. Le contrôle de références DB donne 3 fichiers rattachés à `task_attachments`, 0 à `absences`/`leave_requests`, et 1 objet orphelin non référencé. Les objets restent conservés; l’orphelin devient privé et ne sera pas accessible depuis les écrans tant qu’il n’est pas rattaché ou nettoyé.
- Comptage d’accès au moment de la vérification : 10 employés actifs, 3 avec portail employé activé, dont 2 sans `user_id` Supabase Auth. Ces comptes historiques ne peuvent pas obtenir de liens Storage privés via les nouvelles politiques; l’interface leur indiquera qu’une connexion employé sécurisée doit être activée. Cette limitation est intentionnelle plutôt que de réintroduire un accès anonyme.
- **Écart fonctionnel confirmé** : les fichiers sont rattachés à des demandes d’absence ou à des tâches; aucun registre central de documents salarié, ni métadonnées de catégorie/expiration/visibilité, ni page « Mes documents » n’a été trouvé. Le coffre RH reste la prochaine capacité, mais l’étape prioritaire est la remédiation de ce bucket. Une bascule directe en privé et la suppression des politiques publiques casserait probablement certains téléchargements/dépôts existants : définir et tester le cutover (URLs signées, politiques liées aux entités et compatibilité des comptes salariés) avant toute modification en production.

## Relevé d’exécution — 27 novembre 2026

Cette section distingue l’état du dépôt de l’état du projet Supabase distant `en-check` (`cxggndvhwdolbtyezjde`).

- **Migration historique déployée** : la migration `documents_private_access` a été appliquée côté Supabase sous la version `20261210193703`. Le bucket `documents` est désormais privé, avec plafond 10 MiB et liste MIME PDF/JPEG/PNG/WebP/TXT/DOC/DOCX. Les anciennes policies `documents flreew_*` ont été remplacées par des accès contextualisés pour `authenticated`; les policies `encheck_face_*` excluent désormais `documents` et `employee-hr-documents`.
- Les objets ne sont pas supprimés. Un test de lecture de `storage.objects` sous le rôle `anon` retourne zéro objet pour le bucket historique (et aussi zéro pour le bucket RH). Les URL publiques historiques ne constituent donc plus un accès fonctionnel; les parcours Absences, Congés et Tâches convertissent les références en URL signées et conservent des clés de stockage plutôt que des URL durables pour les nouveaux dépôts.
- **Coffre RH distant déployé** : la migration `employee_hr_document_vault` a été appliquée sous la version `20261210193837`. La table `public.employee_hr_documents`, le bucket privé `employee-hr-documents` (10 MiB, mêmes MIME autorisés) et les politiques d’accès administrateur/salarié authentifié sont présents. La visibilité salarié reste explicite (`employee_visible`) et conditionnée à un portail actif; les comptes legacy sans identité Auth ne sont pas autorisés à lire les objets privés.
- Les suppressions de documents RH référencés exigent la permission `employees/delete`; les objets RH non encore référencés peuvent être nettoyés par un administrateur ayant le droit `employees/update`. Le contrôle a aussi confirmé les policies table et Storage attendues.
- **ACL de `storage.buckets` : grants de service attendus, contrôle effectif par RLS.** L’ACL conserve `anon=arwd` et `authenticated=arwd`, propriétaire et grantor `supabase_storage_admin`. La policy RLS effective de `storage.buckets` est une seule policy `SELECT`; aucune policy `INSERT`, `UPDATE` ou `DELETE` n’est listée. Vérifications directes sous rôles DB : un `UPDATE ... SET public=public` retourne zéro ligne sous `anon` et `authenticated`, et un `INSERT` conflict-safe sous `anon` est rejeté par RLS. `anon` ne voit aucun objet dans les deux buckets. Le `REVOKE` de la migration est un no-op attendu : la documentation officielle Supabase mise à jour le 04-11-2026 explique que les tables `storage` appartiennent au rôle de service `supabase_storage_admin`, que `postgres` ne peut ni reprendre ces grants ni devenir membre de ce rôle, et que les politiques RLS de Storage gouvernent les requêtes client; le schéma `storage` n’est pas exposé dans la Data API par défaut ([Supabase KB — Revoke on Storage objects](https://supabase.com/kb/troubleshooting/revoking-privileges-on-storage-pg_cron-vault-and-extension-objects-has-no-effect-916576)). La tentative contrôlée de membership a été refusée par Supabase avant changement. **Décision de sécurité : ne plus tenter de retirer ni contourner les grants de tables gérées par Storage; contrôler les policies RLS et les routes réellement exposées.** Les opérations Storage avec un vrai JWT utilisateur restent à tester via l’application en recette.
- Un test DB séparé, simulant seulement le `sub` PostgreSQL d’un salarié Auth existant sans renvoyer son identifiant, confirme que `encheck_employe_courant()` retrouve un portail actif. Le helper administrateur reste faux dans cette simulation, car elle ne fournit pas les claims/session MFA attendus; cela ne remplace pas un test connecté de l’interface.
- **Limite et parcours de migration des comptes legacy** : le recomptage distant confirme 2 portails actifs sans `user_id` Auth et 1 avec. Les deux comptes sans Auth n’ont pas accès aux pièces privées tant qu’ils ne sont pas migrés. Le parcours d’administration existe déjà dans `/employes` via `ModaleAccesPortail` : créer/migrer le compte avec le matricule et un mot de passe défini par l’administration; pour un compte de l’ancien système, l’interface prévient que ce mot de passe remplace l’ancien définitivement. Aucun compte ni mot de passe n’a été modifié durant cette vérification. Prévoir une remise du mot de passe de façon confidentielle et accompagner le salarié; ne pas rétablir d’accès public.
- **Nouvelle fonctionnalité demandée ensuite — Mon dossier salarié** : dans `/employee/informations`, une section en lecture seule est insérée immédiatement avant « Registre des informations ». Le RPC `encheck_employee_own_profile()` déduit la fiche de `auth.uid()` via `encheck_employe_courant()`, exige une fiche active avec portail activé, n’accepte aucun identifiant de cible, et ne renvoie qu’une liste blanche de données personnelles/professionnelles (identité, coordonnées, état civil, contrat, classification et numéros sociaux/fiscaux). Les secrets et données d’authentification internes (`pin_hash`, `password_hash`, `machine_pin`, `portal_login`, `qr_token`, `user_id`, dernière connexion) ne sont pas exposés. Les comptes legacy sans identité Auth reçoivent un message indiquant que cette vue nécessite une connexion sécurisée; aucun fallback local non fiable n’est utilisé. La page et la RPC sont couvertes par **31 tests ciblés réussis sur 4 suites**; ESLint ciblé et `npm run build` passent (avertissements bundle/Supabase préexistants). La migration locale `20261212000004_employee_own_profile_read.sql` a été exécutée dans Supabase sous la version `20261211151437` (`employee_own_profile_read`); la vérification distante confirme fonction `SECURITY DEFINER`, droit d’exécution pour `authenticated`, refus d’exécution pour `anon` et la liste blanche attendue.
- Le coffre RH est visible depuis la fiche admin et via `/employee/documents`. Les migrations et les raccordements sont dans le dépôt; le déploiement de la migration coffre est confirmé séparément ci-dessus.
- Recette automatisée ciblée après la dernière correction : **10 suites, 71 tests réussis** (policies SQL documents/Storage, coffre RH, vues salarié/admin, visibilité/catégorie/échéance, liens privés, Congés, Tâches et zones de dépôt d’absence). La suite visuelle a révélé puis couvert une régression de rendu quand l’upload d’absence n’a pas encore d’URL : l’accès à `urlState.url` pouvait déréférencer `null`; le garde a été corrigé et le test passe. La vérification antérieure élargie comptait **10 suites, 248 tests réussis**. ESLint ciblé sur les fichiers de la fonctionnalité passe sans erreur ni warning et le build réussit avec les avertissements existants Supabase/chunks. Une tentative de lancer tout `npm test` a échoué au niveau dépôt : 306/343 suites chargées passent, 37 suites ne se chargent pas en raison de variables Supabase absentes dans cet environnement; 6 tests ont échoué dans cette exécution avant la correction de la régression ci-dessus. Elle ne remplace pas les tests ciblés verts. La recette ne comprend toujours pas d’API Storage appelée avec un vrai JWT, ni de parcours MFA via navigateur.
- Après correction des variables inutilisées, de l’usage de ref au rendu et du reset synchrone du modal, ESLint sur les huit fichiers modifiés/concernés ne rapporte plus d’erreur : il reste **4 warnings `react-hooks/exhaustive-deps` dans `Absences.jsx`**. Le lint complet du dépôt n’a pas été exécuté; ne pas annoncer un lint global propre.

### Résultat et prochain manque confirmé

Le journal RH admin était déjà livré; sa couverture d’écriture en DB est vérifiée. L’historique salarié, le coffre RH et « Mon dossier salarié » sont livrés (cette dernière fonctionnalité est fusionnée dans la PR #559); les policies et parcours ciblés ont des tests verts. La demande de correction du dossier est maintenant implémentée sur la branche active, mais sa migration n’est pas déployée. Parmi les capacités RH ciblées qui restent ensuite à construire, la prochaine est **l’arrivée et le départ** : vérifier les tâches et modèles existants, puis ajouter des checklists de parcours intégrées aux tâches, sans créer un second système. « Mon équipe » côté salarié reste facultatif et à explorer. Le benchmark comprend deux produits nommés (Factorial et BambooHR), mais l’inventaire concurrentiel reste partiel; les options documentaires avancées (dossiers configurables, champs personnalisés, actions groupées, signatures) sont différées jusqu’à validation d’un besoin client.

## Recette manuelle authentifiée à réaliser avant clôture

Les tests SQL/PGlite vérifient les règles et les clients simulés, mais ne remplacent pas un parcours réel via navigateur et JWT. À exécuter en recette, pas avec des dossiers salariés réels en production :

1. Préparer un administrateur de test avec accès à une entreprise, deux salariés de test authentifiés liés à des fiches actives/portail activé, et un compte anonyme. Utiliser des PDF factices de petite taille; garder un salarié en compte Auth legacy uniquement si la migration de ce compte est spécifiquement testée.
2. **Absences et Congés** : déposer un justificatif comme le salarié connecté; vérifier que la référence persistée est une clé Storage, que le salarié propriétaire et l’administration autorisée peuvent obtenir un lien signé, qu’un autre salarié et `anon` ne peuvent ni obtenir un nouveau lien ni lire l’objet directement. Tester aussi l’annulation d’une demande encore en attente et vérifier la suppression du fichier associé.
3. **Tâches** : déposer une pièce autorisée; vérifier sa clé dans la pièce jointe, l’affichage du lien signé pour les personnes autorisées, l’absence de visibilité inter-salariés et la réaction de l’interface aux types/taille refusés.
4. **Coffre RH** : déposer un document privé puis un document explicitement visible. Vérifier que l’administration autorisée lit les deux, que le salarié rattaché ne voit/télécharge que le document partagé, que le second salarié et `anon` sont refusés, et que les droits de suppression suivent la permission admin.
5. **Legacy** : sans identité Auth, confirmer l’absence d’accès privé; ensuite, uniquement sur un compte de test, migrer via `/employes` → « Migrer l’accès portail », établir un nouveau mot de passe confidentiellement et refaire le parcours salarié. La migration remplace l’ancien mot de passe.
6. Supprimer les objets et fiches de test, puis contrôler qu’aucun objet orphelin n’est resté. Ne jamais coller dans un ticket ou une conversation les mots de passe ni les URL signées (ce sont des jetons temporaires d’accès).

Résultat à consigner : versions cliente/navigateur, rôle et identifiant de test non nominatif, opération, statut HTTP/erreur attendue, chemin/bucket sans nom de salarié, et date. À ce jour, cette recette réelle n’a pas encore été effectuée.

## Benchmark concurrentiel sourcé — consultation du 27 novembre 2026

Les pages officielles ci-dessous ont été consultées le **27 novembre 2026**. Leurs dates de publication ne sont pas indiquées par les pages consultées; elles constituent des sources produit de première partie, pas un test indépendant de comptes clients. Ne pas généraliser au-delà des fonctions décrites ni des permissions/plans mentionnés.

| Produit nommé | Fonctionnalité observée dans la source | Écart / état En-Check | Preuve et limite |
|---|---|---|---|
| **Factorial — Documents** | Les pages d’aide décrivent des espaces « Employee », « Private » et « Public »; l’espace salarié est organisé en dossiers et gouverné par des permissions. Les équipes RH peuvent filtrer et gérer les documents salariés, changer leur visibilité, les déplacer/télécharger/supprimer et effectuer certaines actions en masse. Les dossiers peuvent porter des champs personnalisés; l’aide décrit aussi les modèles, l’envoi en masse et les demandes de signature électronique. | **Partiel** : En-Check a maintenant un coffre individuel avec 5 catégories codées, échéance facultative, choix de visibilité salarié et téléchargement signé. Le code vérifié n’a pas de dossiers configurables/champs personnalisés, de gestion de documents en masse, de modèles ou de signature électronique. Ces écarts sont des pistes de parité à prioriser, pas des engagements déjà décidés. | [About Documents](https://help.factorialhr.com/en_US/documents-management/about-documents) et [FAQ about Documents management](https://help.factorialhr.com/en_US/documents-management/faq-about-documents-management), pages officielles Factorial, consultées le 27-11-2026; date éditoriale non affichée. Le contenu décrit des écrans/parcours d’aide. |
| **BambooHR — Employee Records / Mobile App** | La page Employee Records indique que les employés peuvent mettre à jour leurs informations personnelles et montre un dossier avec des onglets et une section Documents. La page Mobile App décrit l’accès aux documents RH partagés, la réalisation de tâches et les demandes/congés sur mobile, selon le plan, la configuration et les permissions. | **Partiel / à explorer** : En-Check a « Mes informations » comme registre de communications/lecture et un coffre documents salarié; il ne faut pas confondre le registre avec une modification du dossier. Une demande formelle de correction, séparée et approuvée, reste à concevoir. Les sources consultées ne prouvent pas le détail d’un workflow d’approbation des changements BambooHR; ne pas lui attribuer cette capacité. | [Secure Employee Records](https://www.bamboohr.com/platform/hr-data-and-reporting/employee-records) et [BambooHR Mobile App](https://www.bamboohr.com/ca/platform/hr-data-and-reporting/mobile-app), pages officielles BambooHR, consultées le 27-11-2026; date éditoriale non affichée. Les capacités dépendent des plans/permissions. |

### Arbitrage à la suite de ces observations

- Le coffre En-Check couvre désormais le besoin de base de confidentialité, catégorie, échéance et partage salarié. **Proposition de portée pour cette livraison : ne pas ajouter maintenant** l’arborescence configurable, les champs personnalisés, les filtres/actions groupés ni l’e-signature. Ces écarts sont à garder dans une liste d’exploration et à arbitrer après validation d’un besoin client et du coût de permissions/audit; ils ne sont ni livrés ni approuvés comme roadmap.
- Le libre-service de modification vu dans la documentation BambooHR ne remet pas en cause l’arbitrage En-Check : « Mes informations » reste en lecture/confirmation, et une demande de correction doit être un parcours autonome avec décision d’approbation explicite.
- Ce relevé remplace l’absence de sources par deux observations nommées et sourcées. Il ne couvre pas encore l’ensemble des cinq domaines cibles ni les marchés/pays d’En-Check.

## Inventaire des faits disponibles dans ce mémo

- Périmètre demandé : les pages/fonctionnalités Employés de concurrents, comparées à En-Check.
- Finalité : faire ressortir les fonctionnalités concurrentielles manquantes, puis les prioriser.
- L’analyse fournie ci-dessus identifie cinq domaines cibles et leur ordre recommandé ; elle ne nomme pas les concurrents.
- Ne pas remplacer ce chantier par une liste de PR ouvertes, de TODO génériques, ou de feuilles de route sans lien démontré.

## Code à relire pour vérifier l’état En-Check

L’analyse fournie s’appuie sur ces parcours et composants ; les vérifier avant d’annoncer un écart ou de commencer un chantier :

- `src/pages/Employes.jsx` — page Employés et vues de l’annuaire ;
- `src/pages/Employee360.jsx` — fiche employé détaillée (`/employes/:id`) ;
- `src/components/FicheEmployeModal.jsx` — fiche employé éditable ;
- `src/components/EmployeeLayout.jsx` — coque de l’espace employé ;
- `src/pages/employee/EmployeeInformations.jsx` — registre « Mes informations » ;
- `src/pages/employee/EmployeeHistorique.jsx` et `src/services/employeeProfileHistory.js` — nouvel historique du dossier côté employé ;
- `src/pages/employee/EmployeeTasks.jsx` — tâches de l’employé.

## Format obligatoire pour poursuivre le benchmark

Pour chaque capacité envisagée, consigner :

| Champ | À documenter |
|---|---|
| Concurrent / produit | Nom exact et, si pertinent, édition ou pays |
| Fonctionnalité | Ce que la page permet réellement de faire — pas seulement son nom marketing |
| Preuve | URL, capture ou autre source vérifiable, avec date de consultation |
| Parcours utilisateur | Où la fonction se trouve, qui l’utilise et quelles étapes elle couvre |
| État En-Check | Présente, partielle, absente ou état non vérifié, avec l’écran/composant concerné |
| Écart | Ce que l’utilisateur ne peut pas encore accomplir dans En-Check |
| Valeur / priorité | Besoin servi, utilisateurs concernés, impact et ordre proposé |
| Décision | À explorer, retenue, refusée ou livrée, avec la raison et la date |

Une fonction concurrente observée n’est pas automatiquement une bonne fonction à copier : distinguer l’existence vérifiée, le besoin utilisateur et la décision produit.

## Règle de continuité entre discussions et branches

À chaque arbitrage important sur ce chantier :

1. ajouter la décision et son contexte ici avant de conclure la session ;
2. conserver la preuve et sa date, sans remplacer les observations par des souvenirs ;
3. mettre à jour l’état En-Check après vérification dans le code ou l’application ;
4. distinguer les faits, les hypothèses et les décisions du fondateur ;
5. au début d’une reprise, lire ce mémo avant d’utiliser les PR ou TODO du dépôt pour proposer la prochaine tâche.
