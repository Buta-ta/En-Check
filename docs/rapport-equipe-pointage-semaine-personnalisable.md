# Rapport à l’équipe Pointage — semaine personnalisable

## Actions prioritaires à transmettre à l’équipe Pointage

- Le formatage Dart, l'analyse ciblée, les tests et les compilations Web et APK
  ont réussi en CI sur le même commit `88c1332`. Maintenir ces contrôles sur
  toute nouvelle tête et tester ensuite cet APK sur tablette réelle ; la
  publication PWA distincte (`web-test`) n'a pas été exécutée.
- Préparer un choix de mode **par entreprise** : mode historique conservé par
  défaut ; mode session seulement si l'entreprise est explicitement autorisée.
  Le serveur et les droits ne sont pas encore publiés. Ne pas activer l'option
  générale pour tous les appareils ni revenir à l'ancien lecteur après une
  réponse incertaine de la nouvelle voie.
- Maintenir la vérification d'identité et de file avant/après ; une file locale
  vide ne prouve rien sur les autres appareils. Éprouver la compatibilité des
  appareils anciens et le comportement hors ligne des deux modes.
- En recette sur tablette autorisée : salarié et borne, pause connue et seuil de
  rappel, nuit et bascule, sortie puis nouvelle entrée, réseau coupé/rétabli,
  session ancienne ou inconnue, entreprise non activée. Conserver le numéro du
  commit et la version de l'APK testé.

Une tentative de commentaire sur la PR #105 a été rejetée par GitHub
(`Resource not accessible by integration`) : **ces consignes n'y ont pas été
transmises**. Elles doivent être partagées par un autre canal autorisé.

## Consignes à réaliser dans l’app Pointage

**Règle décidée :** chaque session est rattachée au jour de son entrée,
déterminé par la bascule versionnée et le fuseau de l’entreprise. Sa sortie y
reste rattachée. Après une sortie réelle, toute nouvelle entrée ouvre une
nouvelle session et son propre jour est recalculé. Avec une bascule à 04 h :
entrée mardi 03 h → lundi ; entrée lundi 22 h, sortie mardi 05 h puis entrée
mardi 05 h 30 → première session lundi, nouvelle session mardi. Ne pas forcer
04 h : la bascule vient des paramètres datés de l'entreprise/personne.

À faire sur la PR Pointage #105, sans la fusionner ou activer les nouveaux
lecteurs avant publication coordonnée du contrat serveur :

1. En ligne, pour une session ouverte, lire la pause à partir de l'entrée
   enregistrée par le serveur, et non du jour civil ni de l'horloge du mobile.
   Les signatures **provisoires, privées et non déployées** sont
   `encheck_semaine_pause_session_salarie(p_jeton)` et
   `encheck_semaine_pause_session_borne(p_jeton,p_employee)` ; le paramètre
   `p_jeton` de la seconde est le jeton borne. Ne pas les appeler comme si elles
   étaient déjà publiques. La réponse versionnée connue contient notamment
   `jour`, `entree`, `revision_horaire` et `revision_parametres` ; les IDs des
   révisions sont des chaînes, pas des nombres. Le serveur dérive et contrôle
   le périmètre depuis le jeton.
2. Distinguer `prevue`, `sans_pause`, `repos`, `inconnu`, module désactivé,
   session invalide et erreur réseau. Ne pas convertir une erreur ou `inconnu`
   en absence de pause ni revenir silencieusement à l'ancien horaire après
   coupure. L'ancien chemin reste réservé aux dates que le serveur indique
   explicitement comme `ancien` ; l'appel ancien n'est pas atomique avec cet
   aiguillage et reste à valider avant publication.
3. Synchroniser la file de pointages avant de demander une pause liée à une
   session ; avant et après la lecture, contrôler qu'elle est vide, synchronisée,
   en ligne, et que son identifiant d'instance et sa génération monotone (qui
   change à chaque mutation, même si la file redevient vide) n'ont pas changé.
   Sinon afficher « à vérifier », sans déduire une pause. Cette vérification
   locale ne garantit ni l'absence de badges sur un autre appareil ni l'absence
   d'une course : le contrat serveur et la stratégie multi-appareils restent à
   finaliser avant activation.
