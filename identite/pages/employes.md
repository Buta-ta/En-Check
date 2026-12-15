# Fiche de page — Employés et fiche employé

> Fiche préparatoire créée le 08/11/2026 à la demande de l'utilisateur. Elle
> rassemble les références et le périmètre demandé ; elle ne certifie ni le
> rendu actuel, ni la conformité de la page, ni une nouvelle décision juridique.
> La fiche historique existe déjà : `identite/fiche-page-employes.md`. Elle
> conserve les décisions et les résultats antérieurs ; ce document ne les
> remplace pas et ne transforme pas ses propositions en décisions entérinées.

## 1. Identité et références

| Champ | Valeur |
|---|---|
| Page | Employés, route administrateur `/employes` |
| Fiche individuelle | `src/components/FicheEmployeModal.jsx` et `FicheEmployeModal.css`, modale partagée ; elle ne possède pas une route propre |
| Autres points d'ouverture | Pointages, Pauses, Contrats, Employee360 et tableau de bord Paie |
| Motif de la page | Zoulou : `identite/employes-zoulou.webp` (D-004) |
| Motif dans la modale | Pas de seconde bande culturelle dans la fiche |
| Thèmes | Clair et sombre ; vérifier aussi les petits écrans |
| Références | `identite/CHARTE.md`, `identite/DECISIONS-ENTERINEES.md`, `identite/PROTOCOLE-IMPLEMENTATION.md`, `src/styles/tokens.css`, fiche historique et `identite/pages/planning.md` |
| Planches | `docs/planches/planche-24.png` (formes du kit), `docs/planches/planche-25.png` (structure de page) ; `identite/30-employes-critique.png` (référence Employés historique) |

La fiche historique mentionne `/employes/:id` : vérifier les routes et le
contexte à chaque intervention. La modale concernée ici est un composant partagé,
pas une nouvelle page réservée à `/employes`.

## 2. Structure et périmètre à préserver

1. Conserver la coque, la navigation, l'entreprise sélectionnée, les droits et
   les vues existantes de l'annuaire. Ne pas modifier le KPI « Présents ».
2. La fiche est le point d'entrée des informations individuelles ; la fiche
   employeur reste le point d'entrée des informations d'entreprise. La paie
   consulte les données sans devenir un deuxième formulaire de saisie.
3. Conserver la modale en sections thématiques, avec une organisation cible de
   dix champs sur deux colonnes, adaptée aux petits écrans. Conserver les
   choix visuels déjà validés : aspect brut adouci, double feutre, icônes style
   feutre et rubrique façon tampon. Pour les alertes, informations et
   explications, réutiliser `MarqueurDroit.jsx` et `MarqueurCalcul.jsx`.
4. Les sections légales Bénin apparaissent seulement pour une entreprise dont
   `country_code` vaut `BJ` ; les règles et libellés dépendent du pays de
   l'entreprise, jamais d'un pays supposé.
5. Les champs obligatoires portent `*`, les facultatifs aucune marque. Pour
   l'adresse, demander simplement la ville ou le quartier. Pas de code postal
   ni de parcours pays supplémentaire.
6. Conserver le coffre existant pour les documents. Vérifier leur présence
   sans prétendre vérifier leur validité ; ne pas ajouter de dépôt séparé pour
   visa ou permis. Onboarding et offboarding restent hors périmètre.

## 3. Périmètre demandé : situations et horaires

Les points suivants décrivent la demande acceptée, pas une fonctionnalité déjà
livrée. Les choix visuels doivent rester dans le kit et les composants existants.

### Situation de la personne

- Choix facultatifs et multiples, présentés en groupes lisibles avec une case
  explicitement cochée ; aucun choix par défaut. « Autre » révèle une précision.
- Ces choix ne déterminent ni le contrat, ni la classification, ni les droits
  RH. Respecter les permissions de lecture et d'écriture des données privées.
- Conserver les valeurs historiques de contrat et les informations déjà saisies.

### Horaires & planning dans Poste & Contrat

- Montrer l'horaire réellement applicable si sa lecture est fiable, sinon un
  état explicite : absence, chargement, indisponibilité ou accès insuffisant.
  Ne jamais inventer d'heures, de jours, de planning ou de date d'effet.
- Proposer clairement la configuration en distinguant le suivi du planning
  général, un modèle précis de l'entreprise et un horaire personnel. Vérifier
  ce que Planning, pointage et calculs lisent réellement avant toute écriture.
