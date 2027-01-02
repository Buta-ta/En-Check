# Revue avant essai et activation — rappels accident

**État : préparation locale, non déployée, SQL volontairement bloqué.** Aucun rappel e-mail ou push n'est opérationnel dans le parcours accident. Ne pas retirer les gardes ni activer de tâche sans examen et accord explicites.

## Constat en lecture seule

- Le service `send-push` actuellement déployé accepte des identifiants individuels mais ajoute aussi un périmètre de tous les abonnés de l'entreprise ; il peut donc envoyer plus largement que prévu. Le job `encheck-radar-notifications` observé est inactif. Ces constats ne démontrent pas qu'un envoi indu ait eu lieu.
- `send-push`, `send-email` et `radar-notifications` existent. Aucun job `encheck-rappel-accident` ni les RPC `prototype_rappel_*` n'a été trouvé. La présence d'une fonction n'atteste pas de sa configuration ou de sa capacité réelle à envoyer.
- Les colonnes utilisées pour l'identité, les préférences et les abonnements existent ; cela ne valide ni les politiques d'accès effectives pour chaque session, ni l'état de chaque abonnement. Les valeurs secrètes et données individuelles n'ont pas été consultées.
- La version `send-push` distante diffère du fichier local. La compatibilité avec un secret serveur en base a été réintroduite localement, mais une revue complète des différences et des tests d'interopérabilité restent indispensables avant tout déploiement.

## Points de revue bloquants

1. Revoir le périmètre individuel des deux transports et leur compatibilité avec **les versions effectivement déployées** ; tester qu'aucun destinataire non choisi ne reçoit quoi que ce soit. Ne jamais déployer aveuglément une version locale par-dessus une fonction distante divergente.
2. Revoir les RPC candidates, les privilèges, les gardes MFA, l'absence de rôles personnalisés et l'accès effectif aux lignes. Vérifier les audits et mécanismes de revue RPC de l'installation réelle. Les tests PGlite emploient des fonctions de droits simulées.
3. Qualifier la course entre révocation d'accès ou retrait du dossier et appel au service externe ; une fois l'appel initié, ni l'annulation ni la base ne peuvent rappeler un message déjà transmis. Définir explicitement la limite de garantie acceptable.
4. Vérifier arrêt/reprise du worker, indicateurs des canaux, traitement des réponses ambiguës et alertes opérationnelles ; aucun renvoi automatique après un résultat incertain. Définir la conservation et le traitement des états bloqués. Vérifier que désactiver un canal arrête bien les prochaines tentatives.
5. Réconcilier le choix des canaux ponctuels avec les préférences Radar générales : le candidat exige les deux, ainsi qu'une adresse authentifiée ou un abonnement push actif. Confirmer ce comportement et tester sa présentation.
6. Tester le rendu HTML et texte dans plusieurs clients e-mail ; aucune identité de salarié ni donnée médicale ne figure dans le modèle. La date affichée est celle du rappel en heure du Bénin, pas une échéance légale.

## Essai envisagé, après accord

Utiliser un environnement d'essai isolé autorisé, avec données fictives et destinataire explicitement volontaire. Présenter d'abord la migration et le déploiement pour revue séparée. Installer les fonctions nécessaires et l'ordonnanceur **désactivé**, vérifier configuration et droits sans extraire de secrets, puis n'activer temporairement que les canaux de test convenus. Tester deux administrateurs, deux entreprises, révocation, retrait, MFA, consentement, absence d'abonnement et incident de transport. Un envoi accepté par un prestataire ne démontre pas la réception : vérifier séparément la boîte et l'appareil du volontaire. Aucun essai sur un salarié ou une adresse réelle sans accord.

La mise en production et l'activation permanente exigent une nouvelle revue du résultat, l'autorisation expresse de l'utilisateur et la coordination du projet. Le dépôt d'une déclaration reste une action distincte.

## Complément de vérification

