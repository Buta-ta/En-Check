# Rappels accident privés — préparation non activée

Aucune migration, RPC, tâche planifiée, fonction déployée ni livraison n'est activée par ce dossier. `stockage-candidat.sql` est un prototype SQL incomplet hors migrations, protégé par une garde qui empêche son application ; ses tests retirent cette garde uniquement dans une base PGlite en mémoire. Les canaux En-Check restent désactivés dans l'interface tant que la chaîne complète n'est pas prête et vérifiée. `politique.js` est un prototype de logique pure, pas un contrôle de sécurité ni un service de rappel.

## Constat Radar

La migration `20261228000003_radar_provenance_and_delivery.sql` crée automatiquement des livraisons lors de l'insertion d'un signal pour tous les administrateurs éligibles et abonnés. Le worker vérifie à nouveau leurs préférences. Les signaux et leur résolution sont conçus pour être partagés dans l'entreprise ; les politiques et RPC de lecture doivent toutes être prises en compte. Créer naïvement un signal accident y exposerait potentiellement son existence à d'autres personnes, et pourrait déclencher des notifications non souhaitées.

## Contrat proposé à revoir

- Stockage séparé et privé : entreprise, accident, créateur dérivé de la session, démarche, instant UTC, canaux choisis, état et suivi d'envoi. Pas d'identité du salarié ni de faits médicaux dans les messages ; supprimer ou limiter les journaux sensibles. Ne pas écrire dans les dates de déclaration.
- Création et consultation par RPC autorisées : identité serveur non fournie par le client ; vérifier administrateur actif, accès entreprise et accident, canal d'accès, MFA et droits personnalisés existants. Bien vérifier la visibilité de la ligne d'accident réelle, sans détourner les contrôles RLS par un `security definer`. Toute lecture, modification ou annulation doit être limitée au créateur encore habilité. Vérifier les politiques effectivement déployées.
- Planification serveur persistante : le client transmet un instant explicite ; traitement atomique des échéances (verrouillage et `skip locked`), idempotence par rappel et canal, reprise documentée après interruption. Heure souhaitée ≠ garantie de réception instantanée. Choix manuel possible sans date d'information ; aucun calcul légal ajouté.
- Réutiliser les **transports** `send-email` et `send-push` et les conventions de suivi du worker Radar, sans insérer le rappel privé dans le flux partagé ni appeler le déclencheur qui diffuse aux administrateurs. Le destinataire est exclusivement le créateur ; aucun identifiant ou adresse choisi par le navigateur. Vérifier à l'envoi identité, entreprise, accès et canal ; préciser l'articulation entre choix ponctuel, consentements et préférences Radar avant implémentation.
- Le serveur vérifie les prérequis d'envoi (adresse confirmée et abonnement push, configuration et service), sans exposer de secrets. Distinguer programmé, pris en charge, accepté par le prestataire, échec et résultat incertain ; accepté ne prouve pas réception ni lecture. Ne pas relancer automatiquement une tentative incertaine. Prévoir annulation et traitement explicite du retrait de l'accident ou de la révocation des droits ; une annulation ne peut pas rappeler un message déjà transmis.
- Tests indispensables : deux administrateurs d'une même entreprise, deux entreprises, changements de droits, MFA, identité usurpée, absence de date d'information, horaires/fuseaux, concurrence et redémarrage, annulation pendant traitement, indisponibilité fournisseurs et double émission. Tester la confidentialité des messages et de tous les chemins de lecture. Tester les transports réels dans un environnement autorisé avant activation.

## Questions de revue

Confirmer si un rappel personnalisé doit outrepasser ou respecter un réglage Radar général désactivé ; mode d'annulation si le dépôt est enregistré ; droits des rôles personnalisés ; durée de conservation ; retard maximal et comportement après panne prolongée. Contrôler la configuration et l'état réels des tâches et fonctions en production sans lire ni afficher leurs secrets. Toute migration, activation et tout déploiement exigent une validation préalable.

## État du prototype SQL

Le candidat prépare une table privée, des RPC de création, lecture et annulation, et une réclamation atomique des échéances. L’interface appelle les RPC candidates uniquement lorsqu’elles sont installées et que les capacités correspondantes sont ouvertes. En leur absence ou en cas d’erreur, elle désactive les canaux. Le prototype SQL ne transmet aucun message. Les tests utilisent des fonctions d’autorisation simulées : ils ne prouvent pas les politiques ou le MFA réellement déployés, ni la sûreté de tous les accès concurrents. Avant toute activation, il reste notamment à définir et tester le contrôle des droits au moment de l’envoi, les livraisons distinctes par canal, les cas incertains, l’annulation concurrente et le retrait, ainsi que l’intégration des transports et le suivi. Aucun cron n’est créé.