- La création d'un modèle réutilisable est secondaire ; elle ne doit pas le
  déclarer planning général par défaut ni modifier les autres salariés sans
  choix explicite. Une portée « une date » n'est proposée que si elle est
  réellement persistée et respectée par tous les lecteurs concernés.
- L'équipe officielle reste distincte des équipes locales du Planning. Montrer
  son état seulement si sa lecture est fiable et renvoyer vers sa gestion si
  les droits le permettent ; ne pas prétendre qu'elle attribue un horaire.
- À la création, enregistrer la personne avant toute liaison à son identifiant.
  La sauvegarde de la fiche et la liaison horaire ont des résultats distincts ;
  une erreur doit être compréhensible et ne pas faire perdre les informations
  saisies. Ne pas annoncer de succès complet en cas d'échec partiel.
- L'éditeur d'une case datée du Planning existant n'est pas une preuve de
  portée datée : il peut modifier une affectation récurrente et certaines
  dérogations sont locales au navigateur. Ne pas le présenter comme sûr pour
  une seule date sans correction et vérifications.

## 4. Formes, mesures et interdits

- Utiliser les dix-huit formes du kit, les jetons de couleur, d'espacement et
  de rayon existants, et les composants partagés. Aucune couleur en dur, ombre
  floue ou forme supplémentaire. Un statut ne dépend jamais de la couleur seule.
- Hiérarchie de référence : titre 20 px / 700, corps 14 px / 400, légende
  11 px / 400 ; espacements 4 / 8 / 12 / 16 / 24 / 32 / 48 px ; rayons
  6 / 8 / 11 / 12 / 999 px. Matricules et heures en chiffres tabulaires.
- Une seule action de poids maximal par écran. Conserver les libellés et les
  aides compréhensibles sans reproduire d'erreur technique brute.
- La largeur historique de 940 px de la fiche est documentée sous DÉR-05 ;
  cette fiche ne crée pas d'autre dérogation. Ne pas élargir ou modifier une
  décision entérinée en silence.

## 5. États et recette à effectuer

| Cas | Résultat attendu |
|---|---|
| Chargement ou lecture impossible | État distinct et honnête ; aucune donnée inventée |
| Création, choix multiples et « Autre » | Aucun choix initial ; sélection clavier et souris ; précision conditionnelle ; conservation après sauvegarde |
| Accès RH limité | Données privées ni révélées ni écrasées ; commandes conformes aux droits |
| Fiche modifiée puis configuration | Saisie préservée ; personne créée avant liaison ; résultats et erreurs séparés |
| Horaire général, modèle, horaire personnel | Entreprise et dates vérifiées ; résultat cohérent entre fiche, Planning, pointage et calculs |
| Aucune donnée ou planning désactivé | Explication explicite ; aucune heure ni valeur par défaut inventée |
| Équipe officielle et équipe locale | Distinction claire ; aucun horaire attribué par déduction |
| Thèmes et petits écrans | Libellés lisibles, coche visible, focus clavier, pas de débordement |

Vérifier aussi les ouvertures depuis les autres écrans, les changements
successifs d'entreprise et de salarié, les échecs de lecture et d'écriture,
les données historiques, ainsi que les demandes concurrentes.

## 6. Captures et notation

- Captures à 1 440 px en clair et sombre : **à réaliser** sur l'interface
  modifiée ; vérifier également une largeur mobile.
- `npm run charte -- --strict` : **non exécuté pour cette fiche**. L'existence
  de la fiche ne valide ni les contrôles automatiques ni les captures.
- Tests fonctionnels, sécurité, cohérence des calculs et build du chantier :
  **à réaliser**. Score C1–C12 et V1–V5 : **non mesuré**.

## 7. Déclaration

Fiche documentaire créée à partir des demandes et des sources citées. Les
comportements de la section 3 sont des objectifs à implémenter et tester ;
aucune conformité, livraison ou fusion n'est affirmée par ce document.

## 8. Résultat partiel — situations et accès en lecture au Planning

- Les situations sont présentées sous forme de cases explicites, regroupées et
  sans choix initial ; « Autre » et les permissions RH restent inchangés.
- La fiche ne reprend plus le résumé d'horaire calculé à partir d'une première
  ligne potentiellement inactive ou incomplète. Elle signale que l'horaire
  actuel n'est pas confirmé. Pour une personne existante, le lien ouvre le
  Planning dans un autre onglet sans fermer ni enregistrer la fiche ; la
  personne doit y être recherchée. Le lien ne réalise aucune affectation.
