# Planning — diagnostic préalable aux corrections rétroactives

## Périmètre et décisions exprimées

Étude locale du dépôt et inspection en lecture seule des métadonnées Supabase du projet accessible (confirmé comme production). Aucune ligne de bulletin n’a été lue et aucune écriture de production n’a été faite. Le besoin exprimé :
- permettre les modifications du jour courant et des jours passés dans une limite choisie par entreprise, 7 jours par défaut ou 30 jours ;
- une règle commune d'entreprise, réglable par un administrateur ;
- un motif obligatoire et un historique pour les corrections passées ;
- sur une période clôturée, seul l'administrateur peut corriger, avec avertissement ;
- ne jamais recalculer automatiquement les bulletins établis.

Ce document n'active aucune règle et ne remplace pas une validation métier ou Auth/RLS.

**Actualisation de statut :** le registre live comprend les versions `20261219171916`, `20261219172413` et `20261219172452`. La définition live de lecture des exceptions manque encore le contrôle de périmètre manager; la migration candidate `20261222000000` le réconcilie. Cette information supersède les mentions ci-dessous selon lesquelles les migrations historiques n'étaient pas installées. Voir [`planning-paie-candidate-security-review.md`](./planning-paie-candidate-security-review.md) pour l'état détaillé; aucune migration n'a été appliquée pendant cette actualisation.

## Constats dans le dépôt

### Verrou actuel et exception

`supabase/preparations/exceptions-datees/suivre_entreprise.sql` définit la fonction d'écriture actuellement prévue pour les exceptions : validation de l'entreprise, salarié actif, droits Planning read/create/update, fuseau de l'entreprise ; toute date inférieure ou égale à la date locale courante est refusée. Elle valide toutes les lignes et compare les révisions sous verrou avant écriture atomique.

La table décrite par `supabase/preparations/exceptions-datees/installation.sql` conserve l'état actuel, la révision, le dernier auteur et la date de modification. Ces seuls champs ne constituent pas l'historique des modifications demandées : le contenu antérieur et le motif ne sont pas conservés par cette table. Aucun mécanisme d'audit complet associé n'a été identifié dans ces fichiers.

Les écritures usuelles de Planning peuvent aussi passer par des parcours historiques distincts. Il ne suffit donc pas d'ajouter une vérification à une nouvelle fenêtre : il faut inventorier les entrées d'écriture réellement actives et empêcher toute voie de contournement tout en protégeant l'existant.

### Rôles et périmètre

`supabase/migrations/20261215234304_fiche_planning_modales.sql` vérifie notamment l'identité administrative, canal, MFA, accès entreprise, module Planning et éventuels droits personnalisés par action. Cette fonction ne déduit pas à elle seule les catégories métier « administrateur » et « manager » ; les migrations de rôles personnalisés définissent en outre des permissions fines. L'organigramme salarié et ses responsables ne prouvent pas à eux seuls l'identité ou les droits d'un compte administratif.

Conséquence : inventorier la représentation effective des rôles et leur périmètre serveur avant de décider qui peut configurer, modifier et consulter l'historique. Ne jamais s'appuyer seulement sur le rôle fourni par le navigateur ou sur un intitulé libre. Les accès Auth/RLS réels et les rôles effectivement attribués n'ont pas été vérifiés par cette étude locale.

### Clôture et bulletins

`src/hooks/usePlanningPayslips.js` lit des métadonnées de bulletins envoyés (`status = 'sent'`, `sent_at` présent, non supprimés) par salarié et période ; elles sont destinées à l'indication visuelle, et une erreur de lecture est distinguée d'une liste vide. Cet indicateur ne prouve pas l'absence de tout bulletin établi et n'est pas une autorisation serveur.

`src/services/payrollService.js` expose aussi un `etat_cloture` relatif au caractère définitif d'un bulletin ; cela ne prouve pas à lui seul qu'il existe un verrou de période entreprise exploitable. `supabase/migrations/20261218000001_radar_sept_detecteurs.sql` décrit une notion de clôture associée aux bulletins envoyés pour le radar, mais la requête de son indicateur est destinée à compter les bulletins préparés : ne pas déduire de ce texte une règle de verrouillage Planning déjà opérationnelle.

