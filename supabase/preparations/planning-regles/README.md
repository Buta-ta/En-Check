# Laboratoire isolé — règles Planning et établissement d'un bulletin

**Pas un backend de production, pas une migration et pas une activation.** Le fichier `laboratoire.sql` est installé uniquement dans une base PGlite éphémère par le test. Il refuse par défaut de s'exécuter sans le drapeau explicite de test. Il n'utilise ni les tables métiers, ni les comptes Auth, ni les RPC de production ; son identité, ses droits, son horloge et ses données de paie sont fictifs. Aucune interface de l'application ne l'appelle.

Le laboratoire explore :
- l'établissement explicite d'une photographie de bulletin distincte d'un aperçu, sans envoi ni réécriture du document ;
- la protection par entreprise, salarié et période ;
- l'ancienneté limitée, le motif, l'administrateur et la confirmation pour un bulletin protégé ;
- l'audit avant/après atomique avec la correction, le refus de révision périmée et l'immutabilité du bulletin et des journaux ;
- un verrou commun aux écritures de ce seul laboratoire pour l'établissement et la correction.

Tests : `npx vitest run supabase/preparations/planning-regles/laboratoire.test.js`.

## Limites bloquantes

- Les verrous ne coordonnent **que** les appels de laboratoire ; les chemins historiques de paie et de Planning ne les prennent pas. Une vraie garantie nécessite d'intégrer les lecteurs et toutes les écritures pertinentes dans un même contrat transactionnel et de traiter les clients anciens.
- Les bulletins existants, rectifications, suppressions, statuts, aperçu et établissement doivent être inventoriés et couverts sans exposer les montants aux managers. L'absence dans la table factice ne prouve rien sur la base réelle.
- La date locale de référence est fournie par la fixture de test. Le serveur réel doit la calculer avec son horloge et le fuseau vérifié de l'entreprise.
- Le rôle et le périmètre sont des fixtures ; il reste à utiliser et éprouver les vraies identités Auth, les contrôles Planning/Paie, RLS, MFA, rôles personnalisés et l'accès au journal.
- Les validations horaires complètes, l'interface d'établissement, la récupération de preuve, la migration des états existants, la politique d'accès aux photographies et les fonctions de réglage/écriture réelles ne sont pas réalisées.
- Les tests PGlite ne prouvent pas le comportement multi-session, les autorisations réelles ni les courses entre la paie et le planning en production.

La modale de réglage de l'application reste indisponible si le serveur ne confirme pas les protections. Aucun contrat serveur actif n'est livré ici ; ne pas lever ce garde-fou sur la base des tests de ce laboratoire.

## Préparation du contrat des réglages

`reglages_preparation.sql` prépare séparément les signatures appelées par la modale. Il est hors migrations, non installé et ne donne **aucun** droit d'exécution à `authenticated` ou `anon`. La lecture vérifie le garde Planning existant ; pour modifier, le brouillon restreint aux rôles administrateurs actifs non personnalisés disposant des droits Planning. Ce choix conservateur ne prouve pas que tous les administrateurs réels souhaités seront autorisés.

Le retour signale toujours `protection_active: false` et l'enregistrement échoue inconditionnellement (`55000`). Le code d'écriture et le journal sont préparés derrière ce verrou mais ne sont pas activables tels quels ; le contrôle de révision et la transaction du journal ont seulement été exercés en changeant le verrou **en mémoire dans une transaction de test**, pas dans le fichier livré.

`reglages_preparation.test.js` utilise des fonctions d'identité et de droits simulées et octroie temporairement uniquement les deux fonctions extérieures, dans sa base éphémère. Aucun grant n'est ajouté à la fonction privée `encheck_fiche_planning_autorise` ; aucune preuve Auth/RLS réelle n'en résulte.

Le test de signatures `cablageRpc.test.js` reconnaît explicitement ce contrat préparé ainsi que les deux contrats Planning déjà présents hors migrations. Il vérifie les noms et paramètres déclarés dans le dépôt ; il ne démontre ni leur installation, ni leurs autorisations, ni leur compatibilité réelle avec une instance.

## Préparation de correction datée

`correction_preparation.sql` prépare une écriture d'une seule date, avec lecture du fuseau serveur, contrôle d'ancienneté, motif, comparaison de révision, refus d'une période de bulletin illisible et journal avant/après dans la même transaction. Les entrées d'horaire et de pause sont contrôlées. Le script ne donne aucun droit aux clients et la fonction refuse systématiquement toute écriture (`55000`) : elle n'est pas appelée par l'application.

`correction_preparation.test.js` installe le SQL sur des tables et identités fictives, puis modifie le verrou **uniquement dans une transaction de test en mémoire** pour exercer les branches futures. Il vérifie notamment le refus conservateur de toute correction manager tant que son périmètre individuel n'est pas vérifié, la confirmation de l'administrateur sur bulletin protégé, la limite et l'annulation si le journal échoue. Le journal et les montants sont lus par le propriétaire de la base de test seulement.