- Le `SELECT` des politiques réellement déployées sur `work_accidents` confirme un contrôle restrictif d'identité, de rattachement, de canal, de MFA et de droit sur la ligne. La préparation doit encore être confrontée à ces fonctions réelles avec des sessions de test ; leur présence ne prouve pas les scénarios d'accès.
- La liste des branches Supabase ne montre que la branche par défaut. Aucun environnement isolé existant n'a été identifié. Aucun nouvel environnement n'a été créé.
- La récupération des fonctions e-mail et Radar renvoie un paquet binaire dont la sortie est tronquée : elle ne permet pas une comparaison complète. Ne pas déclarer ces fonctions compatibles sans autre source fiable.
- Le worker candidat passe maintenant `deno check`. Une reprise prudente des états bloqués après dix minutes marque l'envoi commencé « incertain » et le canal jamais commencé « échec », sans relance automatique ; un test PGlite couvre ce comportement. Un contrôle de type et des simulations ne remplacent pas un essai de transport, de concurrence et de droits réels.

## Tests en production autorisés par l'utilisateur : précontrôles sans écriture

Les services Auth, base et REST ont répondu sains. Les extensions `pg_cron` et `pg_net` sont installées. Le rôle anonyme n'a pas le privilège SELECT sur le registre ; le rôle authentifié l'a sous contrôle RLS. Le rôle authentifié n'a ni SELECT direct sur la file Radar ni droit d'exécuter sa réclamation ; `service_role` peut réclamer. Ces métadonnées ne sont pas un test de session individuelle ou de livraison.

Le job Radar reste inactif, et ni table de rappel candidate ni RPC de création candidate ne sont installées : il est donc impossible de faire un essai complet du nouveau parcours sans une modification préalable. Aucun message n'a été envoyé et aucune donnée n'a été créée ou modifiée pendant ces contrôles. La personne destinataire volontaire et l'appareil de test restent à identifier par l'utilisateur avant tout envoi.

## Proposition d'ordre de mise en service en production

1. Terminer la comparaison du code déployé et la revue du correctif push individuel ; tester les appels existants pour ne pas casser les autres notifications. Soumettre le déploiement de ce correctif pour accord.
2. Soumettre pour revue une migration additive du stockage et des RPC, à partir du candidat protégé. Par défaut, les deux canaux doivent rester fermés. Prévoir un retour arrière et ne pas activer de nouveaux calculs juridiques.
3. Soumettre le déploiement du worker et du modèle e-mail ainsi qu'une planification installée inactive. Vérifier la configuration et les droits réels sans extraire les secrets.
4. Convenu avec l'utilisateur : utiliser uniquement son propre compte volontaire et des données fictives identifiées, activer strictement le nécessaire pour un essai, vérifier les destinataires effectifs et l'état des transports, puis remettre en sécurité si l'essai échoue. Faire vérifier réception séparément ; un statut prestataire accepté ne la garantit pas.
5. Ne proposer l'activation permanente qu'après revue des résultats, et ne pas considérer l'autorisation de test comme une déclaration déposée ni comme un accord implicite pour d'autres travaux.

## Complément : destinataire désignée et comparaison push

L'utilisateur a autorisé les essais en production avec Emma BAYLE, administratrice d'EN-NOUS, ainsi que le correctif push et le stockage des rappels après revue de compatibilité, avec canaux et planification désactivés. Ce n'est pas une autorisation d'activation permanente.

La vérification en lecture seule confirme que son compte administrateur actif est rattaché activement à EN-NOUS, entreprise active au Bénin. Son identité Auth a une adresse confirmée, les alertes e-mail ne sont pas désactivées et trois abonnements push sont marqués actifs. Cela ne garantit ni l'accès effectif à un accident avec sa session et son MFA, ni le fonctionnement des appareils ou la réception. Aucune ligne de préférence Radar générale (`signal_code='all'`) n'existe pour ce compte et cette entreprise : les RPC candidates considèrent donc actuellement les deux canaux indisponibles. Ne pas créer ni modifier ses préférences sans coordination ; clarifier leur articulation avec le choix ponctuel du rappel.

La version distante `send-push` v36 a pu être lue. Son comportement correspond au code du commit `1057057` examiné pour le point de ciblage et la validation du secret ; un candidat isolé a été construit à partir de ce code historique, en ne changeant que le module de sélection des destinataires. Le candidat passe `deno check`. La sélection explicite devient exclusivement individuelle, y compris pour une liste vide : cette modification intentionnelle peut changer le comportement de clients existants qui comptaient sur l'union entreprise/personnes. L'inventaire des appels et les essais d'interopérabilité réels restent nécessaires ; la comparaison des fonctions e-mail et Radar reste incomplète. Le fichier local principal `send-push/index.ts` diffère encore de cette base historique et ne doit pas être déployé tel quel par simple hypothèse de compatibilité.