Le dépôt examiné ne démontre pas encore une source unique et fiable de « période clôturée » couvrant tous les cas à protéger. Un bulletin envoyé pour un salarié n'est pas nécessairement une clôture de période pour toute l'entreprise. Il faut trancher la définition métier et vérifier les statuts et droits réels avant d'autoriser les corrections passées.

### Compatibilité et sécurité

Une fenêtre ne doit pas prétendre autoriser aujourd'hui ou le passé tant que le serveur les refuse. La modification de la fonction existante peut toucher d'autres clients ; prévoir un contrat explicite, compatible, sans fallback silencieux, avec vérification côté serveur des droits, du fuseau, de la limite, de l'état de clôture et de la révision.

Le changement d'un horaire daté peut modifier les résultats des lecteurs Planning/Pointages/heures supplémentaires à la prochaine lecture : distinguer ce recalcul d'affichage d'un recalcul ou d'une réécriture de bulletin, qui restent interdits sans procédure séparée. Aucun changement de salaire, pointage, bulletin, droit ou donnée réelle n'est autorisé par ce diagnostic.

## Proposition de réalisation, non activée

1. Définir avec le métier la source exacte de clôture : périmètre (salarié ou entreprise), statuts de bulletins et cas inconnus. État inaccessible ou ambigu : aucune autorisation déduite d'une absence de résultat.
2. Vérifier l'identité et les rôles réels côté serveur, y compris les droits personnalisés, MFA et périmètre des managers. Définir explicitement l'administrateur autorisé, sans élargir les accès.
3. Préparer hors production une configuration par entreprise (7 par défaut, choix 7/30) et un journal protégé : acteur, entreprise, salarié, date, ancien et nouvel état, motif, horodatage et état de clôture constaté. Les modifications du réglage elles-mêmes doivent être traçables.
4. Préparer une écriture transactionnelle à révision attendue : lire à nouveau la politique et la clôture côté serveur ; vérifier identité/périmètre, limite en jours calendaires et fuseau ; motif obligatoire pour le passé ; réserver au rôle administrateur les corrections clôturées ; journaliser et écrire atomiquement. Définir et tester le verrouillage concurrent avec la clôture.
5. Intégrer une interface de réglage et un éditeur de date affichant le motif, le droit et l'avertissement pertinent. Si la politique, la clôture ou la lecture sont indisponibles, ne pas autoriser l'écriture par défaut.
6. Tester localement la frontière des 7/30 jours, aujourd'hui, fuseaux/changement de jour, permissions et périmètres, modification concurrente, clôture concurrente, erreur d'audit, client ancien, et absence d'écriture/réécriture des bulletins. Tester ensuite les vraies sessions Auth/RLS en environnement de recette avant toute production.

## Décisions validées et points restant à préciser

- Protection par salarié et période pour un bulletin établi, envoyé ou non : seul l’administrateur corrige avec avertissement et motif, sans recalcul automatique. Les autres salariés ne sont pas automatiquement bloqués. Une clôture de toute l’entreprise serait une action distincte. État de bulletin invérifiable : écriture bloquée.
- À identifier avant construction : les statuts et sources fiables correspondant à un bulletin établi mais non envoyé, et le contrat d’une éventuelle clôture explicite d’entreprise.
- La limite signifie-t-elle jusqu'à J−7 inclus (ou J−30 inclus), calculée dans le fuseau de l'entreprise ? Proposition : oui.
- Une correction clôturée exige-t-elle une confirmation explicite de l'administrateur en plus du motif ? Proposition : oui.

Aucune migration ni aucun changement des protections de production n'a été exécuté. L'éditeur d'exception datée est désormais raccordé au parcours Planning : les dates futures utilisent la RPC existante, tandis que les corrections de date courante/passée et les réglages restent bloqués tant que le contrat SQL candidat n'est pas installé et vérifié. La livraison web et l'application de cette migration Supabase sont distinctes.

## Suite de l'étude — bulletin calculé mais non envoyé