**Ce brouillon ne constitue pas une solution activable :** les bulletins établis non envoyés ne sont pas encore une source réelle branchée, le verrou n'est pas pris par les anciens clients de paie ni toutes les écritures de Planning, l'évaluation du périmètre du manager n'est pas prouvée et les statuts/archives de bulletins doivent être confirmés. Son refus inconditionnel et l'absence de grants doivent rester en place. Les tests PGlite ne prouvent ni Auth/RLS, ni courses multi-session réelles.

## Préparation d'établissement

`etablissement_preparation.sql` décrit une photographie de bulletin distincte de l'aperçu, avec table privée, contrôle d'identité/entreprise/MFA et permission Paie, refus de remplacement et protection contre la modification ou suppression directe. La fonction refuse systématiquement l'établissement et aucun droit client n'est accordé. L'ébauche n'a ni validation métier/fiscale suffisante, ni intégration dans la page Paie ; une photographie fournie par le navigateur ne doit pas être considérée comme validée sans contrôle dédié.

Dans les tests uniquement, les versions déverrouillées en mémoire simulent une photographie établie non envoyée ; la correction préparée sait consulter la table préparée sans retourner son contenu. Aucune des deux fonctions n'est active et l'application réelle n'écrit pas dans cette table. Le verrou partagé préparé ne protège pas les envois et écritures historiques tant que ceux-ci ne l'utilisent pas. Les SQL ne sont pas des migrations à exécuter.

## Assemblage et fenêtre d'exception

`integration_preparation.test.js` installe les quatre préparations dans une même base PGlite fictive. Il vérifie d'abord qu'elles refusent les opérations, puis ouvre les quatre verrous **uniquement en mémoire et dans une transaction de test** pour enchaîner réglage, établissement non envoyé, refus du manager et correction confirmée de l'administrateur, sans changer le bulletin. Ce test ne prouve ni le comportement concurrent multi-session, ni l'intégration aux applications réelles.

La fenêtre d'exception locale sait préparer le parcours rétroactif : elle attend une réponse serveur complète, de la bonne entreprise/personne/date, qui confirme explicitement l'activation et l'autorisation ; elle demande le motif et, pour un bulletin protégé, la confirmation. La réponse actuelle de prélecture SQL déclare toujours `protection_active: false` et les fonctions ne sont pas accordées aux clients : ce parcours reste donc bloqué. En cas d'absence, d'erreur ou de réponse partielle, il n'y a aucun repli vers l'ancien enregistrement. La validation réelle des droits et de la clôture doit rester côté serveur.

Dans l'établissement simulé, les périodes d'un même salarié qui se chevauchent sont désormais refusées, y compris face à un bulletin historique ; une période historique illisible bloque aussi l'opération. Un bulletin d'un autre salarié ne bloque pas. Ces contrôles restent insuffisants pour une activation : les parcours historiques ne prennent pas tous le verrou et la photographie cliente n'est pas validée.

Le test `droits_sources.test.js` extrait certaines fonctions de migrations du dépôt et les exerce sur des tables et identités fictives. Il met notamment en évidence que l'autorisation Planning existante porte sur entreprise/action et ne prend pas le salarié en paramètre. Il ne valide pas les droits Auth/RLS réels.

`planning_rpc_candidate.test.js` extrait les sept dernières définitions des RPC Planning du candidat et applique aux sept fonctions les signatures et rôles extraits de ses blocs `REVOKE`/`GRANT`. Il les exécute sur PGlite avec identités, autorisations, entreprise, salariés et périodes de bulletin fictifs. Ses quatorze scénarios couvrent l’écriture future atomique, la distinction entre révision invalide et date passée, les doublons, les révisions périmées sur écriture et correction rétroactive, les périodes protégées, les seuils inclusifs du jour courant et des fenêtres 7/30 jours, les rôles manager/personnalisé, le motif et la confirmation pour une correction passée, la lecture complète des exceptions et de l’historique, les réglages 7/30 jours avec journal et révision, l’ACL `authenticated` sans `anon`/`PUBLIC`, ainsi que l’ordre statique de la relecture de l’horloge après verrou. Ce test ne joue pas toute la migration, ne valide pas Auth/RLS réel ni une course multi-session. Commande : `npx vitest run supabase/preparations/planning-regles/planning_rpc_candidate.test.js`.

### Archives dans les simulations

