# Contrat backend — notifications et alertes EnCHECK

Statut : le flux Radar est raccordé à la cloche, aux toasts récents et importants, ainsi qu’au card Notifications du dashboard. Le modal « Réglage général » de Mon entreprise expose les bascules réellement gérées par le backend et conserve les réglages métier déjà présents. Le socle Radar, la file d’envoi et les producteurs de repos, retraite, échéance contrat et échéance de paie BJ mensuelle sont présents dans le dépôt. Les migrations/fonctions ne sont pas déployées ni activées depuis cette branche; les anciennes sources et certains producteurs restent à terminer/auditer.

## Surfaces produit déjà raccordées

- `useNotifications.js` lit `radar_signal_feed_for_admin` en plus des notifications historiques; l'état lu passe par `radar_signal_set_personal_state`. Les scans et l’envoi push legacy ne sont plus déclenchés par le navigateur.
- Les alertes Radar critiques/avertissement récentes déclenchent un toast dédupliqué localement par administrateur. Le card dashboard réutilise les mêmes signaux et le clic les marque comme lus avant navigation.
- `ReglageGeneralRetraiteEntreprise` héberge désormais le catalogue d’alertes dans son propre modal, avec une interface néobrutaliste; la retraite demeure spécifique au Bénin. Les bascules d’alertes sont enregistrées immédiatement via RPC.
- Le catalogue n’expose pas comme modifiables les alertes conservées dans des pages métier. Les seuils hebdomadaires et de repos gardent leurs paramètres versionnés.
- `/signaux` utilise `radar_signal_worklist_for_admin`; lecture personnelle, report 1/7 jours et résolution partagée sont raccordés. L’API renvoie aussi les états d’envoi par canal pour l’administrateur courant.

## À quoi sert `/signaux` (produit)

C’est la file de vérification transversale de l’entreprise : elle rassemble les faits que les détecteurs ont observés, montre leur preuve/limite, indique l’urgence puis ouvre l’écran métier où agir (pointages, bornes, paie, dossier RH). Elle ne remplace pas ces écrans, ne fait pas la paie et ne certifie pas une conformité. Elle n’est utile que si les producteurs persistent des faits fiables et qu’un responsable les traite.

État de `/signaux` : lecture et filtres par famille/gravité, preuve visible, lien d’action, lecture/report personnel, résolution partagée réservée aux administrateurs et aperçu des états de livraison de l’administrateur courant. Le contrôle fournisseur reste limité aux statuts et au canal; aucune donnée de destination n’est exposée.

## Architecture et preuve

`radar_signals` reste le registre canonique des alertes métier; `encheck_notifications_entreprise` (avis persistants), notifications temps réel et résumé quotidien restent distincts. Tout signal doit établir son périmètre, provenance, état des sources, preuves/limites, gravité/horizon, validité/résolution et action structurée. Les règles pays/version/date d'effet ne sont conservées que lorsque le contrôle repose réellement dessus. Un seuil configurable à lui seul ne devient jamais une conclusion juridique; une source `partial`, `unavailable` ou `stale` ne devient jamais « aucune anomalie ».

## Producteur repos quotidien

`supabase/functions/radar-daily-rest/` scanne les entreprises/employés actifs, charge les pointages réels récents, exclut les sorties automatiques ou remplacées et compare le dernier repos mesurable à la règle versionnée personnelle/entreprise (verrou/abandon inclus) ou, à défaut, au réglage explicite `repos_quotidien_heures`. Sans minimum valide ou sans preuves suffisantes, il n'émet pas de signal de conformité ou de violation; le compteur `unavailable` est renvoyé au job. Une violation constatée après une reprise reçoit un signal `repos_quotidien` idempotent par salarié/date locale, contenant sortie, reprise, heures mesurées, minimum, origine/version du réglage, pays et fuseau quand disponibles. Le texte précise que c'est un écart par rapport à un réglage, pas une conclusion juridique. L'écriture passe par `radar_repos_quotidien_enregistrer`, réservé au JWT `service_role`, qui valide entreprise/salarié actif et les valeurs avant l'upsert. Préférence spécifique `repos_quotidien` ajoutée au catalogue des types.