Dans le parcours examiné, `FichesPaie.jsx` :
- `handleGeneratePreview` calcule les fiches puis place le résultat dans l'état React `previewRows` ;
- la fiche peut aussi être envoyée automatiquement si cette option est activée ;
- le payload de remise construit dans cette page porte `status: 'sent'` et `sent_at`, et la remise est un parcours distinct.

Un aperçu calculé et conservé uniquement dans un navigateur n'est pas, à lui seul, une preuve serveur consultable depuis un autre navigateur ou une transaction SQL. Cela ne prouve pas qu'aucun autre parcours ou aucune autre source de brouillon n'existe : les inventorier avant toute conclusion globale.

**Conséquence bloquante :** la règle validée « protéger un bulletin établi même non envoyé » ne peut pas être garantie pour ce parcours tant qu'on n'a pas défini un événement d'établissement et une preuve durable et partagée, puis une coordination transactionnelle avec les écritures Planning. Ne pas utiliser la seule absence de ligne `employee_payslips` comme preuve qu'aucun bulletin n'a été établi, ni déclarer la protection active sur la base d'une simulation. La génération d'un aperçu peut aussi être abandonnée ; décider explicitement si elle constitue un établissement ou s'il faut une action distincte.

## Spécification exécutable locale

`supabase/preparations/planning-regles/politique.reference.js` et ses tests décrivent seulement les décisions métier isolées : 7/30 jours inclus, date courante, contrôle du rôle et du périmètre supposés vérifiés, motif, protection du bulletin, confirmation et refus des états inconnus. **Ne pas brancher cette fonction côté client comme contrôle d'accès.** Elle n'établit ni identité, ni disponibilité de la preuve de clôture, ni audit, ni contrôle transactionnel concurrent ; aucun serveur ne l'utilise.

Commande : `npx vitest run supabase/preparations/planning-regles/politique.reference.test.js` — 9 tests réussis. Ce ne sont pas des tests Auth/RLS ou d'intégration SQL.

## État candidat sur la branche actuelle — non activé

Les composants Planning locaux (`src/pages/Planning.jsx` et les deux modales dédiées) appellent les RPC déclarées dans `supabase/migrations/20261219172413_planning_exception_dates_et_protection_bulletins.sql`. Cette migration candidate contient le registre de périodes, l'historique et les RPC de réglage, d'exception/correction, ainsi que les événements distincts d'établissement et de remise des bulletins. Les préparations privées et leurs verrous restent séparés et inchangés.

La migration est datée du **20 décembre 2026**, donc postérieure à la date courante du **15 octobre 2026**. Elle n'a pas été appliquée à une base de recette ou de production. Le chemin Planning est câblé dans le dépôt, mais son installation, ses droits effectifs, Auth/RLS réels et sa compatibilité avec les clients historiques ne sont pas démontrés. Une erreur de RPC doit rester bloquante, sans repli silencieux.

Les trois RPC Paie ont désormais un `GRANT EXECUTE` à `authenticated` dans le fichier candidat; l'exécution reste révoquée à `public` et `anon`. Leurs corps vérifient administrateur actif, rôle, canal, MFA et accès à l'entreprise, et les tables de photographie/remise ne reçoivent pas de droits directs aux clients. Ces vérifications locales ne prouvent pas les permissions effectives d'une instance installée.

**Blocage métier toujours ouvert :** `encheck_paie_bulletin_etablir_v1` reçoit une photographie JSONB de montants calculés par le client. Il valide des types, l'identité, la période, des montants finis et certains indicateurs, mais ne recalcule pas les montants depuis des sources de paie faisant autorité. Cette photographie n'est donc pas une validation serveur du calcul. En outre, `FichesPaie.jsx` n'appelle pas ces RPC : le parcours actuel garde l'aperçu en mémoire, conserve l'envoi automatique optionnel après calcul et la remise historique via `publishPayrollBatch`; les écritures historiques de libération et d'insertion restent distinctes. Aucun garde-fou testé n'empêche encore tous les anciens parcours d'écriture de contourner une photographie établie.

