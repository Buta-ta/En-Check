# Coordination — fiche pays, droit et conventions collectives (Bénin)

**Statut : accord de principe technique sur plusieurs points; contrat détaillé encore à valider entre les deux chantiers.** Ce document ne vaut ni décision juridique, ni approbation finale d'un modèle de données, ni autorisation de migration. Aucune migration n'est autorisée.

> **Décision de périmètre plus récente : Bénin uniquement.** Les mentions du Togo ou d'une extension multi-pays ci-dessous sont des pistes historiques, pas une autorisation de travailler sur ces pays. Seul le responsable du projet décidera quand tous les travaux béninois sont terminés et si le périmètre peut s'étendre. Voir [la décision de périmètre et la suite](./decision-perimetre-et-suite.md).

## Objectif produit partagé

Pour une situation RH, ENCHECK doit distinguer et expliquer :

1. les règles légales/réglementaires du pays et leurs textes;
2. les clauses d'une convention collective donnée, sa version et son périmètre;
3. la convention déclarée/choisie par l'entreprise et l'état de vérification de son applicabilité;
4. les faits RH fournis, les hypothèses de calcul et les incertitudes.

Un chiffre ne détermine pas sa catégorie juridique. Une convention ne devient pas la loi parce qu'une obligation parente est étiquetée `LOI`; une convention ne s'applique pas automatiquement parce qu'elle figure dans la fiche ou le catalogue.

## Constats à tenir séparés des décisions

- La fonction locale `reglesNumeriques()` copie les références de l'obligation parente dans chaque entrée numérique et prend la première comme `sourceId`. Cela ne démontre pas que cette source fonde l'article cité sur chaque ligne.
- Dans l'exemple `heures_complementaires_plafond`, la ligne cite l'arrêté 469, art. 5, alors que les sources de l'obligation parente sont `loi_2017_05` et `cct_2005`. `arrete_temps_partiel_2004` existe séparément et déclare `RESUME_SEULEMENT`. Ce rattachement est à corriger/clarifier dans la donnée avant import; aucune valeur n'est déclarée juridiquement validée par ce constat technique.
- Le rapport de l'autre chantier documente des contrôles ponctuels D1–D4 et A, avec supports et limites. Nous les traitons comme résultats documentaires rapportés par ce chantier; ils ne remplacent pas une validation commune ni une revue de la version et de la portée.
- La page et le calcul des heures supplémentaires ont un chemin de lecture du socle, mais le projet Supabase connecté ne contient pas les tables/fonctions attendues. Les migrations locales et le code du lecteur ont aussi un décalage de colonnes à résoudre avant tout test intégré.

## Proposition de contrat de provenance à discuter

### 1. Source rattachée à la règle précise

Ne pas inférer le fondement d'une règle numérique par `obligation.sources[0]`. Chaque valeur/règle devrait identifier explicitement :

- l'article cité;
- la source qui fonde cette valeur, si identifiée;
- les sources de corroboration ou de contexte, avec leurs rôles distincts;
- le niveau de preuve et la date/étendue de lecture réellement déclarés;
- les limites et incertitudes qui affectent l'application.

**Accord de principe échangé :** liens règle–source multiples avec un rôle explicite, sans imposer un fondement unique. Plusieurs liens `fondement` peuvent être nécessaires; zéro fondement identifié reste un état valide pendant la recherche. Tant qu'aucun fondement et aucune applicabilité ne sont établis, le produit peut montrer la règle comme information en examen, mais ne doit pas l'utiliser silencieusement comme droit vérifié dans un calcul. L'état d'applicabilité reste distinct de l'état de preuve.

**Contrat de lien proposé, encore à valider :** `rule_key + country + source_id + role + article_cite + source_version/support + portée + preuve/étendue/date de lecture + justification`; rôles provisoires `fondement`, `corroboration`, `contexte`.

Les clés lisibles de la fiche (p. ex. `code_travail`) et les UUID de base sont des identifiants différents. Accord de principe : la fiche/import résout explicitement `(pays, source_key)` vers l'UUID; l'interface choisit une source réelle dans le catalogue et transmet son UUID. Clé absente, ambiguë ou de mauvais pays = erreur explicite, jamais conversion devinée. La forme exacte de l'API et la stratégie de résolution restent à tester et à documenter.