- Les choix général/modèle/personnel, la création de modèle, le résumé fiable
  et l'équipe officielle dans la fiche **ne sont pas encore implémentés**.
  La création d'un salarié ne déclenche aucune liaison horaire automatique.
- Blocages constatés : le Planning et les calculs ne résolvent pas toujours
  les dates et les valeurs incomplètes de la même manière ; une case datée peut
  modifier une affectation habituelle. Les politiques serveur des horaires
  comprennent des politiques restrictives de session et de rôle personnalisé ;
  une politique permissive générale demeure. La fonction de contrôle des rôles
  personnalisés observée ne classe pas `employee_schedules` dans un module,
  tandis qu'elle retourne vrai pour les utilisateurs sans rôle personnalisé.
  Il faut éprouver les droits réels et la séparation des entreprises avant de
  fournir une nouvelle écriture depuis la fiche. Aucun changement de données ou
  de politique Supabase n'avait été effectué à ce stade du chantier.
- Tests de la fiche : 15 passent. ESLint ciblé : aucune erreur, un avertissement
  antérieur dans `Employes.jsx`. Captures visuelles : non réalisées. Audit strict
  global : non conforme (C1, C9, C10) ; aucune conformité globale ni fusion
  n'est déclarée.
- Build Vite : réussi après ces changements. La suite complète `npm test` n'a
  pas terminé dans la limite de trois minutes ; deux suites qui échouaient au
  chargement sans variables d'environnement passent séparément avec les valeurs
  factices de la CI (34 tests). Aucun résultat global n'est revendiqué.

## 9. Avancement complémentaire — lecture et équipes

- La fiche lit les appartenances officielles de l'employé dans les équipes de
  son entreprise, distingue chargement, erreur et absence d'équipe visible,
  et propose un accès à la vue Équipes sans prétendre attribuer d'horaire.
  Les réponses tardives de la fiche précédente sont ignorées.
- Une RPC de lecture isolée est préparée dans la migration
  `20261215212551_fiche_horaire_lecture.sql` : elle vérifie l'administrateur,
  sa session, le MFA, l'entreprise, le salarié et le droit de lecture Planning
  du rôle personnalisé. Le résumé n'annonce un horaire habituel que pour les
  cas complets non ambigus ; les horaires datés ou incomplets restent à
  vérifier. Absences et adaptations ponctuelles ne sont pas couvertes.
- La migration `20261215212551_fiche_horaire_lecture` est **appliquée en production** : la fonction est accordée à `authenticated`, refusée à `anon`, et son empreinte correspond à l'audit des RPC. Le code de la fiche n'est pas encore déployé. Les tests SQL utilisent PGlite et simulent les sessions : ce n'est pas une recette avec une session réelle.
- Affectation général / modèle / personnel, création de modèle et cohérence
  complète des lectures restent **à faire**. En base, `employee_schedules`
  possède `UNIQUE(employee_id)` sans colonnes de période ; remplacer sa ligne
  actuelle peut modifier le calcul de périodes antérieures. Les lecteurs
  Planning, pointage et calcul ne partagent pas tous les mêmes règles. Il faut
  une historisation et des lectures cohérentes, testées ensemble, avant toute
  nouvelle écriture ; rien de ce lot ne modifie des horaires en base.
- Recette locale : 92 tests ciblés réussis, build réussi, lint ciblé sans erreur
  (un avertissement préexistant) ; charte stricte globale non conforme (C1,
  C9, C10), captures clair et sombre non réalisées. Pas de fusion ni de
  déploiement déclarés.
- Suite complète relancée avec les variables factices de la CI : **499 fichiers,
  6 930 tests réussis**. Les tests SQL ne remplacent pas une session réelle.

## 10. Fondation locale des versions à effet explicite

- Les migrations locales `20261220140000`, `20261220150000` et
  `20261220160000` préparent respectivement des versions distinctes de modèle,
  de choix général et d'affectation, leur lecture protégée par date, et une
  lecture bornée par période. Une affectation « général » suit les changements
  successifs du choix général et du modèle ; une affectation « modèle » suit
  son modèle précis ; l'horaire personnel a ses propres valeurs. Avant le premier
  événement applicable de chaque chaîne, le résultat est **inconnu** ; un
  « aucun » explicitement déclaré reste différent. Aucune donnée existante n'est
  convertie en historique supposé. Le journal d'observation reste indépendant.
