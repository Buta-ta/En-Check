# Notifications des heures supplémentaires — diagnostic et brouillon

## Constat

La page lit les notifications d'entreprise par `encheck_notifications_non_lues`.
Ce mécanisme est distinct de la cloche globale. Les objets de la migration
`20261219000001` et ceux des changements de fondement / taux dont elle dépend
n'étaient pas présents dans la base connectée lors du contrôle en lecture seule.
La production Vercel était configurée sur ce même projet.

## Ce qui est préparé, mais pas déployé

`brouillons/notifications_heures_isolees.sql` prépare seulement une liste
et des lectures individuelles, plus un dépôt réservé au superadministrateur. Il
ne déploie ni les actes ni les taux et refuse de modifier une installation de
notifications préexistante. Accès refusé et réponse invalide ne valent pas
« aucune notification ». Tests PGlite : isolement, refus, lectures individuelles,
permissions, MFA, canal, refus des rôles personnalisés, plafond et installation existante.

**Brouillon incomplet : ne pas appliquer en production ni lancer un `db push`
global.** La notification automatique des heures complémentaires est encore
problématique : le chiffre vient d'un calcul de page, et le texte actuel affirme
que les heures ne peuvent pas être payées, y compris si un taux recevable existe.
La RPC de dépôt existante refuse en outre l'administrateur ordinaire. Déduire
« tout est lu » d'un système dont l'émetteur ne fonctionne pas serait trompeur.
Une source fiable côté serveur et le circuit de création restent à concevoir et
tester ; les notifications antérieures ne peuvent pas être reconstituées.

Le script autonome ne remplace pas la migration historique entière : le suivi
superadministrateur et les notifications d'actes ne sont pas activés. Le pont
avec les actes et les contrôles de sécurité restent à examiner, sans réécrire
les taux ou règles de paie. Toute activation sur la base réelle exige une
validation distincte du fondateur après test isolé et vérification des migrations
concurrentes.

## Vérification complémentaire de la piste des bulletins

`payroll_slips.payload` comporte potentiellement les informations de paie, mais
il ne constitue pas une preuve calculée côté serveur : la production autorise
`authenticated` à insérer et modifier `payroll_slips`, sous réserve des
politiques RLS applicables (notamment appartenance à l'entreprise, canal, MFA
et rôle personnalisé). Le calcul de `heures_en_attente` est effectué par
`PayrollService` dans le navigateur. Les bulletins ne peuvent donc pas être
utilisés comme source de vérité indépendante pour déclencher cette alerte.
Aucune donnée de paie n'a été consultée ou modifiée pour cette vérification.

Le brouillon est rangé hors de `supabase/migrations` pour éviter toute
application accidentelle par un déploiement automatique. Il refuse les rôles
personnalisés tant que leurs permissions n'ont pas fait l'objet d'une revue ;
les tests isolés ne remplacent pas une vérification sur une base de test réelle.

## Contrôle après la fusion du brouillon

Un nouveau contrôle en lecture seule confirme que `encheck_notifications_non_lues`,
`encheck_notifications_entreprise` et `encheck_changements_fondement` sont
absents de la base connectée. La fusion précédente n'a donc pas corrigé la
production. La liste des branches Supabase ne montre que la branche par défaut ;
aucune base de préproduction n'a été testée à ce stade.

Le test d'intégration `NotificationsHeuresIntegration.test.jsx` relie le service,
le hook et le bandeau avec une RPC simulée : liste vide confirmée, notification
non lue, fonction absente et réponse malformée. Ce test ne vérifie ni le rendu
visuel dans un navigateur réel, ni les permissions sur la base réelle, ni la
création des notifications. Il ne suffit donc pas pour activer le brouillon.

## Avancement du circuit complet

Le brouillon du socle comporte désormais une configuration fermée par défaut :
la RPC de lecture renvoie une erreur tant que le circuit complet n'a pas été
explicitement validé. Les rôles applicatifs ne peuvent pas ouvrir ce verrou. Ce
verrou ne remplace pas la surveillance et la reprise en cas de panne après
activation, qui restent à concevoir et tester.

