# Préparation des horaires — ne pas appliquer

Ces fichiers sont des prototypes SQL testés localement, déplacés hors de
`supabase/migrations` afin qu'un déploiement de migrations ne les applique pas
par inadvertance. Ils ne constituent pas une bascule opérationnelle : les
lecteurs métier, les anciens écrivains et l'application Pointage ne sont pas
harmonisés, la protection des droits doit être éprouvée avec de vraies sessions,
et l'ancien accès anonyme aux horaires reste à fermer après migration du client.

Les tests PGlite les lisent ici. Avant toute mise en production, finaliser et
revoir la solution, tester la transition complète, puis créer de véritables
migrations déployables dans l'ordre adéquat. La lecture de fiche déjà appliquée
reste quant à elle dans `supabase/migrations`.

## Semaine jour par jour — prototype supplémentaire

`20261221100000_semaine_personnalisable.sql` est un prototype indépendant,
non appliqué, de semaines générales, individuelles et de modèles versionnés,
d'héritage et d'exceptions datées corrigibles ou annulables par ajout. La
correction de la dernière semaine ou du dernier modèle futur ajoute une
nouvelle version à la même date ; les versions anciennes restent traçables. Il
refuse les effets passés ou le jour courant, n'invente pas d'état avant la
première décision et n'accorde aucun accès client. Ses tables sont immuables ;
des gardes à l'insertion et des politiques RLS restrictives ajoutent une
protection en profondeur. Des triggers différés recontrôlent les insertions,
normalement en fin de transaction. Ils peuvent toutefois être forcés plus tôt
par `SET CONSTRAINTS ... IMMEDIATE` : ils ne garantissent donc pas à eux seuls
la protection d'une transaction qui franchit minuit. Les transactions
concurrentes, les sessions réelles et les anciens écrivains restent à analyser.

`20261221110000_semaine_lectures.sql` prépare des lectures bornées pour
l'administration, le salarié et la borne, ainsi que la version attendue et la
date minimale serveur pour l'éditeur. La lecture préparatoire d'une exception
retrouve aussi l'identifiant d'une annulation, indispensable pour refuser une
écriture périmée. `editeurSemaine.js` prépare les contrats de lecture, de
sauvegarde et d'annulation d'une exception datée, en plus de la semaine, avec
identifiant bigint non arrondi. Ces parcours sont montés uniquement dans le
mode de recette interne, inactif dans les routes de production.
`semainesVersions.js` distingue horaire connu, repos et inconnu sans utiliser
l'état courant en secours. La lecture préparatoire expose aussi séparément les
paramètres datés bruts (bascule et tolérance), ou leur état inconnu. Un NULL
connu n'est pas confondu avec une valeur inconnue. Lors d'une correction de la
même série, les paramètres sont conservés ; un changement de mode ou une
nouvelle série sans paramètres connus ne les invente pas. L'exception utilise
pour l'instant les paramètres de la série habituelle : cette règle reste à
valider avant raccordement. `plansCalcul.js` prépare un pont **non branché**
vers le calcul des heures attendues : il refuse un calcul complet si une date
est inconnue. Il ne traite pas les retards ni la bascule, et ne doit pas être
utilisé comme calcul complet des pointages. `parametresCalcul.js` vérifie
séparément si une fenêtre possède des paramètres connus compatibles avec la
bascule unique du moteur actuel : plusieurs bascules ou une précision que ce
moteur tronquerait sont refusées. Il conserve les tolérances jour par jour,
mais ne constitue pas un branchement du calcul ni une validation des règles de
bascule aux frontières des périodes.
`20261221120000_semaine_pause_pointage.sql` prépare la lecture de la pause
planifiée, y compris la nuit et les exceptions, ainsi que deux RPC privées
salarié/borne contrôlant leurs jetons. Elles ne remplacent pas les RPC
Pointage actuelles et ne sont ouvertes à aucun client. La modale
`ModaleSemaineConnectee` charge et enregistre via le contrat préparatoire ; elle
est montée uniquement dans le mode de recette interne de Planning et de la
fiche d'une personne existante. Ces éléments ne rendent pas les clients actuels
sûrs à eux seuls.