- Les tables et la fonction interne n'accordent aucun accès client direct et
  interdisent la modification/suppression des versions. Les lectures par RPC
  vérifient session, MFA, entreprise, salarié, module et droit Planning du rôle
  personnalisé. Ces contrôles ne sont testés qu'avec des sessions simulées.
  L'adaptateur `horairesVersions.js` conserve les dates inconnues et rejette
  les réponses partielles ; **aucun lecteur métier n'y est encore raccordé**.
- Ce n'est pas encore un historique opérationnel : aucune fonction d'écriture
  versionnée n'est exposée, aucune migration des versions n'est appliquée, et les anciennes
  écritures récurrentes peuvent toujours modifier l'état courant. Une garde locale
  ultérieure refuse maintenant les insertions à effet passé ou présent, mais
  ne protège pas les écritures anciennes ; le futur chemin transactionnel devra
  faire respecter les droits, sérialiser les écritures concurrentes et définir corrections,
  transferts, conservation/suppression et coexistence avec les anciens clients.
  Le passage d'un état observé à une couverture métier exige une décision
  explicite ; la photographie initiale ne doit pas être projetée dans le passé.
- L'ancien éditeur de la page Employés traite maintenant les erreurs Supabase
  retournées et l'absence de ligne écrite, au lieu d'annoncer systématiquement
  un succès ; cela ne rend **pas** son écriture historique.
- Tests ciblés des nouvelles versions et de l'ancien éditeur : 20 réussis ;
  build réussi. Pas de session Supabase authentifiée ni de capture visuelle.
  Fusion et mise en production toujours bloquées par l'harmonisation des
  lecteurs/écritures et la validation de bout en bout.
- Suite complète relancée pendant ce lot : **505 fichiers et 6 963 tests
  réussis**. Le nouveau test d'adaptateur (`horairesVersions.test.js`), ajouté
  après le démarrage, passe séparément (4 tests). Le build est réussi, avec
  l'avertissement existant sur la taille des bundles.

## 11. Préparation de la coupure et des choix

- Une affectation versionnée peut désormais être habituelle ou strictement
  limitée à une journée, prioritaire ce jour-là sans remplacer l'habitude.
  Le résolveur privé garde les deux portées distinctes, y compris les jours
  suivants et les périodes sans couverture.
- Une fonction transactionnelle **privée et non accessible aux clients** est
  préparée pour les choix général, modèle ou personnel : contrôle de session,
  MFA, entreprise, salarié, module, droits personnalisés Planning (lecture,
  création **et** modification), fuseau, modèle actif et version disponible ;
  date future seulement, vérification de la pause, verrou transactionnel et
  comparaison de la dernière version. Elle n'écrit ni planning général ni
  ancienne ligne. L'horaire personnel ne reçoit aucune heure ou journée par
  défaut. La lecture préparatoire fournit les modèles connus à la date et les
  révisions, sans sélectionner de modèle.
- Les gardes des anciennes tables et des transferts sont créées **désactivées**
  par la migration préparatoire. Les activer bloquerait globalement les anciens
  écrivains, suppressions en cascade comprises ; ce n'est pas encore une
  stratégie de mise en service compatible avec tous les parcours. Elles ne
  protègent donc **pas** la production aujourd'hui. Une fonction de validation
  de brouillon prépare les choix sans les relier à la fiche ni les enregistrer.
- Reste indispensable : raccorder les lecteurs y compris pointages, alertes et
  fonctions SQL, gérer l'état inconnu sans le convertir en zéro, construire la
  transition des données sans faux passé, terminer les écrans et les écritures
  versionnées de modèles et du général, traiter créations, corrections,
  transferts et suppression/conservation, puis valider les permissions réelles
  et la coupure avant tout accès client et toute application des migrations.
- 30 tests ciblés de la fondation (versions, lecture, écriture privée, garde et
  choix) réussis ; tests SQL en base simulée, pas en session Supabase réelle.
  Le résultat de la suite complète ci-dessus précède ces changements.