`brouillons/notifications_actes_transactionnelles.sql` prépare un pont qui
crée les notifications lors des transitions d'actes, dans la même transaction,
sans recréer d'historique. Le pont refuse de coexister avec les anciens ponts
et n'est pas une migration prête à déployer : la sécurité et l'installation des
RPC d'actes doivent être revues, les fonctions appelées par l'interface et le
suivi superadministrateur restent à intégrer. Des tests PGlite simulent les
transitions et un parcours avec les migrations historiques, mais leurs fonctions
d'authentification sont simulées et ces scripts historiques ne doivent pas être
lancés sur la production tels quels.

À cette étape de l'audit, l'émetteur des heures complémentaires n'était pas
encore implémenté côté serveur (voir les travaux ultérieurs ci-dessous). En particulier, il faut relire les pointages et contrats autorisés,
traiter les semaines et les changements de taux avec le même moteur que la paie,
puis rendre une erreur plutôt qu'un résultat vide si les données, les taux ou le
calcul ne sont pas fiables. Le dépôt et la déduplication devront être atomiques,
avec une surveillance et une reprise vérifiées. La fonction déclenchée par la
page ne répond pas à ces exigences : elle additionne des heures et non les seules
heures réellement en attente.

**Ne pas activer ou déployer ces brouillons** avant de terminer ces parties,
d'auditer les dépendances et les privilèges et de réaliser les tests nécessaires.

## Raccordement à la cloche du tableau de bord

La cloche actuelle est un centre d'action qui agrège notamment les pointages
via `encheck_alertes_lister`. Le contrôle en lecture seule de la base connectée
montre que cette RPC renvoie `[]` pour une entreprise non autorisée et que
`encheck_alertes_marquer` écrit un seul `vu_le` / `vu_par` sur l'alerte. Ce n'est
pas une preuve de liste vide pour un utilisateur, ni une lecture individuelle
multi-administrateurs. Réutiliser directement ces deux fonctions pour la couleur
du cadre masquerait donc des erreurs ou les notifications d'un autre lecteur.

Le branchement local réutilise la **cloche et son centre d'action** : les
notifications d'heures y sont présentées depuis la même lecture personnelle que
la page des heures. Un marquage confirmé dans l'une est relu dans l'autre ; un
échec reste visible. Le centre d'action préexistant reste inchangé pour les
alertes qu'il gérait déjà. Ce n'est pas encore un émetteur serveur fonctionnel,
ni une migration de l'ancien magasin d'alertes : aucun objet de production n'a
été changé, et il ne faut pas assimiler une RPC absente à zéro notification.

## Calcul de paie partagé — travail préparatoire

La construction des heures complémentaires et leur valorisation ont été
extraites sans changer les règles du bulletin dans
`src/lib/heuresComplementairesPaie.js`. `calculAlerteHeuresPaie.js` utilise ces
mêmes fonctions, refuse les sources manquantes, les journées invalides, les
contrats inconnus, les pays sans barème établi et les régimes de paie non
couverts, plutôt que d'annoncer zéro. Des tests comparent directement son
résultat à `PayrollService.buildPayrollSlip`, y compris un taux prenant effet
au milieu d'une semaine. Un bundle ESM autonome a été produit et chargé
localement, sans tester un déploiement Edge.

Ce calcul pur ne vérifie pas lui-même l'authenticité ni la complétude de ses
entrées : il ne doit pas recevoir d'heures du navigateur comme preuve. Il
reste à construire le chargeur serveur autorisé et paginé (pointages, seuils,
contrats, paramètres, historique des taux, période et entreprise), le dépôt
idempotent, la planification, la surveillance et les contrôles de sécurité.
Un bulletin calculé indique une valorisation, pas la preuve d'un versement.
Le cas des paies horaires n'est pas couvert par ce calcul et ne doit pas
produire un « zéro » confirmé.

La création d'une branche de test Supabase a été refusée par le fournisseur :
le projet ne dispose pas du plan requis pour le branching. Aucun nouveau projet
n'a été créé et aucune modification de production n'a été faite. Les tests
locaux PGlite et les simulations ne remplacent pas une recette sur une base
Supabase isolée réellement configurée.

## Suite demandée et relève de la cloche historique

L'utilisateur accepte désormais de participer à la recette en production et
ne pose plus une branche Supabase isolée comme préalable. Cette décision ne
rend toutefois pas complet le calcul des heures : ne pas activer le drapeau ni
présenter le système comme terminé tant que le chargeur serveur, son émission
idempotente et sa surveillance/reprise ne sont pas effectivement réalisés et
contrôlés. Aucune migration de production n'a été lancée à ce stade.