Aucun déploiement, migration, activation de canal ni envoi n'a été effectué. La revue du stockage candidat et des droits effectifs n'est pas achevée ; sa garde reste en place. L'autorisation de principe ne supprime pas les préconditions de revue et de ciblage sûr.

## Inventaire complémentaire des appels push

En lecture seule sur la base de production, `send_push_notification` appelle `send-push`. Six fonctions déclenchées l'utilisent : pointage, conflit, congés, bulletin, demande d'horaires et affectation de tâche. Les appels examinés ciblent soit une entreprise sans liste explicite, soit une liste de personnes sans entreprise ; le candidat conserve ces deux formes pour les listes non vides. Une liste explicitement vide change volontairement de comportement et ne diffuse plus. Le code local Radar et l'interface Messages système utilisent aussi le service ; Radar combine entreprise et liste et voit donc sa portée intentionnellement restreinte au destinataire désigné. Cet inventaire ne prouve ni l'absence d'appels externes ni la livraison réelle ; les identifiants utilisés dans les déclencheurs doivent aussi être confrontés aux abonnements effectifs sans envoyer à des tiers.

La PR GitHub #914 associée à la branche est déjà fusionnée ; il n'y a actuellement aucune PR ouverte pour les modifications locales de rappel. Ces modifications comprennent également des chantiers distincts qui ne doivent pas être inclus dans une fusion du rappel. Aucun changement de production supplémentaire n'a été fait.

## Revue complémentaire : résultats et blocages avant déploiement

- 52 tests ciblés (registre, modale, suivi, politique, stockage PGlite, transports simulés et planification) réussissent ; les tests React affichent des avertissements `act`. Le build Vite réussit avec avertissement sur la taille des bundles. Ces tests ne démontrent ni les droits d'une session Supabase réelle, ni l'interopérabilité du fournisseur ou d'un appareil.
- Le transport e-mail **local** candidat écrit dans `encheck_email_logs` l'adresse, le sujet et le contenu générique de la démarche. Les politiques réellement observées autorisent notamment la lecture par les superadministrateurs. Cela ne diffuse pas l'e-mail aux autres administrateurs, mais ne satisfait pas une interprétation stricte de confidentialité du suivi : la journalisation partagée et la possibilité de relance doivent être isolées ou redessinées avant tout raccordement. La version distante n'ayant pas été comparée intégralement, on ne lui attribue pas automatiquement ce comportement précis.
- Le worker candidat vérifie à nouveau compte, rattachement, pays, retrait, préférences et configuration. Il ne démontre pas la réévaluation complète des protections de session effectives (révocation de session, MFA, changement de mot de passe) ni leur signification pour une tâche différée ; il utilise une clé de service, sans session de l'utilisateur. Les fonctions réelles contrôlées établissent que le contrôle de ligne personnalisé retourne vrai si aucun rôle personnalisé n'est associé ; le worker écarte les affectations personnalisées mais cela ne constitue pas un test complet des droits de la personne au moment de l'envoi.
- Les préférences Radar manquantes d'Emma empêchent l'essai avec le candidat actuel, même si les deux canaux globaux étaient ouverts. Le comportement d'une demande ponctuelle de rappel face à ces préférences reste à arrêter sans modifier ses réglages silencieusement.
- La gestion d'une réponse fournisseur incertaine est simulée et ne relance pas automatiquement ; la conservation de l'état et les courses pendant un arrêt ou une révocation n'ont pas été testées sous concurrence réelle. Les abonnements marqués actifs ne garantissent pas la réception ; les deux fonctions distantes e-mail/Radar restent illisibles intégralement avec le connecteur.

Conclusion : les vérifications automatisées réalisables localement sont positives mais la revue d'intégration et de confidentialité n'est pas close. Ne pas déployer le worker ni ouvrir les canaux sur la base de ces seuls résultats. Corriger la journalisation privée, définir la revalidation d'autorisation différée et le choix de préférence, obtenir une source complète des fonctions distantes ou choisir des transports privés isolés, puis tester explicitement le ciblage et les droits sur le compte convenu. Aucune modification ni aucun envoi en production lors de cette revue.