- Inventaire complémentaire en lecture seule : au moins 18 fichiers applicatifs
  touchent directement les anciennes tables. La base active référence également
  ces tables dans `encheck_borne_employee_payload`, `encheck_employe_profil`,
  `encheck_employee_login`, `encheck_employee_login_qr`,
  `encheck_employes_horaires`, `encheck_grille_au_jour`,
  `encheck_horaire_prevu`, `encheck_pause_prevue` et
  `encheck_planning_change_resync` (ainsi que dans la garde de rôle). Plusieurs
  entrées sont appelables anonymement pour les parcours salarié/borne : leur
  remplacement doit préserver leurs contrôles de jeton, pas réutiliser une RPC
  réservée aux administrateurs. Ce relevé textuel n'est pas une preuve
  d'exhaustivité des dépendances dynamiques. La consultation n'a rien modifié.
- Les huit migrations locales ont également été exécutées ensemble en PGlite :
  3 tests d'assemblage réussis. Cela ne remplace pas un test PostgreSQL/Supabase
  réel, ni une preuve de fonctionnement des différents types de sessions.
- Revue supplémentaire des définitions actives en lecture seule : les fonctions
  `encheck_horaire_prevu` et `encheck_pause_prevue` sont `SECURITY DEFINER`,
  exécutables par `anon` et reçoivent des identifiants de salarié (et, pour la
  seconde, d'entreprise) sans contrôle de session visible dans leur corps.
  C'est un risque préexistant de divulgation à vérifier et corriger ; retirer
  brutalement l'accès anonyme pourrait casser des parcours existants (la
  migration `20261205000003` mentionne des appels observés). Prévoir une API
  liée à la session/au jeton du salarié et des tests de borne et de portail
  avant coupure. Aucun privilège distant n'a été modifié ici.
- Après ces changements, suite complète : **510 fichiers, 6 990 tests réussis** ;
  build réussi avec avertissement sur les gros bundles. Le calcul refuse aussi
  maintenant un couple salarié/entreprise incohérent. L'audit strict de charte
  reste non conforme (C1, C9 et C10) et aucune capture ni recette authentifiée
  n'a été réalisée. Ces résultats ne valident pas la bascule encore absente.

### Pointage : contrats de lecture versionnée préparatoires (non déployés)

La migration locale `20261220200000_horaires_versions_acces_pointage.sql` ajoute deux lectures bornées et séparées : le jeton salarié détermine lui-même la personne, tandis que le jeton de borne ne permet de demander qu'une personne active de son entreprise. Les deux utilisent le résolveur versionné, sans repli vers les horaires actuels ; avant couverture, le résultat reste inconnu. Les gardes existantes de session sont réutilisées, et aucun jeton n'est journalisé. La migration n'est pas appliquée et aucun client ne l'utilise encore. Les empreintes des deux RPC et les politiques restrictives des tables privées sont désormais préparées et testées localement. Un contrôle de l'audit des rôles personnalisés sur Supabase réel reste nécessaire avant application en production.

Contrôle en lecture seule des statistiques de production : 94 appels de premier niveau par `anon` à `encheck_pause_prevue` étaient présents au moment de la vérification ; ces compteurs ne prouvent ni l'identité du client ni l'absence d'utilisateurs actuels ou futurs des autres fonctions. Les fonctions `encheck_horaire_prevu` et `encheck_pause_prevue` restent appelables anonymement avec des identifiants et sans contrôle visible de jeton ; plusieurs fonctions dépendantes sont également exécutables par `anon`. Le risque de divulgation reste donc **ouvert**, y compris après la création locale des nouveaux contrats. Couper l'ancien accès sans migrer les clients et contrôler tous les chemins directs et indirects pourrait casser le pointage ; aucune révocation n'a été effectuée. La recherche GitHub dans le dépôt Pointage n'a pas identifié ces noms de fonctions ; cela ne prouve pas quelle version est installée en production.

Tests locaux : contrats de session et borne réels exécutés sur PGlite avec données fictives (jeton absent, invalide ou révoqué, isolation entreprise, salarié inactif, désactivation du module, période invalide, accès interne refusé) et intégration avec les migrations locales ; 17 tests ciblés réussis. Ce ne sont pas des sessions Supabase réelles. Les anciens lecteurs Planning, pointages, notifications et calculs ne sont pas encore basculés sur ces contrats.

### Installation partielle en production