Un défaut indépendant de la cloche historique empêchait sa relève périodique
quand les paramètres ne changeaient pas. La relève est maintenant répétée,
les données d'un ancien périmètre sont effacées au changement, et une réponse
ancienne ne peut pas écraser une nouvelle. Trois tests locaux vérifient la
relève, la mise à jour d'une ligne dont la clé ne change pas et le changement
d'entreprise pendant une requête lente. Ceci ne constitue pas un contrôle du
circuit de génération des notifications d'heures.

## Préparation et file d'alertes — développement non activé

`src/lib/preparerAlerteHeuresPaie.js` reconstruit les journées à partir des
pointages avec le même appariement que la paie, les jours fériés et le contrat
mensuel. Il refuse les colonnes d'estimation absentes et les sources ou
périmètres incorrects. Les tests comparent ses résultats au bulletin, y compris
garde de nuit et fériés. Les sources incomplètes et une lecture non fiable empêchent la confirmation
du circuit : elles ne deviennent pas un zéro. La prise en compte ultérieure des
paies non mensuelles est décrite ci-dessous.

`src/lib/traitementAlerteHeures.js` prépare le traitement d'un instantané
complet, sans exposer les données individuelles dans les erreurs. Il impose un
contrat d'adaptateur : chargement complet et cohérent, puis confirmation
transactionnelle du bail et de la version. Il **n'implémente pas lui-même** ces
garanties ni l'accès privilégié aux données.

`brouillons/notifications_heures_file.sql` est une file **non déployable** :
réclamation avec bail, rejet d'une révision devenue périmée, dépôt et succès en
une transaction, absence de doublon pour un total inchangé, et reprise temporisée
après échec ou expiration. Les tests PGlite vérifient ces cas et les droits de
service simulés ; ils ne vérifient pas les rôles réels Supabase. Le projet ne
l'applique pas automatiquement.

Il manque toujours : les sources serveur complètes et paginées, le véritable
instantané cohérent, l'invalidation par **toutes** les mutations pertinentes,
l'adaptateur/worker privilégié, la programmation, la vérification de santé
reliée à la lecture, les régimes non couverts et l'audit des RPC d'actes. Sans
ces éléments la version de la file ne prouve pas qu'aucune alerte ne manque.
Le verrou de lecture doit donc rester fermé ; rien n'a été migré ou activé en
production. Une recette par l'utilisateur en production ne remplace pas ces
travaux de développement et de sécurité.


## État le plus récent — branche de développement uniquement

Un adaptateur serveur (`chargementSourcesNotificationsHeures.js`) lit les
sources par pages avec compte exact, ordre stable et limite explicite. Les
mutations des sources connues invalident les baux existants ; la confirmation
transactionnelle refuse toute révision périmée. La résolution des fériés et les
primitives de pointage ont été extraites pour être partagées avec la paie.
Une simulation PGlite de bout en bout vérifie notamment vide, création et
lecture individuelle, absence de doublon et modification concurrente. Elle
n'utilise ni les authentifications réelles ni l'environnement Edge Supabase.

Les brouillons `notifications_heures_declencheurs.sql`,
`notifications_heures_sante.sql` et `notifications_heures_planification.sql`
préparent les invalidations, le contrôle de fraîcheur avant lecture et le cron
inactif. Le traitement HTTP refuse tout appel non autorisé et ignore le corps du
client. La fonction Edge est désactivée dans la configuration et son bundle
est généré par `npm run build:notifications-heures` ; aucun secret n'est dans
le dépôt. Le dépôt client de notifications d'heures a été retiré de la page et
refusé par le socle SQL, même pour un superadministrateur.

Pour les paies horaires et journalières, le moteur de bulletin actuel ne passe
pas par la même valorisation d'heures complémentaires que la paie mensuelle.
Les heures complémentaires sont donc signalées **à vérifier**, sans affirmer
qu'elles sont impayées et sans modifier les montants de salaire. Ce n'est pas
une correction de la paie ni une preuve de paiement.

Les migrations historiques de taux et d'actes sont absentes en production et
contiennent des opérations et fonctions à auditer : elles ne peuvent pas être
installées en bloc sur la foi des simulations. Les contrôles MFA/RLS réels,
les droits du service, les clés/cron et le déploiement Edge restent à vérifier
sur la cible avant activation. La santé de la file ne valide le système que si
la couverture de toutes les sources et des transitions d'actes est confirmée.
Le code est enregistré sur la branche ; aucun SQL ni Edge n'a été déployé et
le correctif n'est pas fusionné.