## Transport e-mail privé candidat — correction locale

Un transport privé Brevo candidat a été ajouté hors déploiement et raccordé au worker candidat. Il compose le message générique pour une seule adresse vérifiée par le worker, n'utilise plus `send-email` ni sa table de journalisation partagée, ne transmet pas d'identifiant de dossier et n'effectue aucun repli automatique. Une réponse positive sans identifiant de message, une limitation, une erreur serveur ou une interruption sont traitées comme incertaines, sans deuxième tentative. Le fournisseur reçoit nécessairement l'adresse et le message et peut conserver ses propres journaux : leur confidentialité et leur conservation restent à vérifier. Il n'y a pas encore de limite d'envoi dédiée ni de vérification prouvée de la configuration Brevo ; les capacités de l'interface ne doivent donc pas être ouvertes sur la seule foi du drapeau SQL.

Quatre nouveaux tests injectent un fournisseur fictif, notamment pour l'unicité du destinataire et une réponse ambiguë ; les 11 tests ciblés du transport et du stockage réussissent. `deno check` du worker et ESLint ciblé réussissent. Aucun fournisseur réel n'a été appelé. La revalidation des droits différés, les préférences d'Emma, le ciblage push réellement déployé, la concurrence et l'intégration production demeurent à traiter avant tout envoi. Les gardes SQL restent en place ; aucun déploiement ni changement de préférences n'a été effectué.

## Contrôles complémentaires en production, sans écriture

- Emma possède huit préférences Radar par type de signal, toutes actives pour les deux canaux ; cela ne crée pas de préférence générale `all` et ne vaut pas automatiquement choix pour un rappel d'accident. Le candidat exige actuellement cette préférence générale absente, donc refuse les deux canaux. Aucun réglage n'a été modifié.
- Ses trois abonnements push actifs sont tous rattachés à EN-NOUS. Pour un envoi admin sur cette entreprise, la sélection actuelle de `send-push` v36 comprendrait 12 abonnements actifs : les trois d'Emma et neuf appartenant à d'autres comptes. Ce calcul utilise des métadonnées, sans expédition ; il confirme qu'un test via la fonction actuelle serait dangereux. Le correctif candidat n'est pas déployé et sa livraison réelle reste non testée.
- Les métadonnées Supabase indiquent que les noms de configuration Brevo et de l'expéditeur existent. Cela ne démontre ni la validité de la configuration, ni que l'expéditeur est vérifié, ni la délivrabilité ou la politique de conservation du fournisseur. L'accès au compte Brevo et à ses journaux n'est pas disponible ici ; ne pas déduire ces propriétés de la présence des noms.
- La sécurité réelle de session vérifie notamment l'identité, une session Auth non expirée et non révoquée, ainsi que le niveau MFA lorsqu'un facteur est enregistré ; le garde de canal vérifie aussi l'obligation de changement de mot de passe. Une tâche différée sous clé de service ne dispose pas de cette session : le candidat ne peut pas prétendre effectuer ces vérifications en l'état. La durée de validité de l'autorisation différée et l'effet d'une déconnexion ou révocation doivent être définis et implémentés, puis testés.

Une garde explicite fermée par défaut a été ajoutée localement au worker avant réconciliation et réclamation, indépendamment des drapeaux en base. Un test statique vérifie son emplacement ; les dix tests ciblés de cette étape, Deno check et ESLint passent. Cette garde n'est pas un contrôle d'autorisation complet ; elle empêche seulement l'activation accidentelle du prototype tant que le contrat reste non validé. Aucun déploiement, changement de préférences ou message en production n'a été effectué.

## Choix utilisateur et implémentation locale de l'autorisation différée

L'utilisateur a validé un choix du rappel indépendant de Radar et un rappel qui survit à une déconnexion normale, sous réserve de la revalidation des droits et des événements de sécurité. Les capacités SQL et le worker candidats ne dépendent plus des préférences Radar ; les alertes e-mail désactivées sur la fiche restent bloquantes. Aucun réglage Radar d'Emma n'a été modifié.

