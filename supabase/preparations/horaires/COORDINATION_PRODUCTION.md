# Semaine personnalisable — état et blocages de livraison

## État actuel : moteur installé, pas de bascule

À la demande du fondateur, le moteur de session a été installé en production
par la migration `20261217212049_installation_moteur_session_verrouille`.
Cette installation ne bascule aucune entreprise : le verrou de session reste
fermé et les sept gardes des anciennes écritures restent désactivées. Les
fonctions internes restent privées ; les enveloppes salarié et borne conservent
leurs droits d'appel, mais refusent la session tant que le verrou est fermé.
Les routes web et l'application Pointage ne sont pas raccordées en production.
La photographie et la remise transactionnelle de paie restent des prototypes.
Aucun test métier en production ni sur tablette n'a été effectué par l'agent.

Le SQL intégral rejouable est dans `supabase/migrations/20261217212049_installation_moteur_session_verrouille.sql`.
L'installation a chargé la source figée au commit `f033efabd270594956d7930d1505dba1da4c54bd`, après vérification de son SHA-256
`aca94828db74e08a9805c4f755c5ba7167c6426dffb81a42c4e38ba7c24fc421`.
Le SQL stocké par Supabase pour cette migration utilise une réponse HTTP propre
à cette installation : il n'est pas directement rejouable ailleurs. Pour un
rejeu, utiliser le fichier intégral du dépôt. Les sections chronologiques plus
bas décrivent les états précédents ; toute mention selon laquelle le moteur
n'est pas installé est désormais historique.

## Correction locale : personnalisation d'une semaine héritée

La migration `20261217220000_semaine_conserver_parametres.sql` corrige un
blocage du parcours : en créant une semaine personnelle depuis un héritage ou
un modèle, elle conserve la bascule et la tolérance connues à la date d'effet.
Une source inconnue reste inconnue ; une valeur connue `NULL` reste connue.
La copie est figée au détachement. Les tables des versions sont verrouillées
pendant la copie, ce qui sérialise temporairement les écritures de toutes les
entreprises : cet impact doit être évalué avant déploiement. Deux connexions
PostgreSQL jetables ont vérifié les deux ordres de concurrence et le refus de
REPEATABLE READ. Un test local relie une écriture héritée, la lecture Planning,
la session nocturne et le calcul web avec pause. La migration n'est pas appliquée
et ne donne aucun droit client ; ce test ne prouve pas le fonctionnement en
production ni le raccordement des routes ou de la paie.

## Ce qui est prêt pour une recette locale

- Éditeur partagé à sept jours, date d'effet et copie sélective ; Planning et
  fiche y accèdent dans un mode interne non activé, y compris pour préparer le
  brouillon d'une nouvelle personne. Sa sauvegarde après création est séparée.
- Exception datée future, suppression par nouvelle version, contrôle
  optimiste et réactualisation ; pas de changement de l'horaire habituel.
- Lectures groupées à date avec coupure future par entreprise et refus des
  horaires inconnus ; prototypes de photographie et de gardes SQL privées.
- Tests locaux incluant PGlite. Ils n'établissent pas les droits réels, les
  transactions concurrentes réelles ni la compatibilité avec les appareils.

## Blocages qui concernent les équipes dépendantes