`20261221130000_semaine_garde_anciens_clients.sql` prépare des triggers
**désactivés** et un marqueur privé par entreprise. Les anciennes écritures
sont refusées pour une entreprise marquée, sans bloquer les écritures ordinaires
des autres ; les mouvements vers et depuis le périmètre protégé et les
`TRUNCATE` restent bloqués. Le marqueur est immuable et bloque les anciennes
écritures dès son insertion, même avant sa date d'effet. Les tests couvrent
notamment une ancienne fonction `SECURITY DEFINER`, une suppression en cascade
et une personne n'ayant qu'une exception. Les activer maintenant bloquerait des
fonctionnalités existantes : la création des modèles s'appuie encore sur
`work_schedules`. Les transferts historisés, la concurrence réelle et le retour
arrière après validation du marqueur restent à concevoir et vérifier. Ces
gardes ne peuvent être activées isolément.

`20261221140000_semaine_conversion_ancien.sql` prépare une conversion privée
d'une plage ancienne en sept jours, sans arrondir les secondes ni inventer les
valeurs absentes. Elle n'écrit aucune donnée et ne reconstitue pas le passé.
Elle ne récupère pas les exceptions qui n'existent que dans les navigateurs.

`20261221150000_semaine_reprise_atomique.sql` prépare une photographie
transactionnelle pour une entreprise : modèles, général, héritages et horaires
personnels sont repris à une date future uniquement. Les anciennes données ne
sont pas modifiées et les dates antérieures restent inconnues. La fonction
privée exige les gardes déjà activées, verrouille les tables et refuse
notamment les modèles datés, données incomplètes, affectations étrangères et
versions déjà présentes. Elle copie aussi, sans arrondi, la bascule et la
tolérance du modèle ainsi que celles d'une affectation individuelle lorsqu'elles
existent. Ces valeurs ne sont pas encore raccordées aux calculs réels et leur
édition n'est pas prévue par la modale actuelle. Un échec annule toute la
reprise. Elle n'est pas un outil de déploiement : les autres métadonnées des
modèles, les exceptions locales et les nouveaux salariés après la reprise
restent à traiter, les gardes bloquent les anciens clients, et les scénarios
multi-transactions et droits réels restent à vérifier. Il ne faut ni l'installer
ni l'exécuter en production en l'état. La reprise insère atomiquement le marqueur
et la photographie : une erreur annule les deux.

`20261221160000_semaine_coupure_lecture.sql` prépare un choix de source privé
selon la date d'effet par entreprise, et des lectures de période pour l'admin,
le salarié et la borne, avec les gardes existantes. Avant cette date, il indique
seulement « ancien » sans prétendre reconstituer ni figer le passé ; à partir de
cette date, il lit exclusivement le nouveau système et laisse les trous
explicites. `semainesVersions.js` vérifie cette lecture mixte ; les fonctions
`horaireCelluleTransition` et `preparerAttendusTransition` préparent
respectivement la présentation d'une case et les heures attendues autour de la
coupure. Une lecture groupée privée par entreprise est bornée à 100 personnes
et 62 jours, et refuse le lot entier si une personne est hors périmètre. Le
hook `useLecturesTransitionPlanning` charge par lots : en cas de changement de
contexte, de réactualisation ou de réponse tardive, il ne réutilise pas
l'ancienne grille. Une date versionnée inconnue ne retombe jamais sur l'ancien
horaire. Planning monte ce hook et la modale de semaine générale ou individuelle
uniquement derrière la prop interne `semaineVersionneeInterne`, désactivée par
défaut et non passée par les routes. Dans ce mode de recette, une grille
incomplète est bloquée avec possibilité de réessayer et les principaux anciens
gestes d'écriture sont bloqués. Les exceptions futures sont éditables et
annulables dans ce mode via `ModaleExceptionConnectee`. La même modale de
semaine est accessible depuis la fiche en passant sa prop interne ; les pages
de production ne la passent pas. Une nouvelle personne peut préparer une
semaine avant sa création. La création et l'écriture d'horaire sont deux appels
non atomiques : un échec des horaires est signalé comme sauvegarde partielle et
exige une reprise. La date minimale du brouillon utilise l'éditeur général et
peut être plus tardive que nécessaire si une version générale future existe.
Les paramètres de calcul d'une première version personnelle peuvent rester
inconnus. L'ancien brouillon est refusé en mode versionné. Ce montage n'est pas
une bascule d'entreprise ni une garantie d'activation :
les RPC restent privées et il n'a pas encore fait l'objet d'une recette complète.