### 2. Couches d'autorité/application distinctes

Garder des catégories de données distinctes au minimum pour :

- loi/décret/arrêté national;
- clause conventionnelle, liée à la convention et à sa version;
- choix ou déclaration de l'entreprise (y compris convention qu'elle déclare applicable);
- fait concernant le salarié/situation;
- résultat de calcul ou hypothèse.

Une même matière peut être décrite dans plusieurs couches. Une reprise textuelle ou un taux identique ne fusionne pas ces couches. Un écart ne se résout pas automatiquement en retenant le taux le plus élevé : l'applicabilité et l'effet juridique restent à qualifier.

### 3. Statuts d'information obligatoires

Distinguer au minimum : vérifié pour une portée indiquée; preuve partielle/résumé/non lu; non renseigné; non trouvé dans la base/inventaire; erreur d'accès/lecture; désaccord; applicabilité non établie; non-applicabilité confirmée avec motif. Une absence dans la fiche ou une panne technique ne devient jamais « aucune règle de droit ».

## Parcours pilote proposé : heures supplémentaires

Pour un scénario de paie fictif, afficher séparément :

1. **Cadre légal** : texte et article, version/portée vérifiées, état de lecture; ne pas confondre dépassement d'horaire et droit à une majoration sans établir le déclencheur.
2. **Convention déclarée** : nom, version/support, éléments d'applicabilité déclarés, état de vérification et dispositions pertinentes séparées de la loi.
3. **Faits de situation** : période, détail d'heures effectives, pauses, jour/nuit, dimanche/jour férié, régime de travail, secteur/activité et éléments nécessaires, sans combler les inconnues par zéro.
4. **Calcul/simulation** : règles retenues et données d'entrée visibles; résultat arithmétique présenté comme simulation jusqu'à validation du fondement et du champ.
5. **Blocage/limites** : source indisponible, lecture en erreur, convention/applicabilité non établie, conflit, cumul non tranché ou période chevauchante — chacun avec son état, jamais un repli présenté comme droit vérifié.

## Cas de comparaison reçu — durées d'essai CCT art. 9

Le chantier conventions a proposé trois liens au niveau de la règle (`essai_occasionnel_saisonnier`, `essai_execution`, `essai_maitrise_cadre`) vers `cct_2005`, rôle de fondement conventionnel proposé, support de transcription secondaire rapporté comme consulté, version et applicabilité à établir. La notice NATLEX de la CCT ne doit pas être présentée comme preuve de lecture de l'article 9; aucune source légale supplémentaire n'est inférée de l'obligation parente.

Pour tester le format sur des cas réels, la fiche locale porte des liens explicites pour les 42 entrées numériques observées. Les trois durées d'essai CCT, l'arrêté 469, et les contrôles D2–D4 sont les cas décrits dans les rapports; les autres liens sont des **candidats documentaires** construits à partir de l'article cité par la ligne et des étendues de lecture déclarées dans le catalogue local, et non des vérifications indépendantes du contenu. Cinq taux d'heures supplémentaires ont aussi un lien de corroboration vers l'art. 66 de la transcription CCT, dont la lecture a été rapportée par l'autre chantier; ce lien ne fusionne pas loi et CCT. Pour le seuil de temps partiel, l'écart de portée « légale » / « légale ou conventionnelle » reste signalé, pas corrigé. Les niveaux `LU` affichés qualifient la source telle que documentée, pas une validation indépendante de chaque règle. La qualité/version de la CCT, champ et applicabilité restent à établir. Les valeurs non numériques, comme celles des durées d'essai, ne sont pas aplaties par `reglesNumeriques()`.

La page d'administration du socle affiche les liens de règle séparément des sources héritées de l'obligation. Le sélecteur d'écriture charge le catalogue du pays et transmet seulement un UUID réellement retourné par la base; une clé comme `code_travail` n'est jamais envoyée au paramètre UUID. Si le catalogue échoue ou est vide, l'écriture est bloquée. Les consommateurs de calcul restent inchangés : ils lisent toujours l'unique `source_id` existant dans le socle. Vérification en attente : confirmer les candidats un par un et contrôler la copie/version/portée, puis valider le contrat multi-liens et planifier l'évolution partagée de l'API/schéma, sans migration de production sans accord.