| Périmètre | État exact | Travail avant activation |
| --- | --- | --- |
| Nouvelle fiche | Un brouillon versionné existe dans le mode interne ; sa sauvegarde suit la création de la personne dans un second appel et les échecs sont signalés. | Tester le parcours complet et la reprise des échecs, décider si une transaction atomique est requise ; traiter les paramètres initialement inconnus et la date minimale parfois trop restrictive. |
| App Pointage Flutter | PR [#105](https://github.com/Buta-ta/En-Check-App-Pointage/pull/105), commit `88c1332`, ouverte : option versionnée désactivée, lecture historique en ligne rétablie, réponses contradictoires rejetées. Formatage, analyse ciblée, tests, aperçu PWA, build web et APK réussis ; publication PWA distincte ignorée. | Vérifier les différences hors ligne, puis tester salarié/borne sur tablette réelle. Finaliser le contrat de session ancienne avant activation. Aucun changement Flutter n'a été effectué dans ce dépôt. |
| Cache Pointage | La PR #105 supprime la relecture du cache journalier en ligne, non encore fusionnée ; l'ancien `main` relisait ce cache. | Vérifier les conséquences et définir le comportement hors ligne ; ne pas transformer une absence de données en absence de pause. |
| Calculs et page Pointages | L'attribution des badges et l'horaire daté sont raccordés aux modes de recette de Planning et Pointages ; les routes restent historiques. Les ponts de calcul, fériés et heures supplémentaires restent expérimentaux. | Traiter la coupure mixte, les pauses réelles et les calculs dépendants, puis vérifier les écrans avant utilisation opérationnelle ou paie. |
| Base et droits | Contrôle en lecture seule : `encheck_pause_prevue` est `SECURITY DEFINER`, exécutable par `anon` et `authenticated`, et intercepte des exceptions ; aucune fonction `encheck_semaine_%` n'était présente en production. En PGlite, les deux rôles sont refusés sur la nouvelle observation privée. | Revue sécurité, concurrence réelle, sauvegarde et retour arrière, tests de comptes et jetons légitimes, isolation entreprises et plan de retrait de l'ancien accès. Ne pas révoquer l'ancien accès avant migration des clients. |
| Anciens clients | Une date future ne suffit pas à invalider un cache déjà rempli ni à mettre à jour un appareil ancien. | Organiser l'inventaire / mise à jour ou un mécanisme serveur de compatibilité sûr, puis vérifier explicitement les appareils encore en circulation. |
| Transferts, nouveaux salariés, modèles | La reprise et les gardes sont des prototypes conservateurs et peuvent bloquer les opérations anciennes ; la création de nouveaux modèles et le transfert historisé ne sont pas finalisés. | Compléter et tester les parcours avant de préparer les migrations définitives. |

## Nouveau prototype journalier des heures supplémentaires

`heuresSupJourTransition.js` calcule, en local seulement, un seuil daté à
partir d'un horaire versionné validé. Il sait représenter une garde de nuit et
une pause traversant minuit, puis utilise le traitement journalier existant
pour les taux, plafonds et fériés. Le seuil est transmis explicitement ; aucun
repli sur la grille actuelle n'est autorisé. Un test le compare aussi au calcul
historique sur un horaire de jour.

Ce prototype n'est **pas branché aux écrans, aux exports ni à la paie** : son
résultat est marqué `simulation_hors_paie`, car un calcul journalier ne prouve
pas un décompte légal hebdomadaire (notamment au Bénin). Les révisions sont
seulement présentes, pas comparées entre lectures. La lecture
des pauses réellement effectuées, la durée lors des changements d'heure, la
validation des règles de majoration, le calcul hebdomadaire, les paramètres
historiques, les fériés et les autres consommateurs restent à valider ensemble.
La garde d'indisponibilité des heures supplémentaires versionnées de Pointages
est maintenue. Les calculs historiques n'utilisent pas le nouveau paramètre.

## Calcul web : avancement local

Les lectures SQL préparatoires transmettent désormais la révision de la ligne
qui fournit l'horaire et celle qui fournit les paramètres : `{type, id}` avec
un identifiant bigint encodé en texte. La pause de transition reprend les deux
révisions ; l'adaptateur de Planning et le contexte de calcul les conservent.
Une exception peut donc avoir une révision d'horaire différente de celle des
paramètres. Un test PGlite compare ces valeurs entre Planning, pause et calcul,
puis vérifie qu'une correction d'exception change l'identifiant de l'horaire.

Ces identifiants permettent de **détecter** des lectures différentes ; ils ne
rendent pas plusieurs appels atomiques et ne figent pas la version au moment du
badge. Une lecture historique sans révision reste non vérifiée. Le client doit
encore comparer la date et les deux identifiants, gérer les modifications entre
requêtes et synchroniser la file hors ligne avant toute décision. Les écrans et
clients de production ne font pas encore ce contrôle.

Le contrôleur préparatoire `revisionsTransition.js` compare le périmètre, le
jour et les deux révisions d'une lecture avant, d'une réponse de pause et d'une
lecture après. La réponse prototype de session transmet l'instant du badge
d'entrée retenu par le serveur. `jourTravailTransition.js` recalcule son jour
avec le fuseau et les paramètres versionnés de la veille et du jour civil :
les deux lectures et leurs révisions sont exigées, et des bascules différentes
ou imprécises produisent `inconnu`. Le contrôleur vérifie ce résultat et les
révisions des deux jours avant de comparer la pause. Une chaîne d'instant sans
fuseau est refusée. Les tests locaux comparent cette résolution au calcul web
et au SQL, y compris aux frontières de bascule et au changement d'heure.

Il rejette les dates invalides, les révisions absentes ou modifiées, les
réponses de pause inconnues et une file non synchronisée. Deux
instantanés de file sont exigés ; leur identifiant d'instance et leur compteur
de génération doivent rester identiques, pour détecter une mutation même si
la file est ensuite redevenue vide. **Ce compteur et sa monotonie ne sont pas
encore implémentés dans Flutter.** Même en cas de concordance, le contrôleur
retourne `session: 'non_verifiee'` : il ne prouve ni le bon appariement, ni
l'absence de pointages d'un autre appareil, ni l'absence d'une course après la
seconde lecture. La réponse prototype de session porte `enterprise_id` et
`employee_id`, ajoutés côté serveur après contrôle du jeton, du salarié actif
et de son entreprise ; le contrôleur refuse un périmètre absent ou différent.
Il doit recevoir la réponse directement de la RPC authentifiée : une simple
comparaison d'identifiants n'authentifie pas un objet fourni par l'appelant.
Le fuseau lui aussi doit provenir d'une source d'entreprise autorisée ; le
contrôleur ne l'authentifie pas. Le calcul d'un jour d'entrée ne résout pas
une reprise après sortie ni ne prouve l'absence d'autres badges. Les deux RPC
et leur enveloppe interne restent privées ; les pages web et Flutter ne sont
pas raccordées à ce contrôleur. Ne pas utiliser ce résultat comme autorisation
de pause ou de pointage.

Un contexte de calcul `etat: 'complet'` indique seulement que ses données sont
complètes : le champ `revisions` indique `presentes` ou `non_verifiees`, sans
prétendre que les révisions ont été comparées. `joursSansRevisions` explicite
les dates anciennes, manquantes ou invalides. Aucun de ces statuts ne rend
la paie ni l'interface de production utilisables avec les nouveaux horaires.

`contexteCalculTransition.js` assemble les horaires et paramètres datés pour
les heures attendues et les retards. Il ne fournit un contexte exploitable que
si tous les jours sont connus et que le moteur reçoit une bascule unique,
précise à la minute. Il exige une source historique explicite pour les jours
anciens et refuse les valeurs inconnues, les bascules différentes et les
tolérances négatives. La variante datée de `computeRetardsAlignedRetardsJSX`
utilise pour chaque jour son heure, ses jours travaillés et sa tolérance, sans
repli sur la grille globale. Les tests relient les prototypes SQL PGlite au
calcul des attendus et retards, y compris une exception individuelle.

`heuresSupTransition.js` prépare désormais une semaine complète de sept jours
pour le calcul hebdomadaire existant, en fournissant une grille distincte pour
chaque date. Il vérifie le seuil calculé par les deux moteurs et refuse les
nuits et autres durées incompatibles plutôt que de substituer un seuil par
défaut. Les jours fériés sont également refusés, car la majoration fériée n'est
pas intégrée à ce calcul hebdomadaire. Ce pont est local, séparé des écrans et
marqué `simulation_hors_paie`. Un second pont, `heuresSupHebdoVersionnees.js`,
utilise le découpage hebdomadaire existant avec barème explicite et compare les
révisions avant/après. Il accepte des horaires de nuit et isole les heures de
dimanche et de férié du dépassement ordinaire selon le moteur existant, sans les
présenter comme payées. Ces jours sont classés selon le jour métier d'entrée,
pas selon une découpe des heures civiles : une nuit traversant dimanche ou un
férié ne peut pas être valorisée correctement avec ces seuls totaux. Il ne
calcule pas les majorations spéciales ou de nuit et ne produit aucun montant payable. Ses révisions ne prouvent ni absence de
course ni durée des badges ; sa sortie reste hors paie. Attention : le moteur
existant est hybride ;
un test montre que 12 h lundi puis 7 h les quatre jours suivants donne 40 h
sur la semaine et 4 h journalières, alors qu'un seuil purement hebdomadaire à
40 h donne un dépassement de zéro. Il ne prouve donc pas le décompte légal
hebdomadaire ni les taux et ne valide pas la paie.

Ces ponts de calcul restent **expérimentaux et non utilisés par les écrans** ;
seul le moteur d'attribution des badges est branché aux modes de recette décrits
plus bas. Ils ne résolvent pas les paramètres historiques manquants, les périodes plus longues
que la limite du lecteur, les nuits et fériés en heures supplémentaires, les
gardes autour de la coupure ni les autres lecteurs/écrans. Ils ne justifient
aucune activation.

**Anomalie distincte de la semaine versionnée, à vérifier avant raccordement
paie :** dans `payrollService.js` (également présent sur `main`), le chemin
mensuel appelle `calculateOvertimePay` seulement si `totalOvertimeAllMinutes`
est positif. En décompte légal, ce total contient les paliers ordinaires, pas
les minutes de dimanche ou de férié. Si ce calcul est appelé avec
`remunerationLegale.payable`, il retourne avant les lignes dimanche/férié. Un
cas isolé simulant deux heures de dimanche et aucun palier ordinaire retournait
zéro ligne et zéro montant. Un correctif dans cette branche ajoute séparément
les lignes dimanche/férié à la voie légale, y compris sans palier ordinaire ;
les tests couvrent un dimanche férié sans double paiement et le bulletin. Il
n'est pas déployé et ne corrige pas la découpe des gardes de nuit aux frontières
civiles. Cela ne démontre pas qu'un bulletin réel précis est erroné : auditer
les bulletins concernés et valider la correction avant mise en production.

Le calcul historique existant des retards reçoit désormais explicitement le
fuseau de l'entreprise calculée, plutôt que de dépendre du fuseau global de la
session. C'est un changement du moteur de production, présent dans la branche
seulement : il nécessite la validation et le déploiement habituels.

## Proposition de contrat de transition pour Pointage

Le nouveau fichier privé `20261221170000_semaine_transition_pause.sql` prépare
`encheck_semaine_transition_pause_salarie(p_jeton,p_jour)` et
`encheck_semaine_transition_pause_borne(p_jeton,p_employee,p_jour)` ; aucune
fonction n'est installée ni autorisée aux clients. Les gardes de session
réutilisent les lecteurs de transition existants. Si la session est invalide,
la réponse est `{ok:false}` ; si le module est désactivé, elle est
`{ok:true,etat:'desactive'}`. Pour une date antérieure à la coupure, ou sans
coupure, elle est `{ok:true,systeme:'ancien'}` : c'est un aiguillage, **pas**
une valeur de pause ; le client doit alors appeler l'ancien lecteur autorisé.

À partir de la coupure, `systeme:'versionne'` accompagne `etat:'prevue'`,
`sans_pause`, `repos` ou `inconnu`. Seul `prevue` contient `debut`, `fin` et
`minutes` et met `trouvee:true`. Les autres états ont `trouvee:false` mais
`inconnu` ne signifie jamais sans pause : lire `etat` en premier. Une réponse
incorrecte ou une erreur est indisponible, jamais un signal de repli. Ce
prototype ne supprime ni ne modifie `encheck_pause_prevue` et ne rend pas les
anciens clients compatibles après une bascule. Une ancienne RPC appelée dans
un second temps n'est pas une lecture atomique multi-appels ; les conditions de
coupure et la gestion des courses doivent être revues avant publication.

La signature prototype de la borne utilise volontairement le nom **`p_jeton`**
(et non `p_jeton_borne`) : PostgREST exige le nom déclaré. Il s'agit du jeton de
borne, contrôlé par `encheck_borne_scope`. Ce nom n'est pas encore une API
publiée ; coordonner explicitement tout changement.

`p_jour` est la date métier dont on veut lire l'horaire, pas un instant ; le
prototype ne calcule pas le jour de travail. Par exemple, pour un service du
mardi 22 h au mercredi 6 h avec une bascule à 4 h, un instant mercredi 0 h 30
est rattaché au mardi par la règle de jour de travail existante côté web.
Cependant les paramètres peuvent être versionnés ou inconnus autour de minuit
et de la coupure : le choix de leur version, le rattachement aux pointages et
le calcul partagé avec Pointage restent à concevoir et tester avant activation.
La date civile de la PR ne règle pas ce cas ; ne pas imposer 4 h à tous.

### Recherche locale : résolution d'une pause à un instant

`20261221180000_semaine_pause_instant.sql` ajoute une expérimentation **privée,
non installée** pour calculer ensemble le jour et la pause à partir d'un instant
et du fuseau de l'entreprise. Les signatures sont
`encheck_semaine_pause_instant_salarie(p_jeton,p_instant)` et
`encheck_semaine_pause_instant_borne(p_jeton,p_employee,p_instant)` ; elles
valident le périmètre via les gardes existantes et ne donnent aucun droit client.
L'instant vient de l'appelant et n'est pas authentifié par ces fonctions.

La lecture est volontairement conservatrice : la veille et le jour local doivent
être tous deux versionnés avec des bascules connues, identiques et précises à
la minute (NULL connu = minuit). Avant cette heure locale, on lit la veille ;
à partir de cette heure, le jour local. Le résultat indique `jour`, `systeme`
et l'état de la pause. Si la source est ancienne ou traverse la coupure, si le
fuseau ou les paramètres sont inconnus, ou si les bascules diffèrent ou ne sont
pas compatibles, la réponse est `etat:'inconnu'` avec une raison, sans repli.
Cela évite un résultat inventé, mais **ne résout pas ces cas** : il faut encore
un contrat métier et technique pour ces frontières, ainsi que le rattachement
à un pointage ouvert, les exceptions et les gardes dont la fin dépasse la
bascule. La RPC ne garantit pas qu'un service ayant commencé la veille reste
rattaché à cette date après la bascule. La prise en compte des changements de
fuseau et la confiance dans l'horloge doivent être définies.

Le prototype `20261221190000_semaine_pause_session.sql` prépare en plus la
lecture de la pause d'une session ouverte, en partant de son pointage d'entrée
serveur : même après l'heure de bascule, la pause est celle du jour d'entrée.
Il réutilise la même lecture versionnée que Planning et le calcul. La règle
retenue pour le parcours versionné est celle du calcul : journée de l'entrée
selon fuseau et bascule ; la sortie ferme cette session ; après une sortie
réelle, une nouvelle entrée ouvre sa propre session. Les doubles entrées et
rebonds restent traités selon le moteur du calcul pour les jours versionnés.
Pour une session ancienne isolée, si le jour civil d'entrée et sa veille sont
tous deux anciens, il retourne un aiguillage `systeme: ancien` avec l'entrée,
sans inventer de jour ou de pause ; une frontière mixte ou une double entrée
ancienne reste inconnue. `20261221200000_semaine_pause_ancienne_observation.sql`
ajoute une observation des deux jours possibles dans le même snapshot SQL que
la session, mais même deux réponses identiques restent `etat: inconnu` : la
fonction historique peut masquer des erreurs et lire une valeur courante, pas
une version historique. Elle n'autorise pas de rappel ni de repli. Aucune des
fonctions n'est publiée aux clients ou déployée. Deux enveloppes à jeton sont
préparées dans `20261221210000_semaine_observation_jetons.sql` sans GRANT.
Les tests PGlite accordent temporairement l'accès aux rôles clients pour vérifier
jetons valides et invalides, isolement de l'entreprise, salarié inactif et refus
d'accès à l'interne ; ce ne sont pas des tests de jetons réels en production.
Le snapshot ne garantit pas qu'aucun pointage ou changement de planning
survienne après la réponse.

Une option explicite `jourTravailVersionne` du moteur de Pointages applique
localement ce contrat et exige un résolveur daté ; un jour inconnu, une clôture
ancienne ou un appariement non pris en charge est refusé. Les anciens appels
restent inchangés. Les tests PGlite couvrent l'entrée isolée à 03 h (veille)
et une entrée à 22 h, sortie à 05 h puis entrée à 05 h 30 (nouveau jour),
avec comparaison au SQL et à la lecture versionnée. Les pages Planning et
Pointages appellent maintenant ce moteur **uniquement en mode de recette
interne**, sans activation de route. Elles chargent une fenêtre élargie et les
lectures datées correspondantes. Les badges traversant la coupure ou une
lecture invalide provoquent un refus explicite, pas un total supposé complet.
Les pages n'utilisent pas encore le contrôleur de concordance de session.

Le serveur refuse aussi les sorties orphelines (`paire_incomplete`), les
estimations, les pointages suspects ou simultanés et les historiques
insuffisants. S'il existe des pointages avant la fenêtre, le prototype accepte
uniquement une ancre formée des deux derniers badges, entrée puis sortie
réelles et uniques, séparées d'une durée appariable et précédées d'une période
sans badge supérieure aux seuils d'appariement et de huit heures. Ce seuil ne
sert qu'à vérifier l'ancre, pas à rattacher une nouvelle session à la veille.
Une entrée orpheline, une paire douteuse ou une date de badge nulle restent
`historique_incomplet`. Une double entrée qui exigerait une clôture virtuelle
est désormais refusée (`appariement_incompatible`). Cette expérimentation
établit un état fermé à partir des seuls enregistrements visibles ; elle ne
prouve pas que des données supprimées ou non synchronisées n'existent pas.
Elle nécessite une revue de concurrence, de performances et de concordance
avec tous les moteurs avant raccordement. La lecture est aussi indisponible avant ou autour d'une
coupure non résolue. Le serveur ne voit pas la file hors ligne : le client
devra vérifier qu'elle est synchronisée. Les fonctions salarié / borne restent privées et utilisent
l'heure du serveur ; il n'y a pas de repli si la date ou le planning est
inconnu. Aucun contrat nouveau n'est publié.

Dans les modes de recette internes de Planning et Pointages, la lecture des
badges est paginée et élargie autour de la période ; les calculs versionnés
utilisent les paramètres datés et le fuseau de l'entreprise. Les sessions
ambigües, badges sur les deux côtés de la coupure, estimations et erreurs de
lecture restent indisponibles au lieu d'être comptés. Aucune sortie manquante
n'est fabriquée depuis l'ancien horaire. Les appels pour un jour ancien sans
badges mixtes conservent le moteur historique. La pagination n'est pas une
photographie atomique : les modifications concurrentes et les badges hors
ligne restent à résoudre. Les fenêtres mixtes peuvent aussi être refusées même
sans badge dans la partie ancienne. Les chargements complets de Planning sont
protégés par génération et périmètre ; les reprises en cours sont différées.
Pointages masque ses données pendant une reprise et écarte une réponse ou
une erreur devenue périmée. Des tests montent les deux pages avec des réponses
simulées, mais ils ne prouvent ni l'atomicité serveur ni la concurrence de
plusieurs appareils. Les routes normales restent sur le parcours historique.

Sur Pointages, l'horaire et la pause prévus viennent de la même lecture que
Planning. En recette, la page refuse une entreprise dont le module heures
supplémentaires n'est pas explicitement désactivé : le calcul journalier
historique n'est pas validé pour les nuits versionnées. La création automatique
des conflits selon la date civile et les propositions historiques sont aussi
neutralisées dans ce mode. Les actions de modification, suppression, import,
partage et export de cette page sont bloquées en recette. Les pauses réellement
enregistrées et leur date, les totaux fériés, les droits réels et les exports
restent à valider avant activation.

Un test local fait un parcours préparatoire ciblé : exception de nuit en base,
cellule Planning, pause pour une session ouverte après la bascule, et heures
attendues sur la même date. Les tests couvrent aussi les deux côtés de minuit, les deux
côtés de la bascule, un changement d'heure en Europe/Paris, le refus de sessions
et les cas inconnus. Ils simulent les sessions et ne remplacent pas une recette réelle.
Ce contrat n'est pas encore celui implémenté par la PR Pointage : le client
Flutter doit être adapté à la règle retenue et à la synchronisation hors ligne,
puis testé avant toute publication coordonnée.

La PR Pointage #105 reste ouverte ; au commit `dfa2f6a` le contrôle visuel a
réussi et l'appel salarié vérifie la personne et l'entreprise via le profil du
jeton. Cette vérification s'applique même lorsque l'option versionnée est
coupée : vérifier la disponibilité de la pause prévue dans tous les parcours
salarié et borne existants, notamment l'écran historique et les sessions sans
jeton salarié. La borne, option coupée, utilise encore l'ancienne lecture :
valider explicitement son périmètre et ses sessions réelles avant déploiement.
Enfin la fonction ancienne de production intercepte certaines erreurs de
lecture et peut renvoyer `trouvee:false` ou retomber sur la grille par défaut :
ce résultat historique ne prouve donc pas à lui seul une absence de pause
connue. Ne pas changer sa sémantique en production sans revue de compatibilité.

Tests PGlite locaux uniquement : identités simulées, pas de sessions réelles ni
de preuve de compatibilité Flutter. Les noms, droits et formats restent soumis
à revue commune ; voir aussi le rapport d'équipe dans `docs/`.

## Recette limitée de production, en dernier recours

Après résolution des blocages et revue des migrations, définir une entreprise et
des comptes de test autorisés, une sauvegarde vérifiée, un retour arrière
praticable et une fenêtre. Tester d'abord les refus et l'isolation, puis une
semaine future, une exception, une correction concurrente, la fiche, le
pointage salarié et borne, un redémarrage et le hors-ligne. Vérifier les données
avant coupure et les calculs, puis documenter les résultats et donner une
validation explicite avant toute activation réelle. Les tests locaux actuels ne
valent pas validation de cette recette. Aucun test d'écriture en production
n'a été effectué pour cette fonctionnalité.

## Contrôle privé de la configuration de pause ancienne

La migration `20261217165756_pause_ancienne_configuration_stricte` a été
appliquée en production. Elle ajoute uniquement une fonction **privée**, sans
modifier les données ni la RPC historique ; elle n'est pas appelée par les
clients. Les droits `anon` et `authenticated` ont été vérifiés absents ; la
fonction est `SECURITY INVOKER`. La migration correspondante est suivie dans
`supabase/migrations/20261217165756_pause_ancienne_configuration_stricte.sql`.

Cette lecture distingue explicitement absence de pause, données incomplètes et
échec SQL. Elle indique `configuration_actuelle_non_historisee` : l'affectation
historique de production n'a pas de dates de validité, donc la réponse ne prouve
pas quelle configuration s'appliquait à un ancien badge. Elle ne suffit pas à
elle seule pour activer une session ancienne. Les tests PGlite couvrent huit
cas, dont repli, plage de nuit, erreurs et périmètre. Contrôle en lecture seule
sur les salariés actifs des entreprises Planning : 4 lectures prévues sur 4,
aucune divergence de créneau avec la RPC historique sur ces quatre lectures ;
30 périmètres inter-entreprises refusés sur 30. Ce petit échantillon ne prouve
pas la compatibilité générale ni les droits de vrais jetons.

Retour arrière, tant qu'aucune dépendance ne l'appelle :
`DROP FUNCTION public.encheck_pause_ancienne_configuration_stricte(uuid,uuid,date);`
L'historique Supabase doit rester cohérent avec la migration de retrait employée.

Attention pilote : les deux entreprises Planning actives ont également les
modules heures supplémentaires et fiches de paie actifs. Le pilote sans ces
modules ne peut donc pas être obtenu en les coupant sans affecter leurs usages :
il faut une entreprise de test ou un garde-fou plus fin pour le pilote.

## Entreprises désignées pour la recette

Le fondateur a choisi **EN-NOUS** et **Pharmacie Blanche Gomes**. Contrôles en
lecture seule, sans modification de données ni activation du prototype :

- EN-NOUS est active, Planning / heures supplémentaires / fiches de paie
  sont actifs ; 2 salariés actifs, 1 horaire actif. Ne pas couper les modules
  existants pour obtenir artificiellement un pilote « sans heures sup ».
  Lecture privée actuelle : 2 pauses prévues sur 2 salariés, les 2 créneaux
  concordent avec la RPC historique. Cela ne vérifie pas le passé.
- Pharmacie Blanche Gomes est active mais Planning est **désactivé** et aucun
  horaire actif n'est présent ; 6 salariés actifs. Les modules heures
  supplémentaires et fiches de paie sont également désactivés. Le lecteur
  strict renvoie 1 pause prévue concordante et 5 états inconnus parce qu'aucun
  modèle par défaut n'est disponible. Ces inconnus ne sont pas des absences de
  pause. Pour une recette active, il faudra préparer Planning et des horaires
  de test ; d'ici là, tester explicitement le mode module désactivé.
- Les deux entreprises ont des pointages existants : ne pas injecter de badges
  fictifs dans leur historique opérationnel ni les supprimer pour la recette.
  Prévoir un salarié de test identifiable et isolé ou un autre mécanisme
  réversible avant des essais d'écriture. Aucun salarié ou badge n'a été créé.
- L'équipe Pointage a été informée via [issue #108](https://github.com/Buta-ta/En-Check-App-Pointage/issues/108).
  Les issues #106 et #107 portent les scénarios et la pause ancienne.

Les prototypes SQL restent privés et la semaine personnalisable n'est activée
pour aucune des deux entreprises. Les données chiffrées ci-dessus sont une
photographie, à recontrôler au moment du déploiement.

## Contrat de sélection du lecteur Pointage publié

La migration `20261217170550_mode_pause_entreprise_pointage` est installée en
production. `encheck_mode_pause_salarie(p_jeton)` et
`encheck_mode_pause_borne(p_jeton)` authentifient le jeton avec les fonctions
existantes et renvoient `{ok:false}` en cas de refus ou `{ok:true,
enterprise_id,planning_actif,mode}`. Le client doit comparer l'entreprise à son
contexte et rejeter les réponses mal formées ou les erreurs. Le jeton borne est
le jeton de bail ; le client ne fournit pas l'entreprise. Les modes prévus sont
`historique` et, lors d'une future livraison coordonnée, `session`.

La table d'autorisation est privée, sans ligne et protégée par RLS ; aucun rôle
client ne peut y lire ni écrire. La fonction interne est privée ; seules les
deux enveloppes à jeton sont ouvertes à `anon` et `authenticated`. Un verrou
serveur retourne actuellement toujours `false` : même une ligne autorisée ne
peut activer le mode session avant une migration ultérieure. Les deux pilotes
sont donc toujours en mode historique. Aucun module n'a été modifié.

Contrôle production : privilèges et verrou vérifiés, jetons invalides refusés
sous le rôle `anon`, lecture interne de chaque entreprise pilote confirmée.
Les vrais jetons salarié/borne et les accès effectifs depuis l'app ne sont pas
encore testés. Les 66 tests SQL ciblés PGlite passent, dont 8 pour le sélecteur ;
le test de `session` simule uniquement la levée du verrou en transaction locale.
L'équipe Pointage a reçu le contrat dans
[issue #109](https://github.com/Buta-ta/En-Check-App-Pointage/issues/109).

La disponibilité `session` ne doit pas être activée tant que les RPC de session
ne vérifient pas elles-mêmes l'autorisation par entreprise, que les transitions
et le retour arrière des sessions en cours ne sont pas définis, et que les
lecteurs et droits réels n'ont pas été vérifiés. En cas d'erreur de sélection,
il ne faut pas assimiler cette erreur à une permission de repli historique
après bascule. La table et ses fonctions ne publient pas encore le contrat final
de lecture des pauses ni ne règlent l'historisation des pauses anciennes.

## Garde de session et arrêt sans repli

La migration `20261217171338_mode_pause_retrait_sans_repli` est installée.
Le contrat de sélection connaît aussi `mode:'indisponible'` : après une future
bascule, retirer l'autorisation ou désactiver Planning ne prétend pas que le
lecteur historique est sûr. Le marqueur de bascule ne peut être supprimé ou
réinitialisé par une écriture ordinaire ; la suppression en cascade de
l'entreprise reste possible (testée en PGlite). Aucun retour arrière vers
l'historique n'est encore implémenté : une procédure de réconciliation est
nécessaire. Le verrou technique demeure fermé, aucune autorisation persistée,
et les deux pilotes renvoient encore `historique`. En production une simulation
d'autorisation dans une transaction **annulée** a renvoyé `indisponible` ;
aucune donnée de test n'a été conservée.

`20261221220000_semaine_pause_garde_entreprise.sql` prépare les deux RPC de
session, mais n'est **pas déployé**. Chaque appel vérifiera le jeton puis le
mode serveur de l'entreprise, dans la même instruction que sa lecture ; après
révocation ou refus : `{ok:false}`, sans repli. Un test PGlite utilise les rôles
client, des jetons simulés et une levée de verrou purement locale, puis vérifie
refus inter-entreprises, révocation, Planning désactivé et salarié inactif.
Comme tout snapshot PostgreSQL, une lecture déjà commencée avant une révocation
concurrente n'est pas annulée rétroactivement. Droits réels et concurrence ne
sont pas prouvés par PGlite. Le contrat de session, l'historisation ancienne et
l'intégration web/Flutter restent à finaliser avant tout accès client ou pilote.

L'équipe Pointage a été informée du nouveau mode via
[issue #110](https://github.com/Buta-ta/En-Check-App-Pointage/issues/110).

## Enveloppes de session publiées, moteur toujours absent

La migration `20261217183544_pause_session_enveloppes_verrouillees` publie les
signatures `encheck_semaine_pause_session_salarie(p_jeton)` et
`encheck_semaine_pause_session_borne(p_jeton,p_employee)`. Elles valident le
jeton et l'entreprise, contrôlent le mode et l'existence du moteur interne.
Elles répondent **toujours `{ok:false}` actuellement** : aucune entreprise n'est
activée et le moteur `encheck_semaine_pause_session_identifiee` n'est pas
installé. Ce sont des enveloppes de raccordement, pas une lecture fonctionnelle.
L'erreur ne signifie ni ancienne pause ni absence de pause.

Contrôles de production réalisés dans des transactions annulées avec des
sessions temporaires générées en base et sans divulgation de jeton : salarié
EN-NOUS sous `anon`, salarié Gomes sous `authenticated`, et borne EN-NOUS sous
`authenticated`. Les jetons sont reconnus par les fonctions réelles, les
sélecteurs répondent `historique`, les enveloppes de session refusent. Aucun
pointage, utilisateur, jeton de test ou autorisation n'a été conservé. Aucune
borne valide n'était recensée pour Gomes lors du contrôle. Ce n'est pas une
recette de la tablette ni un test d'un vrai moteur de session.

Les déclencheurs existants de production et le journal `audit_logs` ne montrent
pas d'historique complet des affectations horaires : aucune action liée aux
horaires n'a été trouvée dans ce journal lors du contrôle. Cela ne prouve pas
l'absence de toute autre source, mais ne permet pas de certifier les anciennes
pauses. Le lecteur strict lit la configuration actuelle, non celle à l'entrée.
Le moteur versionné reste en préparation ; la levée du verrou, la reprise des
horaires, le retour arrière et les tests bout en bout restent à faire.

Les tests PGlite couvrent le refus tant que le moteur manque, l'isolation et la
révocation avec moteur factice et activation simulée. La migration prototype
`20261221190000` remplace les enveloppes déjà présentes et leur retire les droits
clients dans la même transaction ; il faudra ensuite appliquer la garde
`20261221220000` et ne rouvrir les droits qu'après validation coordonnée.
L'équipe Pointage a été informée :
[issue #111](https://github.com/Buta-ta/En-Check-App-Pointage/issues/111).

## Consigne de recette et installation locale du moteur

Le fondateur effectuera **lui-même tous les tests en production et sur tablette
réelle, après la fin des travaux et leur fusion**. Ne pas lancer ces tests à sa
place. Les tests locaux et CI peuvent continuer. Aucun test ni changement en
production n'a été effectué depuis cette consigne.

`assemblerSession.mjs` construit un candidat SQL transactionnel à partir des
fichiers préparatoires du moteur : il n'active aucune entreprise, conserve le
verrou `false`, installe les gardes d'anciennes écritures désactivées et ne
réaccorde les droits des deux enveloppes qu'après leur garde. Ce candidat reste
hors migrations déployables : le reste de l'intégration et la revue manquent.
Les tests PGlite valident l'ordre d'installation, les droits, une lecture sous
jetons simulés et le rollback complet en cas d'erreur ; ils ne prouvent pas la
compatibilité du schéma, des droits ou de la concurrence en production.

Dans le parcours versionné préparé, une session commencée avant la coupure
renvoie désormais `systeme:'ancien'`, `etat:'inconnu'`,
`raison:'pause_ancienne_non_historisee'` : les clients doivent traiter
l'incertitude avant le type de source, sans second appel historique silencieux.
Pour une entreprise non basculée, le parcours historique normal est inchangé.
Ce choix évite une pause inventée mais ne reconstitue pas le passé. Les pauses
versionnées connues restent transmises. Pointage informé :
[issue #112](https://github.com/Buta-ta/En-Check-App-Pointage/issues/112).

## Prévisualisation web : pauses et sessions nocturnes (local uniquement)

Le chemin interne Planning/Pointages lit les pauses par entreprise sur une
fenêtre élargie, avec pagination ordonnée et compte exact. Pour une journée
versionnée il ne déduit que les pauses comprises dans une paire de badges de
cette journée ; chevauchements partiels, pauses déductibles superposées,
lecture tronquée et pause réelle ouverte rendent le total indisponible. Le
parcours historique normal demeure inchangé. Dans Pointages, la sélection des
pauses affichables utilise désormais les mêmes paires que le calcul versionné,
y compris après minuit ; le filtrage final des statuts reste inchangé.

Ce raccordement est un **candidat de recette interne**, pas une preuve de
complétude : le compte exact porte uniquement sur les lignes retournées par la
RPC historique (filtrage par `jour` et jointures), pas sur toutes les pauses
possibles ; badges, pauses et pages successives ne partagent pas un snapshot.
Une donnée mal datée, une ligne masquée par une jointure ou des modifications
concurrentes de même cardinalité peuvent échapper au contrôle. Il faut une
lecture serveur bornée aux sessions, avec périmètre, droits et cohérence
transactionnelle démontrés avant activation ou usage paie. Il reste également
à valider les courses et le raccordement des deux écrans avec des données
réalistes. Aucun repli historique ne doit masquer ces incertitudes.

### Candidat privé de photographie

`20261221230000_pointages_pauses_photographie.sql` prépare une fonction SQL
**privée, non déployée, sans droits clients** : elle renvoie dans le même
snapshot PostgreSQL d'une invocation STABLE les badges et les pauses qui
chevauchent une fenêtre d'instants, y compris si `pause.jour` est incohérent ou
si la pause est ouverte avant la fenêtre. Le périmètre et le volume sont
bornés ; un dépassement ou une incohérence inter-entreprises refuse la lecture.
Les données sensibles non nécessaires à ce prototype sont exclues.

Le prototype n'est pas raccordé aux écrans ni au calcul de paie et n'ouvre pas
le verrou. La propriété de snapshot SQL ne garantit pas un résultat à jour
après la réponse, ni la synchronisation d'autres appareils, ni l'absence de
lignes masquées par les RLS de l'appelant. Les horaires, versions, seuils,
fériés, photos et champs complémentaires n'y figurent pas. Avant raccordement,
il faut une enveloppe d'autorisation complète, déterminer la fenêtre et le
périmètre exhaustifs, inclure ou réconcilier les autres données de calcul,
tester concurrence PostgreSQL et performances, et aligner les deux écrans.
Les tests PGlite valident la sélection et les refus mais pas une véritable
concurrence multi-connexions ni les permissions réelles Supabase.

La revue de la PR Pointage #105 à `9e497cf` a identifié deux gardes restantes
sur l'état ancien inconnu et les refus de synchronisation persistants ; elles
ont été transmises via [Pointage #113](https://github.com/Buta-ta/En-Check-App-Pointage/issues/113).

### PostgreSQL local réel et préparation de la paie

`scripts/test-photographie-postgres.mjs` a été exécuté sur PostgreSQL 17.12
jetable, uniquement par socket Unix local. Deux connexions ont synchronisé un
commit de badge et pause pendant une lecture bloquée : la photographie en cours
voit l'état avant le commit, la suivante voit les deux écritures. Les rôles
`anon` et `authenticated` synthétiques sont refusés par défaut ; un GRANT
EXECUTE seul ne donne pas accès aux tables. Une politique RLS synthétique a
confirmé qu'une pause masquée devient silencieusement une liste vide : le
prototype invoker actuel ne prouve donc **pas** la complétude et ne doit pas
être ouvert aux clients. Aucun contrôle réel des droits Supabase n'a été fait.
Le test est reproductible avec un cluster jetable isolé sous
`/tmp/encheck-postgresql`, le module `pg` local, et les variables
`ENCHECK_PG_SOCKET`, `ENCHECK_PG_MODULE` et `ENCHECK_PG_PORT` ; il refuse les
connexions TCP et une base située hors du répertoire autorisé.

`tempsPaieDepuisPhotographie.js` prépare uniquement une **simulation hors
paie** : il vérifie fenêtre, identité, seuils explicites, appariements et
pauses ; une nuit et une nouvelle session sont rattachées à leurs jours métier.
Il refuse les sources anciennes, pauses ouvertes et paires ambiguës. Il ne
certifie pas les lignes masquées par RLS, ni un snapshot commun des horaires et
badges, ni taux, majorations ou conformité juridique. Ce pont n'est raccordé à
aucun bulletin ou écran. Le parcours paie existant lit les badges séparément et
`minutesTravailleesParJour` ne déduit pas les pauses ; cet écart doit être
résolu avant toute bascule vers la paie versionnée, sans modifier implicitement
les entreprises historiques.

Pointage a corrigé la priorité `inconnu` dans la PR #105 à `6fc598a`. Il reste
le contrôle d'identité sur cette réponse et la persistance des erreurs de file,
suivis dans [#114](https://github.com/Buta-ta/En-Check-App-Pointage/issues/114)
et [#113](https://github.com/Buta-ta/En-Check-App-Pointage/issues/113). Le plan
préparatoire est dans `docs/plan-bascule-semaine-personnalisee.md`.

### Enveloppe RLS et snapshot composite préparatoires

`20261221233000_photographie_admin_garde.sql` ajoute deux fonctions **privées,
non déployées et sans GRANT client**. La première contrôle identité, canal,
MFA, entreprise et droits Planning/pointages avant la lecture privilégiée ;
`row_security=off` fait échouer la requête si le propriétaire n'a pas le droit
de contourner une politique RLS, au lieu de renvoyer une liste partielle. La
seconde demande aussi le droit paie d'un rôle personnalisé et réunit fuseau,
badges, pauses, lectures versionnées, seuils courants et versions pays dans le
même snapshot STABLE. Elle se présente toujours comme simulation : les seuils
ne sont pas historisés et le remplissage pays à 1970 ne certifie pas le passé.
Absences, fériés, surcharges entreprise, contrats et autres données financières
manquent ; aucun barème observé n'est sélectionné ni appliqué. Les anciennes
sources restent anciennes/inconnues et ne sont pas inventées.

Sur PostgreSQL 17.12 local et un schéma synthétique, le test multi-connexions
vérifie aussi qu'un commit simultané de badge, pause et version ne mélange pas
avant et après dans le snapshot composite. Il vérifie qu'une politique RLS
qui masque les pauses est contournée par le propriétaire autorisé, ou provoque
une erreur sous FORCE RLS si ce dernier ne peut pas la contourner. Ces essais
ne prouvent pas le rôle propriétaire, les permissions effectives ni les
politiques de production ; les permissions de salariés/bornes et toutes les
autres sources de calcul restent à intégrer et auditer avant tout GRANT.

`simulationPaieSnapshot.js` décode ce JSON avec le lecteur de grille existant
et raccorde la photographie au simulateur de temps, uniquement pour une
simulation hors paie. Un test local relie les prototypes SQL de reprise et de
semaine au snapshot et à la pause d'une garde de nuit. Aucun écran, bulletin ou
client Pointage n'utilise ces nouveaux prototypes. Les quatre seuils doivent
être présents, numériques et cohérents : la valeur entreprise prime sur le
global, sans repli en cas de valeur invalide et sans injection par l'appelant.
Les versions pays sont seulement contrôlées et comptées, jamais certifiées ni
utilisées pour payer. Les colonnes utilisées correspondent aux migrations du
dépôt, pas à une vérification du schéma Supabase effectivement installé. Le
nombre de versions est borné à 1 000, mais leur taille JSON et le coût global
n'ont pas été qualifiés : une revue de volume et de sécurité demeure nécessaire
avant toute exposition. PostgreSQL local synthétique vérifie aussi un commit
concurrent des seuils et versions pays ; ce n'est pas une validation réelle.

### Audit statique des droits et défaut d'ordre juridique

La lecture des métadonnées Supabase, sans appel métier ni test de production,
confirme les colonnes utilisées pour pays, seuils et versions, et constate RLS
activée, FORCE RLS désactivée et propriétaire `postgres` sur les six tables
`employees`, `enterprises`, `attendances`, `encheck_pauses`,
`encheck_reglages_pointage` et `encheck_pays_config_versions`. Les privilèges
SELECT et politiques diffèrent selon les rôles ; un GRANT ne signifie pas que
toutes les lignes sont visibles. Les fonctions privées de photographie et de
session candidate ne sont pas installées. Cet inventaire ne prouve pas les
droits effectifs d'un acteur ni la sécurité de la future fonction : propriétaire,
fonctions appelées, périmètre et politiques exigent toujours une revue complète.
Aucune modification de base n'a été faite pour cet audit.

La CI sur `b8fc5ae` a échoué sur le test de résolution des règles juridiques à
date égale (attendu 39, obtenu 40). Le tri existant finit par un UUID aléatoire
si date d'effet et horodatage sont identiques : une régression déterministe
`it.fails` montre que cela peut choisir l'ancienne version malgré le chaînage.
La cause exacte du run CI n'est pas confirmée. Ce défaut n'est **pas corrigé** ;
il faut résoudre l'ordre et la concurrence des écritures sans inventer l'ordre
historique avant d'utiliser ce mécanisme pour une paie. Ne pas considérer le
test en échec attendu comme une validation. La suite locale sur `b8fc5ae`
a néanmoins réussi : 559 fichiers / 7 349 tests ; elle précède les ajouts de
ce contrôle et de la garde ci-dessous.

Dans la simulation de temps, une pause réputée déjà matérialisée par une sortie
et une entrée ne peut plus masquer un chevauchement avec du travail à cause de
la tolérance historique ; le calcul refuse aussi une pause réelle trop courte
pour être déduite en minutes alors qu'elle chevauche une session. Cela reste
hors paie. Pointage #105 à `6fc598a` : captures, APK et compilation Web réussis,
`web-test` ignoré ; aucune recette appareil.

### Lecture des clients et reprise d'installation

La lecture expérimentale Planning/Pointages demande maintenant un compte exact
pour les badges, vérifie sa stabilité à chaque page et refuse une page tronquée,
un doublon ou un total absent ; elle s'arrête au total exact, même pour une page
pleine. La même limite de pagination exacte s'applique aux pauses. Ces comptes
couvrent uniquement les lignes visibles : ils ne prouvent pas la complétude sous
RLS et ne détectent pas une course qui conserve le même nombre de lignes. La
photographie privée commune et ses droits ne sont toujours pas raccordés aux
écrans ni à la paie. Dans le calcul expérimental, une pause déductible ignorée
par tolérance ou arrondie à zéro mais qui chevauche la paire de la journée fait
échouer le total ; une pause réellement exclue par une sortie/entrée n'est pas
redéduite. Le mode historique de production n'est pas modifié.

En PGlite, une panne injectée au milieu de l'installation de session est
annulée, puis une seconde tentative complète réussit sans autoriser les pilotes
ni modifier leurs modules Planning, paie et heures supplémentaires synthétiques.
Ce test ne valide pas la reprise d'une bascule déjà effectuée, une file de
pointages ni la concurrence de plusieurs appareils. 90 tests ciblés, lint ciblé
et build sont verts après ces changements ; la suite précédente de 152 tests
précède l'arrêt sur compte exact. La CI du commit `07a7f03` est verte ; le
correctif de l'ordre juridique marqué `it.fails` reste à réaliser.

### Durcissement partiel du chargeur de paie existant

Le chargeur partagé par génération et recalcul refuse désormais une erreur de
lecture des salariés, badges ou absences au lieu de substituer des listes vides.
Ces trois lectures sont paginées avec un compte exact, un ordre stable et des
contrôles de doublons et d'entreprise ; au-delà de 100 000 lignes, ou si un
plafond serveur tronque une page, le calcul échoue. Planning, fériés et
réglages d'heures supplémentaires sont demandés en mode strict pour leurs
échecs de requête. Une nouvelle génération efface l'ancien aperçu et la demande
fiscale associée avant de calculer : une erreur ne laisse pas cet ancien aperçu
publiable comme résultat du nouveau calcul. Ces changements affectent la paie
historique lors d'un échec de lecture ; ils ne déploient ni n'activent rien.

Ce n'est **pas le raccordement à la paie versionnée** : la pagination est
limitée aux lignes visibles sous RLS et n'est pas une photographie atomique ;
les autres sources ne sont pas exhaustivement contrôlées, notamment planning,
fériés, profils et variables. Le chargeur historique ne lit pas les pauses
session ; les seuils de pointage gardent leur repli existant, les réglages pays
peuvent encore comporter des défauts, et ils ne constituent pas un historique
prouvé. Il n'existe toujours aucune garde transactionnelle à l'envoi contre une
bascule concurrente. Ces contrôles ne permettent pas d'activer les pilotes :
la reprise après bascule réelle, la réconciliation des files et appareils, la
valorisation complète et le contrat serveur restent à construire et valider.
Le verrou de session reste fermé.

La suite locale complète de ce durcissement a exécuté 7 358 tests réussis,
un échec attendu juridique et deux échecs sur la limite de 2 000 lignes de
`FichesPaie.jsx`, dépassée de quatre lignes. Les lignes superflues ont été
retirées sans changer la logique ; les deux fichiers en échec et les nouveaux
tests de lecture ont ensuite réussi ensemble (37 tests). La suite complète n'a
pas été relancée après ce correctif ; vérifier la CI de la tête finale.

### Prototype de remise transactionnelle et lecture après bascule simulée

Le parcours `publishPayrollBatch` existant n'est pas atomique : il libère les
anciens bulletins dans une requête, puis insère les nouveaux dans une autre.
Une panne ou un refus au second appel peut laisser les anciens libérés. Le texte
qui affirmait une transaction unique était erroné et a été corrigé ; le code
historique, lui, n'est pas encore remplacé.

Le prototype privé `20261222000000_remise_paie_atomique_privee.sql` réunit
libération et insertion dans une transaction SQL unique. Il conserve la RLS de
l'appelant pour les bulletins, n'écrase pas un occupant masqué, et obtient un
verrou sur la table des marqueurs avant d'autoriser le parcours historique. La
ligne de marqueur absente est également protégée contre une insertion concurrente.
Ce prototype exige READ COMMITTED, refuse une entreprise autorisée ou basculée,
limite les champs et le lot, et ne donne aucun droit client. Il n'est pas câblé
aux écrans ni au recalcul, ne certifie aucun montant et ne règle pas le cas d'un
résultat réseau perdu après commit. Le contrat de ses champs et ses contrôles
d'identité/auteur et permissions doivent être validés contre le schéma et les
politiques effectivement déployés avant toute exposition.

Une seconde préparation privée `20261222010000_paie_garde_ecritures_privee.sql`
montre comment refuser les insertions et mises à jour directes qui contourneraient
la RPC. Elle bloque aussi les modifications administratives de paiement et ne
traite ni DELETE ni TRUNCATE : elle ne doit pas être déployée telle quelle. Son
verrou global par table peut affecter les autres entreprises, exige une étude de
charge et d'interblocages, et ne remplace pas les droits. Une fois une entreprise
basculée, ces prototypes refusent toute émission, y compris un futur calcul
versionné : ils ne sont pas le parcours payable manquant.

Les tests locaux PGlite vérifient notamment l'annulation complète d'un lot dont
la seconde insertion échoue, les refus RLS, une ligne masquée et le contournement
de la seule RPC par l'ancien chemin. Sur PostgreSQL 17 jetable, deux connexions
vérifient l'attente dans les deux sens, le refus après insertion ou modification
concurrente du marqueur, le refus d'une écriture directe sous la garde candidate
et le refus en REPEATABLE READ. Ces résultats synthétiques ne prouvent pas la
sécurité, les performances ou l'isolation du schéma Supabase de production.

Un nouveau test PGlite crée artificiellement un état de semaine déjà entré en
vigueur, puis simule révocation et réautorisation : indisponibilité sans repli,
puis même réponse de session. La date passée a été injectée en désactivant
uniquement les gardes de création dans le jeu de test ; readiness est remplacé
par true uniquement dans cette transaction. Ce n'est ni une vraie bascule ni
une reprise d'appareils ou de files, et les problèmes Pointage #113 et #114
restent ouverts. Le verrou réel reste fermé et aucun pilote n'est activé.