## Livraison candidate et blocages

`livraison-candidat.js` et `worker-candidat.ts` préparent le traitement privé avec une tentative distincte par canal. Ils ne sont ni déployés ni invoqués par un cron actif. Un ordonnanceur candidat séparé est protégé par une garde et désactivé par défaut. Le choix ponctuel des canaux est indépendant de Radar, conformément à la décision de l'utilisateur ; la désactivation des alertes e-mail sur la fiche reste respectée. Les prérequis techniques et l'autorisation différée ne sont pas encore validés en production.

Le fournisseur push existant sélectionnait toute l'entreprise même avec `user_ids`, et le service e-mail pouvait diffuser à l'entreprise après une sélection explicite invalide. Les correctifs locaux ferment ces deux voies, mais ne sont **pas déployés**. Ils doivent être examinés et installés avant tout essai réel du worker privé. Les résultats acceptés ne prouvent pas la réception ; une réponse incomplète, une interruption réseau ou un processus interrompu avant enregistrement exigent une revue et ne doivent pas être relancés automatiquement.

Ce candidat ne ferme pas encore toutes les courses entre révocation/retrait et appel du transport, n'a pas de test d'intégration réel de la chaîne, ni de configuration de santé ou d'ordonnanceur validés. Aucun envoi ne doit être activé sur cette base. La vérification locale PGlite utilise des droits simulés et ne prouve pas la configuration Supabase réelle.

L’interface peut consulter les capacités candidates et demander une programmation ; les interrupteurs en base sont fermés par défaut. Ils ne doivent être ouverts qu’après vérification de l’ordonnanceur, des transports, des droits et des prérequis utilisateur. Une confirmation de programmation ne prouve pas la livraison. Le suivi et l’annulation sont préparés dans l’interface ; ils exigent encore une vérification en environnement réel autorisé avant activation.

## Lecture seule du projet Supabase (session de préparation)

La consultation des métadonnées a trouvé les fonctions `send-email`, `send-push` et `radar-notifications` déployées, mais le job `encheck-radar-notifications` est inactif ; aucun job `encheck-rappel-accident` ni aucune RPC `prototype_rappel_*` n'a été trouvé. Aucun changement distant n'a été effectué.

Le code actuellement déployé de `send-push` contient bien le périmètre qui associe une sélection individuelle à tous les abonnés de l'entreprise : le risque n'est donc plus seulement théorique si cette combinaison de paramètres est utilisée. Le job Radar étant inactif, cela ne démontre pas qu'il y ait eu des envois indus. Le code déployé diffère aussi du fichier source local, notamment dans sa validation du secret (le déploiement accepte un secret contrôlé en base). Ne pas remplacer aveuglément la fonction par le fichier local : réconcilier et tester la version déployée avant tout déploiement. Le correctif local du périmètre n'est pas déployé.

Le fichier local `send-push` réintroduit désormais la vérification du secret en base observée dans la version déployée. Il reste à confronter l'intégralité des deux versions et à tester leur interopérabilité ; cette modification locale n'est pas un déploiement.

## Alternative e-mail privée locale

Le worker candidat utilise désormais `email-prive-candidat.js` pour envoyer directement via Brevo plutôt que d'écrire le rappel dans le journal partagé de `send-email`. Aucun envoi réel, déploiement ou installation n'a été effectué. Une configuration Brevo opérationnelle, une limitation dédiée, les journaux du fournisseur et les contrôles d'autorisation restent à examiner ; cette alternative ne valide pas la chaîne et n'autorise pas l'ouverture des canaux.

## Attention : stockage partiellement installé

La migration de stockage `20270101141338_rappels_accident_stockage_desactive` a été appliquée en production avec les canaux désactivés. Le fichier `stockage-candidat.sql` contient désormais uniquement les RPC candidates : il vérifie la présence et la protection des tables existantes et reste bloqué par sa garde. Il n'a pas été installé. Le worker n'est pas installé non plus ; une migration distincte des RPC exige encore revue et tests des droits réels.

## RPC installées, worker non actif

Les RPC interface et traitement ont été installées par les migrations `20270102104830` et `20270102104921`, canaux fermés. `stockage-candidat.sql` est conservé comme copie de test protégée et ne doit pas être réappliqué aux RPC existantes. Le worker HTTP et la planification restent non déployés ; l'envoi n'est pas opérationnel.