## Audit des consommateurs avant branchement des liens multiples

Le parcours de calcul existant reste strictement mono-source : `encheck_socle_lignes` renvoie un `source_id`; `baremeDuSocle` charge un détail par UUID et remplit `sourcesParCle` avec une source; `baremeAvecSocle` passe cette source unique à `valeurQuiSApplique`; `sourceFondeRegle` décide alors si la ligne du socle peut primer. Le branchement porte aujourd'hui sur `duree_hebdomadaire`, `majoration_41_48` et `majoration_au_dela_48`. L'écriture admin reçoit maintenant un UUID catalogue réel, mais aucun lien `sourcesRegle` de la fiche n'est encore pris en compte par le calcul.

Conclusion de sécurité : ne pas injecter directement les nouvelles associations dans ce parcours. La migration vers plusieurs sources exige un retour `sources[]` par règle, résolution des clés vers UUID au chargement/import, traitement des rôles (un fondement n'est pas une corroboration), preuves/versions et états d'applicabilité, plus une règle explicite de décision quand plusieurs sources fondatrices sont présentes ou invalides. Une simple boucle « au moins une source lue » ne prouve pas la règle ni son applicabilité; la voie doit échouer fermée si le lien ou son pays est absent/ambigu. Les contrats SQL/API/calculs restent inchangés pour le moment.

## Questions à trancher entre les deux chantiers

1. Pour chaque règle du tableau des 42, quelle source précise fonde la ligne elle-même, et quelles références ne sont que celles de l'obligation parente?
2. Pour finaliser la structure multi-rôle (avec fondements multiples possibles), quels champs/états sont obligatoires et quels cas concrets du tableau des 42 justifient plusieurs fondements? Qui maintient la résolution `(pays, source_key)` vers UUID et quel est le contrat d'erreur/API?
3. Quelles règles sont des dispositions de la CCT générale 2005, lesquelles sont des minima légaux distincts, et lesquelles ne peuvent être qualifiées sans vérifier champ/texte/version? L'article CCT 2005, art. 9 sur les essais doit rester conventionnel dans l'interface, même si la fiche parente dit `autorite: LOI`.
4. Quelle procédure permet à l'entreprise de déclarer une convention, fournir son support/version et noter les critères d'applicabilité sans que le produit l'attribue automatiquement?
5. Qui valide l'évolution des migrations/API partagées? À quel environnement isolé (compatible avec le plan Supabase gratuit) les tests pourront-ils être exécutés avant tout déploiement?

## Répartition de travail proposée

- **Chantier conventions** : propriété de l'analyse et de l'implémentation des textes conventionnels, versions, profils déclarés et règles d'applicabilité conventionnelle.
- **Chantier fiche pays/socle** : provenance des règles nationales dans les fiches, états de preuve, affichage des limites et comportement de lecture/repli du socle.
- **Décisions communes obligatoires** : identifiants et liens sources, règles présentes dans plusieurs couches, contrats d'API, migrations et scénarios de recette de bout en bout.

Jusqu'à accord explicite sur les questions ci-dessus : ne pas importer les 42 valeurs, ne pas fusionner les sources, ne pas modifier silencieusement les fichiers du chantier de l'autre IA, et ne pas appliquer de migration à la production.

## Documents de travail

- [Rapport de l'autre chantier sur les 42 entrées et le parcours heures supplémentaires (GitHub)](https://github.com/Buta-ta/En-Check/blob/arena/8ea910e4-en-check/docs/recherche-benin/inventaire-42-et-parcours-heures-supplementaires.md)
- [Rapport de l'autre chantier (Drive)](https://docs.google.com/document/d/1sJBBTnBJo86RuAOdF1NpgQm6dcg7w6I9IQnc-tBsURw/edit?usp=drivesdk)
- [Inventaire technique de ce chantier (GitHub)](https://github.com/Buta-ta/En-Check/blob/arena/329875d3-en-check/docs/recherche-benin/inventaire-technique-regles-numeriques-bj.md)
- [Inventaire technique de ce chantier (Drive)](https://docs.google.com/document/d/1SyaRuVKI8bZ0Tl6Ns5QiEkGyoeloEC4mLujdtgEM58s/edit?usp=drivesdk)