Lorsqu’un contrôle dispose d’une preuve complète et constate que le repos est conforme, le worker clôt les signaux quotidiens ouverts du salarié et annule les livraisons encore en attente; si la source/règle est indisponible, il ne conclut pas à la conformité et ne résout rien. Le scan Edge est protégé par `RADAR_DAILY_REST_SECRET` (32 caractères minimum). La migration `20261228000006_radar_repos_quotidien_planification.sql` ajoute un cron toutes les 15 minutes mais le laisse désactivé. Il attend les paramètres serveur `radar_daily_rest_url` et `radar_daily_rest_secret` et le déploiement contrôlé de la fonction. Les contrôles sans preuve/règle valide ne sont pas encore persistés dans une table de run; ils apparaissent dans les compteurs du job seulement. Les schémas/colonnes existants et le comportement du déploiement restent à valider en staging réel.

## File et transport

`20261228000001` ferme les écritures directes authenticated sur les tables Radar. `20261228000002` fournit état personnel et préférences via RPC protégées. `20261228000003` ajoute provenance/outbox idempotente, trigger d'enqueue et backfill des signaux ouverts existants, réclamation concurrente, journal d'essais et reprises limitées aux échecs certains; les résultats incertains ne sont jamais relancés automatiquement. `radar-notifications` revérifie signal, préférence et habilitation juste avant l'envoi, puis adapte à `send-email`/`send-push`. `20261228000004` crée le cron du worker mais le laisse inactif. L'envoi ne peut être activé qu'après déploiement et validation des secrets/URLs serveur.

## Autres producteurs à traiter

| Domaine | État |
|---|---|
| Repos hebdomadaire | `radar_detect_repos_insuffisant`, distinct du repos quotidien. |
| Alerte hebdomadaire | Migration `20261228000007` remplace le seuil codé 48 h par la règle d’alerte et l’activation versionnées applicables au lundi local; seuil, origine, date d’effet, pays et état source sont joints au signal. Au-dessus du palier 1, code `plafond_hebdomadaire`; au-dessus du palier 2, code distinct `alerte_hebdo_niveau2`. Les deux restent des avertissements de vérification, pas des verdicts juridiques. |
| Échéance de contrat | Migration `20261228000009` persiste la date `employees.contract_end_date` lorsqu’elle entre dans la fenêtre de 30 jours déjà utilisée par les déclencheurs RH; vérification du dossier demandée, sans conclure que le contrat prend légalement fin ou doit être renouvelé. |
| Pointages manqués/anormaux | Plusieurs sources temps réel et détecteurs Radar à dédoublonner. |
| Heures supplémentaires hebdomadaires | Le détecteur Radar hebdomadaire utilise désormais seuil + activation versionnés; la persistance Radar déclenche automatiquement l’outbox. L’alerte applicative dédiée (individuelle/second palier) n’est pas encore raccordée comme type séparé. |
| Échéance de paie | Migration `20261228000013` remplace le repère fixe du 10 par une politique juridictionnelle versionnée. Le texte de l’art. 222 (paiement mensuel au plus tard huit jours après la fin du mois travaillé) a été contrôlé dans le PDF « Code social et jurisprudence » publié par le Ministère du Travail et de la Fonction Publique / Direction Générale du Travail : https://preprodmtfp.gouv.bj/pprod-sitewebapi/storage/docs/2411050055-881pdf.pdf. Seule cette règle BJ mensuelle est activée; la détection reste silencieuse si le pays n’a pas de fiche activée, si la fréquence d’un salarié est inconnue/non mensuelle, ou si aucun salarié actif. Le signal est un rappel de préparation, pas une preuve de retard de paiement. |
| Rappels RH retraite | Migration `20261228000008` et producteur quotidien Edge réutilisent les réglages BJ, `reminder_enabled`, les délais et la vérification de naissance; RPC service-role idempotentes, signaux résolus lorsque le rappel n’est plus applicable. Rappel préparatoire uniquement, jamais décision d’admissibilité/pension. Les autres échéances RH (contrat, permis, documents) restent à cartographier/raccorder. |
| Résumé quotidien | Digest d'activité existant et séparé; pas de remplacement prévu. |

## Sécurité et déploiement

Aucun déploiement Supabase n'a été effectué. Appliquer les migrations dans l'ordre, déployer les deux Edge Functions, mettre les secrets uniquement dans le coffre serveur/paramètres, auditer `pg_cron`/`pg_net`, lancer des tests staging avant activation. Vérifier particulièrement les volumes du scan quotidien, les colonnes de schéma exactes et la configuration des providers. Le cron n'est pas activé par une migration.

## Audit à distance des RPC historiques (lecture seule)