Les tests PGlite simulent les droits et jetons : ils ne constituent pas une
validation de session réelle. Les prototypes ne sont pas raccordés au calcul
de production ni à Pointage et ne doivent pas être déployés en l'état.
Il faut encore notamment :

- concevoir l'annulation des semaines et modèles futurs déjà enregistrés et
  la correction des décisions antérieures à la dernière date programmée ;
  relier les formulaires aux identifiants de version pour le verrouillage ;
- traiter les transferts inter-entreprises, la migration des données et des
  clients, les cas historiques inconnus et les anciennes écritures ;
- harmoniser tous les lecteurs et calculs, puis tester les autorisations réelles,
  les courses, les fuseaux et les anciennes versions de Pointage avant activation.

Le calcul actuel ne retombe plus sur les tables courantes en cas d'échec de
lecture ; avec une série datée, une clôture virtuelle ne prend plus non plus la
grille courante pour un jour absent ou de repos. Ces correctifs ne créent pas
l'historique manquant : les tables existantes et d'autres lecteurs restent
modifiables et non harmonisés. Aucune protection du passé de bout en bout ne
peut donc être promise à ce stade.

## Contrôle de l'existant en production

Le contrôle en lecture seule des fonctions existantes a confirmé que la garde
admin vérifie notamment entreprise, canal, MFA et droit personnalisé, et que
les gardes salarié/borne vérifient leurs jetons et l'entreprise. Sans session,
la garde admin refuse l'accès ; des jetons volontairement invalides ont été
rejetés par les deux gardes existantes. Ce contrôle n'est **pas** un test de
session légitime, de révocation ou de rôles personnalisés contre les nouvelles
RPC : elles ne sont pas installées. La validation réelle de ces scénarios et
de l'isolation entre entreprises reste indispensable avant toute activation.
Le projet ne possède actuellement qu'une branche Supabase par défaut. La
création d'une branche de recette a été refusée par Supabase : cette fonction
exige l'offre Pro ou supérieure. Aucune base de recette séparée n'a donc été
créée. En attendant, les tests locaux exécutent aussi la fonction de contrôle
admin de la migration réelle avec ses dépendances d'identité, MFA, canal et
droits simulées ; ils ne remplacent pas une session réelle. L'utilisateur a
accepté la production comme dernier recours si aucun autre environnement n'est
accessible. Cela ne rend pas ce prototype installable : avant tout essai, il
faut d'abord terminer la solution, préparer un protocole précis avec comptes
et données de test autorisés, sauvegarde et retour arrière vérifiés, limiter
l'exposition et évaluer les conséquences pour les anciens clients. Aucun essai
d'écriture en production n'est réalisé par les tests locaux.

Un contrôle agrégé en lecture seule de la production a trouvé zéro entreprise
au fuseau invalide parmi celles ayant Planning activé, zéro entreprise avec
plusieurs modèles généraux actifs, zéro affectation personnelle incomplète selon
les champs vérifiés et zéro affectation active pointant vers un modèle absent
ou étranger. Les deux modèles actifs vérifiés ne présentaient ni champs de base
manquants ni secondes non nulles. Ce contrôle partiel ne vérifie pas les
exceptions locales, les dates d'effet, tous les formats, ni les courses et ne
constitue pas une autorisation de migrer.