Le SQL candidat stocke maintenant l'identité Auth, un marqueur de modification Auth et le dernier événement de compte au moment de la création par une session autorisée. Une RPC réservée au service recontrôle l'identité, l'état du compte, le rattachement, l'entreprise, l'accident et son retrait, et refuse notamment une révocation de session postérieure, une nouvelle action sur le compte, une récupération MFA, une exigence de mot de passe, un changement Auth ou un rôle personnalisé. Le worker appelle cette RPC avant chaque canal et recontrôle également les disponibilités propres au canal. Aucun jeton de session n'est conservé. Cette première politique est volontairement prudente : certains changements de compte non dangereux peuvent invalider un rappel et exiger une nouvelle programmation.

Les tests PGlite utilisent des tables de sécurité simulées ; ils couvrent identité inchangée sans session, absence de préférence Radar, alertes e-mail désactivées, révocation, événement de compte, retrait, rattachement, récupération MFA et changement Auth. Ils ne prouvent pas que tous les événements de sécurité réels modifient les marqueurs observés ni qu'une déconnexion normale ne modifie pas le marqueur Auth dans toutes les configurations. La course entre dernier contrôle et appel fournisseur persiste. La garde du worker reste donc fermée ; SQL toujours protégé, hors migrations, aucun déploiement ni envoi réel. Le correctif push en production reste indispensable.

## Installation partielle autorisée en production

La migration `20270101141338_rappels_accident_stockage_desactive` a installé seulement les trois tables privées et l'index, avec RLS et accès direct refusé aux rôles `anon` et `authenticated`. Vérification post-installation : zéro rappel, zéro livraison, e-mail et push désactivés ; aucune RPC de création n'est installée. Son fichier correspondant figure dans `supabase/migrations/`. Ne pas appliquer tel quel le SQL candidat complet : ses tables existent désormais en production ; une éventuelle migration de RPC devra partir de cet état, être revue et testée séparément.

Le worker candidat n'a pas été déployé ni déverrouillé : le transport push déployé peut toujours viser neuf abonnements d'autres comptes en plus de ceux d'Emma, et le contrôle d'autorisation différée n'a pas été vérifié avec des sessions réelles. Aucun canal, cron ou envoi n'a été activé. L'installation des seules tables ne rend pas les rappels opérationnels.

## Adaptation après installation du stockage

Le fichier protégé `stockage-candidat.sql` ne recrée plus les tables : il prépare uniquement les RPC à partir de la migration de stockage `20270101141338`. Il vérifie d'abord que les trois tables existent, que les canaux restent fermés, que la RLS est active et qu'aucun privilège de table n'est accordé à `anon` ou `authenticated`. Tests PGlite : absence du stockage, garde active, canal ouvert, RLS désactivée et droit d'insertion accordé sont rejetés ; les RPC sont ensuite testées au-dessus de la migration de stockage, et non plus d'une copie des tables.

Vérification en lecture seule sur Supabase : les trois tables sont présentes avec RLS, sans privilège de table pour les rôles `anon` et `authenticated`, et les deux canaux sont désactivés. Aucun SQL candidat n'a été appliqué en production durant cette étape ; les RPC, le worker et le correctif push restent à installer après validation de leurs contrôles réels.

## Déploiement partiel de la chaîne

- `send-push` v37 est déployée : la sélection individuelle remplace l'union entreprise + personnes. La version produite conserve l'authentification et les transports de v36 ; les cinq tests locaux de ciblage passent. Un POST sans authentification a reçu 401 sans envoi. La réception réelle, l'interopérabilité de tous les appelants et les sessions superadmin n'ont pas été testées.
- Les migrations `20270102104830_rappels_accident_rpc_interface_desactivees` et `20270102104921_rappels_accident_rpc_worker_desactivees` sont appliquées. Ne pas réappliquer `stockage-candidat.sql` qui contient ces RPC : il reste une copie protégée de test. Vérification des privilèges : les RPC d'interface ne sont accessibles qu'aux rôles authentifiés (et service), les RPC de traitement au service seulement, aucune n'est exécutable par anon.
- Les drapeaux de canal restent fermés. Le worker HTTP, ses secrets et son ordonnanceur ne sont pas installés ; aucune notification n'a été envoyée. Les autorisations différées doivent encore être testées avec une session réelle et les chemins de révocation ; la garde du worker reste fermée. Les noms de migration sont enregistrés dans le dépôt.