Le SQL d'établissement contient maintenant un helper privé, non accessible aux clients, également utilisé par la correction préparée. Il examine les archives fictives pour empêcher qu'une suppression physique du bulletin rende sa période apparemment ouverte. Une archive couvrante protège le salarié ; identité illisible ou dates invalides pour le salarié concerné bloquent. Par prudence, une identité illisible bloque tous les salariés : cette règle volontairement restrictive, ainsi que le parcours intégral non indexé, exigent une conception et une validation réelles avant toute activation. L'ordre de préparation est réglages, établissement puis correction. Les essais n'exposent ni montants ni détails au client.

## Remise depuis une preuve — préparation privée

`remise_preparation.sql` ébauche une insertion unique d'un bulletin à partir de la photographie établie, sous le même verrou salarié que la correction préparée. Il refuse toute période déjà occupée ou archivée et ne fait ni upsert ni recalcul. La rectification reste une opération distincte **non implémentée** ; le parcours ne remplace donc pas les envois existants. La fonction est fermée, sans grant client, non appelée par l'application et ne valide pas encore le calcul. Les tests isolés vérifient notamment refus d'activation, double remise, refus d'identité incohérente et absence d'écriture si insertion échoue. Pas de démonstration de concurrence multisession ou Auth/RLS réelle.

## État de la migration Planning/Paie

### État avant application — snapshot du 15 octobre 2026

La vérification initiale en lecture seule avait confirmé les versions `20261219171916`, `20261219172413` et `20261219172452` en production. À cette date, `encheck_horaire_exception_datee_lire` ne contenait pas le contrôle manager direct et la migration candidate n'était pas installée. Le test PGlite couvrait le refus hors périmètre puis l'accès après rattachement direct, sans valider Auth/RLS/PostgREST réels.

### État après application — projet de production

La migration est maintenant enregistrée dans Supabase sous la version **`20261219221725`**, nom `planning_paie_verrous_confirmation`; le fichier local porte le même identifiant. La vérification du catalogue après application a confirmé les cinq tables nouvelles, RLS activée et aucun privilège direct `SELECT`/`INSERT`/`UPDATE`/`DELETE` pour `authenticated` ni `SELECT` pour `anon`; les 14 triggers attendus sont présents et actifs. La lecture quotidienne des exceptions appelle maintenant `encheck_planning_manager_cible_autorise`. L'exécution de l'ancien endpoint `encheck_paie_bulletin_etablir_v1` est révoquée pour `authenticated`, et l'endpoint explicite v2 est accordé. DB, REST et Auth rapportent `ACTIVE_HEALTHY`.

Cette migration a appliqué du DDL; aucune ligne réelle de bulletin n'a été lue ou modifiée. Les contrôles ci-dessus sont des vérifications de catalogue et de santé, pas un test Auth/PostgREST avec JWT utilisateur réel. Les tests PGlite utilisent des identités/helpers simulés.

### Limites Paie qui restent ouvertes

Le durcissement d'archive est enregistré sous `20261219171916`. L'archive a RLS, la politique permissive historique et une politique restrictive admin; `anon` n'a pas `SELECT`. La table distincte `employee_payslips` conserve des privilèges directs `SELECT`/`INSERT`/`UPDATE`/`DELETE` pour `authenticated`, sous ses politiques RLS et triggers. L'écran `FichesPaie.jsx` utilise toujours `publishPayrollBatch`; la libération et l'insertion sont deux opérations distinctes et non atomiques. Le nouveau chemin Paie v2 n'est pas raccordé à cet écran et ne recalcule pas côté serveur les montants fournis par le client. La migration ne règle donc pas ces risques de compatibilité/intégrité du flux historique; ne pas déclarer l'ensemble des parcours Paie atomiques ou calculés côté serveur.

### Vérifications locales de cette passe

- `npx vitest run supabase/preparations/planning-regles supabase/preparations/planning-titres` : **118 tests réussis, 12 fichiers**; inclut le test de périmètre manager.
- `CI=true npm test` : **588 fichiers, 7 630 tests réussis et 1 échec attendu**; code de sortie 0.
- `node --test tests/edge/*.mjs` : **84/84**; `scripts/test-pointage-photo-codec.sh` : **2/2**; `scripts/check-admin-mfa-recovery.sh` : réussi.
- `npx eslint src --config eslint.gate.config.js` : **0 erreur, 6 avertissements**. `npm run lint` global reste en échec à cause de deux blocs vides dans l'artefact Edge généré `supabase/functions/resume-quotidien/deploiement.js`; le contrôle CI ciblé passe.
- `npm run build` et `git diff --check` réussissent, avec avertissements Vite habituels sur les imports/exports et la taille des bundles.

Cette réconciliation a depuis été suivie par l'application de la migration `20261219221725` en production. La PR #709 n'est pas encore fusionnée et aucun nouveau déploiement Vercel de production n'est encore confirmé. Ne pas considérer les simulations PGlite ou les vérifications de catalogue/santé comme une preuve d'intégration Auth/RLS avec JWT utilisateur réel.