### Contrôles supplémentaires et points bloquants

Le test global exécuté avec deux workers a terminé : 6 880 tests réussis et
3 échecs. Deux échecs de `paieWorkspaceDom.test.jsx` existaient déjà sur la
base ; le troisième signalait quatre appels RPC préparatoires absents des
migrations. Le contrôle de câblage vérifie désormais leurs signatures dans les
brouillons concernés et interdit de les assimiler à des migrations ou de les
appeler depuis les pages ; sa suite ciblée passe (105 tests). Le test global n'a
pas été relancé après cette correction. Le build Vite et la génération du bundle
Edge réussissent. `npm run lint` signale de nombreuses erreurs historiques ;
la porte effective de CI utilise `eslint.gate.config.js`.

Les périodes de pointage sont particulièrement bloquantes : les bornes sont
actuellement UTC alors que la date métier peut être locale, et une entrée à la
fin du mois peut avoir une sortie le mois suivant. Charger seulement les badges
du mois peut donc perdre une session ; il faut définir le fuseau métier et les
fenêtres d'appariement, puis tester ces frontières et les invalidations entre
périodes avant toute activation. Un compte exact et une pagination complète ne
résolvent pas ces questions.

En lecture seule sur la cible, `encheck_parametres` a RLS active, SELECT refusé
à `anon` et `authenticated` et autorisé à `service_role`. Cela ne constitue pas
un audit complet des accès aux secrets, fonctions SECURITY DEFINER, journaux
HTTP ou sauvegardes. Le cron brouillon observe maintenant ses réponses HTTP en simulation seulement.

### Contrôles serveur supplémentaires

Le chargeur requiert désormais un fuseau valide, ne retient que les profils de
paie actifs comme le service de paie, et vérifie les badges autour de chaque
frontière de mois. En présence d'une session à cheval sur deux périodes ou
d'une date locale différente de celle utilisée par la paie actuelle, il refuse
la confirmation : il **ne corrige pas encore** le calcul de paie et ne doit pas
être considéré comme une prise en charge complète de ces cas. La marge de
lecture suit le seuil d'appariement ; un seuil supérieur à 168 heures est refusé
par prudence. Les tests couvrent les frontières avant et après le mois, Cotonou
et New York, fuseau invalide et profil inactif.

La cible contient 10 salariés actifs dans des entreprises actives, dont 6 sans
profil de paie actif. Le contrôle agrégé indique qu'aucun de ces 6 n'a de badge
sur le mois courant. Le chargeur ne refuse pas en amont le profil absent : il
passe `null` au traitement, qui accepte désormais ce cas seulement si la liste
complète des pointages du salarié est vide ; dès qu'un badge existe, le profil
est requis. Cette observation ponctuelle ne garantit pas la santé future ni la
parité des frontières. Aucun changement n'a été fait sur ces données.

### Derniers renforcements locaux — toujours non déployables

La santé du brouillon combine désormais fraîcheur de la file par entreprise et
réponse récente du worker. Une réponse 503 structurée indiquant un échec partiel
ne pénalise pas les autres entreprises dont la file est saine ; les erreurs
HTTP et réponses absentes ou mal formées ferment la santé. Tests PGlite uniquement :
il faut valider le comportement de pg_net réel avant toute activation.

Un dépôt RPC générique est interdit aux utilisateurs authentifiés, y compris au
superadministrateur : les actes doivent découler d'une transition réelle et les
alertes d'heures du traitement serveur. Un brouillon distinct protège les RPC
historiques de taux et d'actes par MFA, identité et rôle, et sérialise certaines
mutations ; il n'a pas été audité en production. Les fixtures de test utilisent
un accès privilégié simulé. Le navigateur abandonne une lecture bloquée après
10 secondes au lieu de conserver indéfiniment un état vert périmé.

Ces renforcements ne lèvent pas les blocages : fenêtres de pointage et parité de
paie, couverture des invalidations, sécurité réelle de l'ensemble des objets,
et essai de bout en bout sur Supabase restent à établir. Le circuit, Edge et le
cron restent inactifs ; aucune migration n'a été appliquée. Ne pas fusionner ce
brouillon comme une solution prête pour la production.