Le projet connecté est `en-check`; l’inspection Supabase actuelle ne retourne qu’une branche `main` par défaut et aucun projet staging distinct. La création d’une branche avait déjà été refusée par le plan Supabase (`402 entitlement_required`, branching réservé au plan Pro ou supérieur); cette restriction n’a pas été contournée et aucune nouvelle tentative de création ni aucun SQL de modification n’a été fait sur la production. Les migrations/Edge Functions/secrets/crons restent donc à valider sur un staging explicitement fourni ou rendu disponible par le plan.

L’inspection en lecture seule a trouvé `encheck_signaux_controler(uuid,date,boolean)`, `encheck_signaux_apercu(uuid)` et `encheck_alerte_poser(...)` dans la base distante alors que leur source n’est pas dans les migrations du dépôt. Tous étaient `SECURITY DEFINER` et exécutables par `authenticated`; le contrôleur ne vérifiait pas réellement le périmètre (le contrôle d’accès était commenté) et la primitive d’écriture ne faisait aucun contrôle de rôle. La migration locale `20261228000011` révoque l’exécution client, garde le service role et ajoute un runner serveur désactivé par défaut. En conséquence, le hook frontend a cessé d’appeler ces fonctions. Cette correction doit être testée sur un vrai staging avant déploiement.

## Travaux qui restent

1. Appliquer en staging, dans l’ordre, les migrations `20261228000001` à `20261228000012`; valider les RPC, le catalogue, les permissions et le nouveau worklist sur le vrai schéma/RLS avant tout déploiement production.
2. Déployer `radar-daily-rest` et `radar-notifications`, poser leurs secrets/URLs côté serveur, puis activer les deux crons uniquement après contrôle de charge et test d’un signal de bout en bout. Le cron historique des détecteurs Radar/alertes continue d’exister, mais son état actif réel doit être vérifié en staging.
3. Tester la migration `20261228000011` sur staging : elle corrige l’exécution des anciennes RPC `SECURITY DEFINER`, installe un runner serveur inactif et déplace les scans hors du navigateur. Cartographier les autres règles RH (permis/documents) et vérifier les résultats/volumes du runner avant activation.
4. L’art. 222 a été vérifié dans le PDF publié par le Ministère du Travail / Direction Générale du Travail (lien au tableau ci-dessus); ce contrôle valide le texte de la règle citée, pas l’ensemble des conventions collectives ni toutes ses interprétations. La migration `20261228000013` exige que tous les salariés actifs aient une fréquence mensuelle connue; aucun autre pays n’est activé par extrapolation. Valider les noms/valeurs des champs de pays et fréquence sur le vrai schéma en staging avant déploiement.
5. Le push legacy depuis `useNotifications.js` est retiré afin d’éviter un second chemin automatique concurrent avec l’outbox Radar. Le push manuel de `MessagesSysteme.jsx` est distinct, réservé dans la fonction Edge au super-administrateur actif et conserve le tag `manual-push`; il n’est pas idempotent par signal Radar. La règle validée est appliquée localement dans `send-push` : une campagne entreprise ne lit que les abonnements explicitement rattachés à l’entreprise; un abonnement non rattaché n’est inclus que si un ou plusieurs comptes précis sont explicitement ciblés. Le sélecteur d’administrateur envoie désormais `admins.user_id` (auth.users.id), l’identifiant attendu par `push_subscriptions`, au lieu de `admins.id`. La diffusion globale reste explicitement globale. Tests locaux de périmètres et de l’identifiant administrateur ajoutés; doublons/recette réelle attendent le staging.
6. La page `/signaux` a maintenant lecture/report/résolution et état de livraison par RPC; des tests UI couvrent le modal, le worklist, le card et la déduplication des toasts. Il reste la recette réelle des permissions Manager/Admin, des changements d’entreprise et des notifications historiques concurrentes.
7. En production, vérifier qu’aucune alerte Radar lue ne crée des toasts répétés, que les notifications historiques ne doublonnent pas les nouveaux signaux, et que les signaux clôturés disparaissent du compteur sans masquer une source indisponible.

## Vérifications locales

Suite ciblée actuelle : 76 tests passent dans 11 fichiers, couvrant les détecteurs, les producteurs quotidien/retraite/contrat/paie, les RPC, les surfaces UI (modal, worklist, card, toasts) et le contrôle de sécurité des anciens appels client. ESLint ciblé ne signale pas d’erreur (un avertissement React préexistant demeure dans `DashboardExperience`), `git diff --check` et le build Vite passent. Aucun test Deno, staging réel, migration appliquée ni intégration provider n’a été validé.