4. Clé de cache au minimum par entreprise, salarié, jour et deux révisions ;
   invalider lors d'une correction de planning ou d'un changement d'identité.
   Hors ligne, distinguer données vérifiées et indisponibles/périmées ; ne pas
   effacer une pause ou inventer une durée lorsque la réponse manque.
5. Tester salarié et borne, entrée avant/après bascule, garde de nuit avec
   sortie et nouvelle entrée, passage à l'heure d'été/hiver, doublons et rebonds,
   exception corrigée, repos et sans pause, coupure ancien/versionné, identité
   et entreprise incorrectes, fichier hors ligne et redémarrage avec ancien cache.
   Compiler et tester Android et web, puis confronter les résultats à Planning et
   Pointages web avec de vraies sessions de test autorisées.

Les RPC de session restent privées ; le web en branche utilise aussi un mode de
recette, pas les routes activées. Rien ici n'autorise une coupure en production.

## Décision et état vérifié

**La semaine personnalisable n’est pas active.** Le code web préparatoire a été fusionné dans la PR [#677](https://github.com/Buta-ta/En-Check/pull/677), mais ses parcours sont désactivés. Le contrôle Supabase en lecture seule de cette session a trouvé **0 table prototype** parmi les quatre tables semaine / modèle / exception / transition et **0 fonction `encheck_semaine_%`** ; deux entreprises actives ont le module Planning activé. Aucun test d’écriture de cette fonctionnalité n’a été effectué en production.

Les noms de RPC et formats ci-dessous sont des **propositions existantes dans le code**, pas une API publiée ni stabilisée. Toutes les nouvelles fonctions décrites sont privées (`REVOKE` pour `public`, `anon` et `authenticated`) dans le prototype : elles sont inaccessibles aux clients tant qu’une migration, une revue et des autorisations adéquates ne les ont pas rendues disponibles.

## Retour Pointage : session et synchronisation

La PR #105 est ouverte au commit `88c1332` : elle prépare une lecture par
session avec synchronisation de la file, contrôle de ses instantanés et du
périmètre, états incertains explicites et rappels suspendus sur lecture
incertaine. La nouvelle intégration reste désactivée. Après correction du
formatage, les jobs `apercu` (formatage, analyse ciblée, tests et aperçu),
`compiler` (Web) et `apk` sont réussis sur cette tête. Le job distinct de
publication PWA `web-test` est ignoré. Ces résultats ne prouvent pas une
recette sur tablette réelle ni la compatibilité des sessions anciennes.

**Contrat de session ancienne, prototype privé :** `20261221190000` peut
maintenant renvoyer `systeme: ancien` pour une entrée serveur dont le jour civil
et sa veille sont tous deux antérieurs à la coupure, même si la session traverse
celle-ci. Il ne fournit ni jour métier ni valeur de pause. Une frontière mixte,
des entrées anciennes multiples ou un appariement douteux restent `inconnu`.
Un test PGlite couvre l'aiguillage, la frontière et la nouvelle entrée après
sortie. Un nouveau prototype privé peut observer les deux réponses anciennes
dans le même snapshot que la session, mais les garde `inconnu` : leur
concordance ne garantit pas une pause historique fiable. La fonction ancienne
peut masquer une erreur ou utiliser une valeur courante. Ce prototype ne doit
pas être utilisé en production ni pour déclencher un rappel. Deux enveloppes
privées de test `encheck_semaine_observation_salarie(p_jeton)` et
`encheck_semaine_observation_borne(p_jeton,p_employee)` contrôlent le périmètre
par les jetons. Les tests PGlite leur accordent temporairement l'exécution pour
simuler les rôles `anon` et `authenticated`, puis vérifient notamment les jetons
invalides et l'accès inter-entreprise. Elles ne sont pas publiées ; les droits
et les courses restent à valider en conditions réelles. Aucun changement n'a
été effectué dans l'app Flutter.

**Compatibilité option coupée :** la régression observée à `cf8d3fa` a été
corrigée dans le code de `02b0397` : l'option technique coupée choisit à nouveau
une lecture historique explicite en ligne, et une pause connue peut alimenter
son rappel. Ce n'est pas un repli après échec du lecteur versionné. L'ancien
cache journalier n'est plus réutilisé ; hors ligne, en cas d'erreur ou lorsque
l'ancienne RPC répond `trouvee:false`, la prévision reste incertaine : le
comportement n'est donc pas identique à l'ancien parcours dans tous les cas et
une recette salarié/borne est nécessaire.

Le nouveau décodeur fait désormais primer `ok:false` sur `etat:desactive` :
une réponse contradictoire n'est pas traitée comme une désactivation autorisant
un rappel générique. Vérifier les tests CI du commit courant avant toute fusion.

À faire avant validation : vérifier les résultats CI et `dart format`, puis
réaliser une recette sur tablette Android réelle, en ligne et hors ligne.
Confronter les contrats et les parcours aux lectures serveur, sans activer ni
déployer les prototypes avant revue coordonnée.

## Mise à jour après retour de l’équipe Pointage

L’équipe indique avoir supprimé la réutilisation du cache journalier en ligne et distingué les erreurs / l’absence de réseau d’une absence de pause sur sa branche active. Ces modifications n’ont pas été vérifiées ici et, selon son retour, ne sont ni testées avec Flutter ni déployées. Les constats ci-dessous décrivent le `main` inspecté avant ces changements.

Une nouvelle proposition SQL privée, `20261221170000_semaine_transition_pause.sql`, prépare les fonctions `encheck_semaine_transition_pause_salarie(p_jeton,p_jour)` et `encheck_semaine_transition_pause_borne(p_jeton,p_employee,p_jour)`. Elle renvoie `{ok:true,systeme:'ancien'}` avant la coupure : c’est un aiguillage explicite vers l’ancien lecteur autorisé, **pas** une valeur de pause. Après coupure, elle renvoie `systeme:'versionne'` avec `etat:'prevue'`, `sans_pause`, `repos` ou `inconnu` ; `trouvee` est vrai uniquement pour `prevue`, et l’état `inconnu` ne signifie jamais absence de pause. Session refusée : `{ok:false}` ; module désactivé : `{ok:true,etat:'desactive'}`. Erreur ou réponse incorrecte : indisponible, jamais un repli implicite.

Ce contrat reste provisoire, non publié et sans droits client ; l’appel à l’ancien lecteur après l’aiguillage n’est pas atomique avec celui-ci. La compatibilité des anciens appareils et les courses restent à traiter avant activation. Les RPC de pause plus anciennes décrites ci-dessous continuent à ne lire que la source versionnée : ne pas les confondre avec cette nouvelle proposition.

## Avancement base : lecture expérimentale à un instant

Le fichier privé `20261221180000_semaine_pause_instant.sql` prépare une lecture de pause avec détermination du jour côté base, pour salarié et borne. Si la veille et le jour local sont tous deux versionnés et ont la même bascule connue, l'heure locale choisit le jour, puis la fonction résout sa pause dans la même lecture. Un fuseau invalide, une coupure entre les deux jours, une bascule inconnue, différente ou non compatible renvoie `inconnu`, sans repli. Les tests locaux simulent notamment la nuit, le changement d'heure et les refus d'identité.

Ce n'est **pas encore le contrat de la PR #105**, ni une fonction installée. Les frontières ancien/versionné, les services dépassant l'heure de bascule, le lien avec un pointage ouvert et la fiabilité de l'instant transmis restent à résoudre avant de proposer une API définitive. Les tests PGlite ne valident pas les droits réels ni les appareils.

## Retour Pointage vérifié

La PR [#105](https://github.com/Buta-ta/En-Check-App-Pointage/pull/105) est ouverte au commit `88c1332` : les vérifications et limites actuelles sont détaillées ci-dessus. Les constats suivants concernaient le commit antérieur `dfa2f6a` et ne suffisent pas à valider la version actuelle.

La vérification du jeton s'applique même sans activer la semaine versionnée. Tester avec des sessions réelles tous les chemins déjà en service, dont l'historique et les bornes, afin de détecter une perte d'affichage de la pause prévue. Le mode borne option coupée conserve l'ancienne RPC et doit faire l'objet d'une vérification de périmètre distincte. Cela ne confirme pas la compatibilité complète des appareils actuels.

## Réponse aux questions de la PR Pointage #105

- **Borne :** le paramètre de la proposition SQL est bien `p_jeton`, volontairement, et porte le jeton de borne ; `p_employee` désigne la personne. PostgREST attend ce nom exact. Ce contrat reste privé et provisoire ; toute modification du nom doit être coordonnée avant publication.
- **Date :** `p_jour` demande la date métier de l'horaire ; le prototype ne la détermine pas à partir de l'instant. Exemple avec une bascule configurée à 04 h : mercredi 00 h 30 est rattaché au mardi dans la règle de jour de travail du web, et une pause d'une garde de mardi 22 h à mercredi 06 h se lit sur mardi. Avec une bascule à minuit, la règle actuelle donne mercredi. Ne pas fixer arbitrairement 04 h : la bascule est propre à l'horaire et les versions, les paramètres inconnus, les changements autour de minuit et l'association à un pointage ouvert exigent encore un contrat commun. La date civile seule n'est pas suffisante pour toutes les gardes de nuit.
- **Identité :** la PR vérifie désormais la personne et l'entreprise du jeton salarié avant la lecture, avec des tests simulés de discordance. Vérifier aussi les parcours réels et le mode borne : la RPC salarié déduit son périmètre du jeton, tandis que l'ancienne RPC reçoit ses propres identifiants.
- **Ancienne réponse :** vérification en lecture seule de sa définition en production : elle intercepte certaines erreurs internes et peut retomber sur une grille par défaut. Son `{trouvee:false}` ne prouve donc pas à lui seul une absence de pause connue ; une valeur trouvée ne garantit pas non plus que la bonne affectation a été résolue. Ce sont des limites du système ancien, à traiter sans casser les anciens clients.
- **CI :** au commit `dfa2f6a`, les contrôles `compiler` et `apercu` réussissent ; Android et publication PWA sont indiqués comme ignorés. La correction du contrôle visuel est décrite dans la PR ; une recette sur les appareils reste nécessaire.

## 1. Problème constaté dans l’application actuelle

Dépôt : [Buta-ta/En-Check-App-Pointage](https://github.com/Buta-ta/En-Check-App-Pointage), branche `main`, commit inspecté `78d8ca7c5069b1f022237e50cded1c1184a15e48`, fichier `lib/services/pause_service.dart`, méthode `pausePrevue`.

- En ligne, l’application appelle `encheck_pause_prevue(p_employee, p_enterprise, p_jour)`, qui lit l’ancien système d’horaires.
- Elle relit d’abord une valeur mémorisée sous `prevue:<employeeId>:<jour>` ; la clé ne contient ni entreprise ni version, et une correction de planning dans la journée peut rester invisible même en ligne.
- Hors ligne, en cas d’entreprise absente, d’erreur, ou de réponse inattendue, elle renvoie `{trouvee: false}`. Cet état ne distingue pas « aucune pause » de « impossible de savoir ».
- Une bascule du planning web sans mise à jour des lecteurs Pointage peut donc afficher une pause de l’ancien horaire alors que Planning montre la nouvelle. Une date future ne suffit pas à elle seule à résoudre ce problème de cache ou d’anciens appareils.

Le contrôle précédent de production montrait que `encheck_pause_prevue(uuid,uuid,date)` est `SECURITY DEFINER` et exécutable par `anon` et `authenticated`. **Ne pas révoquer cet accès avant d’avoir migré et vérifié les clients existants.** Une version plus sûre doit valider la session et son périmètre côté serveur.

## 2. Modèle métier à respecter

Une entreprise possède une semaine générale ; une personne peut hériter, utiliser un modèle ou avoir une semaine personnelle. Une exception est propre à une personne et une date. Une semaine comporte sept jours indépendants : travaillé ou repos, début, fin et pause éventuelle. Une modification prend effet à une date future déterminée par le serveur ; elle ne doit pas réécrire les décisions antérieures déjà versionnées.

Pour une date, la source est choisie côté serveur selon la date de coupure de l’entreprise :

1. **`ancien`** avant la coupure ou en l’absence de bascule : le marqueur n’inclut pas lui-même l’horaire. L’ancien lecteur autorisé reste responsable de ce cas. Il ne certifie pas que l’historique ancien soit immuable.
2. **`versionne`** à partir de la coupure : lire uniquement la décision datée résolue. Ne jamais remplacer une donnée nouvelle inconnue par la valeur actuelle de l’ancien planning.

Dans la source versionnée, la résolution suit l’exception datée active, puis l’affectation personnelle et son éventuel modèle ou héritage général. Une exception annulée cesse de masquer la semaine habituelle. `repos`, `connu` et `inconnu` sont des états différents. Un jour travaillé peut être sans pause ; une pause peut traverser minuit si elle appartient au créneau travaillé.

## 3. Contrats préparatoires à coordonner avec l’équipe web / base

Code de référence : `supabase/preparations/horaires/20261221110000_semaine_lectures.sql`, `20261221120000_semaine_pause_pointage.sql`, `20261221160000_semaine_coupure_lecture.sql` et `semainesVersions.js` dans En-Check.

### Lecture de transition par période

- Salarié : `encheck_semaine_transition_periode_salarie(p_jeton, p_debut, p_fin)`.
- Borne : `encheck_semaine_transition_periode_borne(p_jeton, p_employee, p_debut, p_fin)` ; le jeton de borne doit autoriser l’entreprise de la personne.
- Les dates sont des jours métier `YYYY-MM-DD`, début et fin inclus ; le prototype borne la période à un écart de 365 jours maximum.
- Si la session est refusée : réponse `{ok: false}`. Si le module Planning est désactivé : `ok: true`, `etat: 'desactive'`. Sinon : `ok: true`, `etat: 'disponible'`, et un tableau ordonné `jours` contenant pour chaque date `{jour, lecture}`.
- `lecture.systeme` vaut `ancien` ou `versionne`. Pour `versionne`, `lecture.horaire` porte `etat` (`connu`, `repos` ou `inconnu`), sa `source` lorsqu’elle est connue, et pour une journée résolue le champ `horaire` contenant la ligne du jour. `lecture.parametres` porte séparément la bascule et la tolérance ou un état inconnu.
- Une exception ne fournit pas encore ses propres paramètres de bascule / tolérance ; le prototype prend ceux de la série habituelle. Cette règle nécessite une validation métier avant usage.

**Point critique :** les prototypes `encheck_semaine_pause_salarie` et `encheck_semaine_pause_borne` utilisent actuellement la lecture *uniquement versionnée*, et non le sélecteur `ancien` / `versionne`. Ils ne sont donc pas, en l’état, un remplacement correct pour toute la période de transition. L’équipe base doit fournir / valider un contrat de pause qui route correctement les deux côtés de la coupure avant qu’un client ne l’utilise. Ne pas supposer que ces noms seront les noms définitifs.

Les prototypes de pause distinguent `prevue`, `sans_pause`, `repos`, `inconnu` et `desactive`, en plus de `ok` et `trouvee`. Les champs `debut`, `fin` et `minutes` ne sont significatifs que pour une pause `prevue`. Ne pas assimiler `inconnu`, une erreur réseau ou une session invalide à `sans_pause`.

## 4. Travail demandé à l’équipe Pointage

1. **Session et périmètre.** Identifier les parcours salarié et borne ; utiliser le jeton correspondant, vérifier qu’un salarié ne peut pas lire celui d’un autre ni une borne une personne hors de son entreprise. Traiter les jetons expirés, révoqués ou absents sans recours à une lecture anonyme élargie.
2. **Jour métier.** Aligner le calcul de la date de travail et du fuseau avec le serveur, y compris les gardes de nuit et la bascule autour de minuit. Ne pas calculer un jour calendaire arbitraire pour une session de nuit.
3. **Lecture par source.** Conserver l’ancien chemin uniquement quand le serveur indique `ancien`. Pour `versionne`, interpréter la valeur datée et son état ; ne pas retomber sur les tables courantes ou sur `encheck_pause_prevue` si la nouvelle valeur est absente, inconnue, refusée ou mal formée.
4. **Cache.** Prévoir une clé au minimum liée au périmètre entreprise, personne et jour métier ; définir avec l’équipe base un identifiant de version / mécanisme d’invalidation ou une durée de fraîcheur vérifiable. Le prototype actuel ne fournit pas encore de contrat complet d’invalidation. Invalider aussi après changement de session, d’entreprise ou de personne. Une simple clé par date ne suffit pas pour les corrections de la même journée.
5. **Hors ligne.** Distinguer visiblement une valeur validée et encore utilisable d’une donnée périmée ou indisponible. Ne pas effacer silencieusement une pause en transformant une erreur en `{trouvee: false}`. Définir avec le métier les opérations autorisées hors ligne et leur synchronisation ; ne pas bloquer ou inventer une durée sans règle approuvée.
6. **Compatibilité.** Inventorier les versions mobiles et bornes réellement installées ; prévoir le déploiement client, le support des anciennes versions et le retrait ordonné de l’ancienne lecture. Tester un redémarrage avec ancien cache et une mise à jour de l’app. Une coupure serveur seule ne met pas à jour les appareils.
7. **Confidentialité.** Ne pas journaliser les jetons, payloads personnels ou erreurs serveur brutes pouvant en contenir.

## 5. Tests attendus avant activation

- [ ] Semaine générale puis personnelle différentes selon le jour, repos et journée sans pause.
- [ ] Exception d’un jour, correction et annulation ; aucune modification de la semaine habituelle ou d’un autre salarié.
- [ ] Pause de nuit / passage de minuit, bascule et fuseau de l’entreprise.
- [ ] Date avant coupure, jour de coupure, après coupure et période mixte ; donnée versionnée inconnue sans repli ancien.
- [ ] Salarié, borne, personne étrangère à l’entreprise, jeton absent / invalide / expiré / révoqué et module désactivé.
- [ ] Cache chaud puis modification ; changement de personne ou d’entreprise ; redémarrage, expiration, reconnexion et synchronisation.
- [ ] Hors ligne avec donnée valable, périmée et absente ; restitution honnête de l’indisponibilité.
- [ ] Ancienne version de Pointage, plusieurs appareils, échec réseau et refus serveur.
- [ ] Confrontation des pauses affichées et heures calculées entre Planning, fiche, Pointages web et app ; pas de modification non voulue des dates passées.
- [ ] Validation avec de vraies sessions autorisées, sauvegarde et retour arrière vérifiés, sur périmètre de test limité ; les tests PGlite actuels utilisent des identités simulées.

## 6. Dépendances et ordre recommandé

1. Équipes web / base : finaliser les migrations de production, les droits, le contrat de transition / pause et les calculs, puis fournir un environnement ou un périmètre de test autorisé.
2. Équipe Pointage : implémenter les deux parcours et le cache, avec compatibilité des appareils existants.
3. Réaliser les tests croisés et les tests de droits ; contrôler une sauvegarde et un retour arrière réellement praticable.
4. Choisir explicitement l’entreprise et une date future de coupure. Ne basculer qu’après validation de bout en bout ; surveiller les erreurs et pouvoir interrompre la mise en service.

**Limite actuelle :** la reprise prototype active les protections anciennes dès l’insertion du marqueur, même si la coupure est future, et bloque encore des fonctionnalités existantes. Elle ne doit pas être exécutée telle quelle comme mécanisme de déploiement. Le moteur web n’est pas entièrement raccordé et une sauvegarde de nouvelle personne suivie de son planning utilise actuellement deux appels non atomiques.

## Contrat publié : sélection du lecteur par entreprise

La production fournit maintenant `encheck_mode_pause_salarie(p_jeton)` et
`encheck_mode_pause_borne(p_jeton)` ; l'identité et l'entreprise proviennent du
jeton validé, jamais d'un identifiant client. Refus : `{ok:false}` ; succès :
`{ok:true, enterprise_id, planning_actif, mode}`. Le client compare le périmètre
avec le contexte affiché, traite les valeurs inconnues/erreurs comme
indisponibles, et ne réutilise pas une autorisation périmée. `planning_actif`
reste distinct du mode. Le choix est aujourd'hui toujours `historique` ; la
valeur future `session` nécessite une autre migration coordonnée. En cas
d'erreur, ne pas déduire un retour historique après une éventuelle bascule.

Rien n'a activé la semaine personnalisable. Les tests avec vrais jetons,
l'intégration du sélecteur dans l'app, les gardes serveur des futures RPC de
session et le retour arrière restent à faire. Coordination :
[Pointage #109](https://github.com/Buta-ta/En-Check-App-Pointage/issues/109).

**Complément déployé** : le sélecteur peut également renvoyer
`mode:'indisponible'` lorsqu'une entreprise est en cours de bascule ou lorsque
l'autorisation a été retirée après bascule. Ce mode interdit un retour silencieux
à l'ancien lecteur et tout rappel supposé ; les pilotes renvoient actuellement
`historique`. Les futures RPC de session vérifient elles-mêmes le mode dans le
prototype privé et renvoient `{ok:false}` lorsqu'il est refusé ; ces RPC ne sont
pas installées ni accessibles aux clients. Détails :
[Pointage #110](https://github.com/Buta-ta/En-Check-App-Pointage/issues/110).

**Mise à jour session** : les signatures salarié et borne de la session sont
maintenant publiées en production, mais le moteur n'est pas installé et la
bascule reste verrouillée. Elles refusent donc tous les appels avec `{ok:false}`,
même avec un jeton valide ; ne pas activer le lecteur ni faire de repli implicite.
Les sélecteurs ont été vérifiés avec des sessions de test éphémères annulées en
production, sans test tablette. Voir
[Pointage #111](https://github.com/Buta-ta/En-Check-App-Pointage/issues/111).

**Recette et session ancienne :** le fondateur réalisera lui-même tous les
tests en production et sur tablette réelle après fin des travaux et fusion ;
les équipes continuent uniquement les tests locaux/CI. Le prochain contrat
préparatoire peut associer `systeme:'ancien'` à `etat:'inconnu'` et
`raison:'pause_ancienne_non_historisee'` ; l'état inconnu prime, sans second
appel historique automatique ni rappel. Le parcours historique des entreprises
non basculées reste inchangé. Voir
[Pointage #112](https://github.com/Buta-ta/En-Check-App-Pointage/issues/112).

**Web, préparation locale seulement :** les pauses nocturnes sont désormais
rattachées aux paires de la journée d'entrée dans le calcul expérimental, avec
refus des chevauchements ambigus. Cette évolution ne modifie pas encore le
contrat de l'application Pointage : continuer à suivre #112, lecteur session
désactivé et aucun repli sur l'incertitude. La complétude des lectures et la
cohérence en concurrence restent à démontrer côté serveur avant activation.