Constat observé en lecture seule sur le projet Supabase actuellement accessible (production, comme confirmé par l’utilisateur; aucune ligne de bulletin lue) : les colonnes utilisées par l'insertion candidate existent dans `employee_payslips`, l'archive a bien `id` et `ligne`, et les trois RPC Paie candidates ne sont pas installées. En revanche, l'archive possède actuellement une politique `SELECT` permissive `USING (true)` pour `authenticated`; `anon` et `authenticated` ont aussi des privilèges effectifs `TRUNCATE` et `TRIGGER`. RLS ne filtre pas `TRUNCATE`. Le candidat local a donc été durci pour révoquer tous les privilèges directs d'archive de `public`, `anon` et `authenticated`, puis ne réaccorder que `SELECT` à `authenticated`, sous sa politique RLS restrictive avec contrôle explicite du canal admin et de MFA. Ce durcissement n'a pas été appliqué au projet connecté.
Le test conservé `supabase/preparations/planning-regles/paie_rpc_candidate.test.js` extrait les trois RPC dans un schéma PGlite synthétique avec stubs Auth/Paie. Ses sept scénarios extraient les signatures et rôles Paie du bloc `REVOKE`/`GRANT` du candidat et les appliquent aux seules RPC extraites; ils couvrent les privilèges de rôle, la révocation des droits d’archive qui contournent RLS avec maintien du seul `SELECT` authentifié, l'application de la barrière de rôle/entreprise/canal/MFA de la politique d'archive, l'absence d'accès direct aux tables, le chemin établissement → lecture → remise idempotent, quelques refus et l'immutabilité. Il exécute les fragments d’ACL et de politique sur un schéma PGlite synthétique; il ne joue pas la migration complète et ne valide ni le schéma complet, ni Auth/RLS réels, ni les données, les courses multi-session ou le calcul métier. Le test `supabase/preparations/planning-regles/planning_rpc_candidate.test.js` extrait les sept RPC Planning du candidat, ainsi que leurs signatures et rôles depuis les blocs `REVOKE`/`GRANT`, puis exécute 14 scénarios PGlite synthétiques : écriture future, distinction révision/date passée, doublons et révisions périmées sur écriture et correction rétroactive, période protégée, limites 7/30 jours, rôles manager/personnalisé, motif/confirmation, lectures complètes des exceptions et de l’historique, réglages et leur journal, ACL `authenticated` sans `anon`/`PUBLIC`, et ordre statique du contrôle d’horloge après verrou. Ce test ne joue pas la migration complète et ne valide ni Auth/RLS réel, ni une course multi-session. Vérifications locales : les suites Planning ciblées (`npx vitest run src/components/planning/__tests__ src/pages/__tests__/PlanningTransitionCourses.test.jsx src/services/__tests__/cablageRpc.test.js`) passent, 166/166 sur 5 fichiers; les préparations simulées (`npx vitest run supabase/preparations/planning-regles`) passent, 87/87 sur 10 fichiers. L'exécution complète de `npm test` avec les variables CI passe : 577 fichiers, 7 532 tests réussis et 1 échec attendu. Les tests Edge passent à 84/84 et le codec photo à 2/2; la porte ESLint CI passe sans erreur (9 avertissements de directives `eslint-disable` inutilisées). `npm run build` réussit avec des avertissements Vite d'exports/imports et de taille des bundles. Le contrôle de charte reste non conforme mais non bloquant dans le workflow; `git diff --check` est propre. Aucun verrou privé n'a été levé; seule la métadonnée de structure et de droits du projet Supabase accessible a été inspectée en lecture seule, sans lire de lignes de paie. Le projet étant confirmé comme production, aucun DDL/DML ni déploiement de migration Supabase n'a eu lieu. La livraison du client web est indépendante et ne rend pas les RPC candidates disponibles; les corrections de date passée et les réglages restent bloqués jusqu'à une autorisation, une application et une vérification distinctes de la migration.

**Conclusion :** ne pas raccorder les RPC Paie à l'application, ne pas déclarer cette branche prête pour la recette ou la production et ne pas présenter les préparations privées comme actives. Avant toute activation, confirmer les schémas et permissions réels, fournir une validation/reconstruction serveur des calculs, protéger les nouvelles preuves contre tous les chemins de remise/rectification historiques, harmoniser les états de reprise et exécuter des tests d'intégration adaptés. Les migrations et prototypes datés du 20/22 décembre 2026 restent des candidats futurs.