Seule la RPC de lecture de la fiche `encheck_fiche_horaire_lire` a été installée (migration Supabase `20261215212551_fiche_horaire_lecture`). Vérifications SQL : fonction présente, exécution `anon` refusée, `authenticated` autorisée et empreinte du registre de revue correcte. Le cache PostgREST a été notifié. Aucun ancien horaire, fonction de pointage ou droit existant n'a été modifié. Les migrations du journal et des versions, les lectures pointage et les gardes restent non appliquées ; l'historique n'est pas encore fonctionnel en production. Aucune session utilisateur réelle ni recette de l'interface n'a été effectuée.


### Protection et contrats supplémentaires préparés localement

Les cinq tables privées (journal et versions) portent maintenant chacune quatre politiques RLS restrictives refusant toutes les actions, même si un futur GRANT et une politique permissive sont ajoutés. Un test vérifie ce cas ; les empreintes des deux RPC à jeton sont inscrites dans les registres de revue dans la même transaction et contrôlées en simulation. Cela ne prouve pas l'absence d'autres bloqueurs de rôles sur la base réelle.

La migration non appliquée `20261220210000_horaires_garde_insert_retroactif.sql` refuse, y compris pour les insertions privilégiées ordinaires, une date d'effet antérieure ou égale à la date courante de l'entreprise, ou un fuseau manquant/invalide. Elle ajoute aussi une vérification différée en fin de transaction. Cette dernière peut être avancée explicitement par une transaction privilégiée : les chemins d'écriture doivent rester privés et ne pas changer le mode des contraintes. Les anciennes tables ne sont pas encore protégées en production.

Les adaptateurs salarié et borne valident les réponses jour par jour, n'inventent pas d'horaire et ne propagent pas les erreurs de transport susceptibles de contenir un jeton. Ils ne sont **pas encore branchés aux applications**, et les anciennes RPC anonymes restent ouvertes. Tests isolés de ces protections et migrations assemblées réussis sur PGlite ; aucun déploiement supplémentaire ni session authentifiée réelle.

Vérification complémentaire du code Pointage sur GitHub, dépôt `Buta-ta/En-Check-App-Pointage`, branche `main`, commit `78d8ca7c5069b1f022237e50cded1c1184a15e48` : `lib/services/pause_service.dart`, fonction `pausePrevue`, appelle directement l'ancienne RPC `encheck_pause_prevue` avec identifiants et date. En cas d'erreur elle retourne `trouvee: false` : le geste de pause reste tenté, mais la durée prévue et certains rappels ne sont plus calculés avec le créneau prévu. Cette lecture du code ne prouve pas la version installée sur chaque borne. Il faut migrer et livrer ce client vers un contrat à jeton avant coupure, puis observer la disparition des anciens appels ; les deux adaptateurs JavaScript de ce dépôt ne modifient pas l'application Flutter.

Contrôle global après ces modifications : **511 fichiers, 7 007 tests réussis**, porte ESLint CI et build Vite réussis ; le test de politiques restrictives a ensuite été renforcé et relancé séparément avec succès. Aucun test de session Supabase authentifiée réelle, aucune installation supplémentaire ni capture visuelle ne sont déduits de ces résultats.

Les prototypes SQL d'historique sont conservés hors du répertoire des migrations applicables, dans `supabase/preparations/horaires/`, pour empêcher leur activation automatique lors d'une livraison partielle. La migration de lecture de fiche déjà installée reste dans `supabase/migrations/`. La fusion éventuelle ne signifie pas que l'historique ou la correction de l'accès anonyme est livré.

## 10. Correctif des fenêtres depuis la fiche (travail local)

Les liens vers de nouveaux onglets sont remplacés par deux fenêtres au-dessus de
la fiche, sans démonter son formulaire. La gestion des équipes réutilise la vue
et ses formulaires officiels, avec la liste des personnes chargée pour la seule
entreprise de la fiche ; l'accès en édition est masqué si la fiche ou le profil
RH sont en lecture seule. Une fermeture recharge les résumés. Une entreprise
modifiée mais non enregistrée bloque l'ouverture pour éviter une action dans le
mauvais périmètre. Les règles serveur existantes des équipes restent inchangées.

La fenêtre Planning utilise la RPC de lecture autorisée et montre le résumé
prudent et les noms des modèles. **Elle ne regroupe pas encore les formulaires
Planning ni ne permet de choisir général/modèle/personnel ou créer un modèle** :
les écritures héritées et leurs droits doivent être sécurisés avant de les
exposer ici. Il ne s'agit donc pas d'une implémentation complète de la demande.
Aucune portée journalière ni aucun historique n'est annoncé comme fonctionnel.
