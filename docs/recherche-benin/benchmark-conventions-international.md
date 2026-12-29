# Benchmark — conventions collectives dans les logiciels RH et paie

Recherche documentaire au 8 décembre 2026. Analyse fondée sur pages publiques des éditeurs et documentation produit : leurs affirmations commerciales ne sont pas des tests indépendants, ni une garantie juridique. Périmètre sélectif, non exhaustif ; fonctionnalités et disponibilité peuvent varier selon pays, contrat, version et configuration. Aucun compte client, démonstration ou contrat commercial n'a été vérifié. Les annonces postérieures à cette date sont exclues.

## Synthèse

Trois modèles coexistent : **catalogue maintenu par l'éditeur** ; **moteur configurable** par le client ou l'intégrateur ; **accompagnement expert** de paramétrage et de maintenance. Ils peuvent se combiner. Le schéma récurrent est : choix du texte et périmètre → classification et faits salarié → règles et dates → contrôle ou calcul → revue → transmission éventuelle en paie. La couverture d'un texte ne prouve ni l'automatisation de toutes ses clauses ni sa bonne attribution à une entreprise.

Les « awards » australiens, les conventions françaises, les accords d'entreprise et les accords syndicaux américains ne sont pas juridiquement interchangeables. Leur comparaison porte sur les mécanismes logiciels, pas sur la transposition de leurs règles au Bénin.

## France

### PayFit — paie intégrée et règles maintenues

PayFit indique intégrer et actualiser les règles conventionnelles avec des équipes dédiées ; son ancienne présentation décrit un langage interne, JetLang, pour modéliser droit et conventions, puis le calcul des bulletins à partir des variables saisies. Une page commerciale évoque plus de 800 conventions en France : ce chiffre est une déclaration de l'éditeur et ne démontre pas le traitement de chaque clause. PayFit recommande de vérifier la compatibilité d'une convention complexe ; une migration demande paramétrage et double production de bulletins.

**À retenir :** investissement dans la veille et la modélisation, mais nécessité de publier le détail des clauses couvertes et de tester en parallèle. [PayFit — description historique du moteur](https://switch.payfit.com/fr/pourquoi-le-prelevement-source-gratuit/) ; [présentation commerciale](https://payfit.com/fr/comparatifs/meilleures-alternatives-sage/) ; [fonctionnalités et limites](https://payfit.com/fr/fiches-pratiques/logiciel-de-paie-2020-fonctionnalites-obligatoires/).

### Skello — planning et temps avant la paie

Skello décrit une configuration initiale des règles conventionnelles avec un expert, appliquées aux plannings ; sa documentation Syntec distingue prescriptions, obligations générales et usages fréquents. Les heures sont ventilées selon les paramètres et les variables peuvent être transférées au logiciel de paie. L'éditeur indique aussi adapter une convention préexistante lorsque la convention particulière n'est pas disponible : cela exige une vérification explicite, pas une équivalence juridique supposée.

**À retenir :** alertes et calculs en amont, puis export ; distinguer impérativement usage fréquent et règle de droit. [Skello — Syntec](https://help.skello.io/fr/articles/8030942-convention-collective-syntec) ; [paramétrage et alertes](https://www.skello.io/blog/prendre-en-compte-les-regles-legales-dans-ses-plannings) ; [industrie et services](https://www.skello.io/conventions-collectives/industrie-services).

## Europe et plateformes internationales

### Personio — grilles et progression

Personio annonce une mise à jour collective des grilles, y compris rétroactive, et une progression automatisée selon les règles de l'accord ; ses données d'heures et absences sont ensuite revues pour export vers un prestataire de paie. La page consultée ne précise pas les textes livrés ni la portée juridique exacte des corrections rétroactives. [Personio — industrie](https://www.personio.com/industries/manufacturing/).

### Workday — rattachement et éligibilité

La documentation décrit l'affectation de conventions aux postes, les restrictions par pays ou site, et les critères d'éligibilité ; en présence de plusieurs accords éligibles, l'utilisateur peut en sélectionner un. Absences, avantages, rémunération et temps peuvent être configurés à partir de l'accord. Point important : changer d'accord ne change pas automatiquement les affectations de rémunération ou les choix d'avantages. Les raccordements paie décrits dépendent du pays et du module.

**À retenir :** affectation, décision et conséquences doivent rester distinctes, et une modification doit afficher les actions encore nécessaires. [Documentation Workday](https://doc.workday.com/admin-guide/en-us/human-capital-management/staffing/contracts-and-agreements/collective-agreements-and-unions/nje1588772578373.html).

### Odoo — structures, règles et localisation

La documentation Odoo 19 décrit une structure salariale contenant des règles ordonnées, catégories et paramètres ; le calcul s'appuie sur les données du salarié et les entrées de travail. Les entrées en conflit doivent être résolues avant génération des bulletins. Les localisations fournissent des règles spécifiques ; la possibilité de configurer une règle ne prouve pas qu'une convention donnée est fournie ni qu'elle est à jour. [Règles salariales Odoo 19](https://www.odoo.com/documentation/19.0/applications/hr/payroll/salaries.html) ; [entrées de travail](https://www.odoo.com/documentation/19.0/applications/hr/payroll/work_entries.html).

### Senedoo + Odoo — ajout local au Sénégal

Senedoo, intégrateur Odoo, annonce 29 conventions sénégalaises modélisées avec emplois, catégories et salaires et une reprise vérifiée en paie parallèle. Il s'agit d'une offre et de contenus **de l'intégrateur**, pas d'une preuve que le catalogue est fourni nativement par Odoo. Les 29 textes, leur détail et leurs versions n'ont pas été vérifiés individuellement. [Senedoo — comparatif commercial](https://www.senedoo.com/rh/comparer) ; [présentation de l'offre](https://www.senedoo.com/en).

## Amérique du Nord

### UKG — accords syndicaux et planning

UKG décrit un cas client industriel à plusieurs accords syndicaux où les politiques configurées portent sur grilles, heures supplémentaires et primes de poste. UKG Shiftboard annonce aussi priorités d'ancienneté, éligibilité des postes, explication des violations et journal des dérogations. Cela documente des capacités configurables et un cas client, pas une bibliothèque universelle d'accords préchargés. [UKG — cas et accords](https://www.ukg.com/sites/default/files/legacy/kronos/resources/pdf/en/mf0299-usv2-union-compliance-wp.pdf) ; [Shiftboard](https://www.ukg.com/glossary/how-ukg-shiftboard-helps-union-compliance).

### Penta — paie syndicale de chantier

Penta annonce calculer les taux et avantages selon métier, niveau, affectation et règles de réciprocité entre zones syndicales, **une fois celles-ci configurées**. Les conditions varient par chantier et accord ; les dérogations sont possibles. [Penta — union payroll](https://penta.com/erp-solutions/construction-payroll/union-payroll/).

**À retenir :** un même salarié peut changer de règles selon le travail ou lieu ; le moteur doit connaître l'affectation réelle et expliquer les dérogations. Ne pas assimiler le droit syndical américain au droit béninois.

## Asie et Océanie

### Employment Hero — Singapour : règles configurables

Sur sa page Singapour, Employment Hero présente un moteur configurable pour accords d'emploi : types de travail, catégories de paie, majorations, indemnités et heures, ainsi qu'un **testeur de règles avant mise en service** et des changements de taux datés. La page ne démontre pas l'existence d'un catalogue de conventions collectives singapouriennes préchargées : c'est un exemple de moteur d'accords configurables, non une preuve de couverture de conventions locales. [Employment Hero Singapour](https://employmenthero.com/sg/solutions/pay-conditions-engine/).

### Tanda et Deputy — Australie : interprétation des awards

Tanda annonce des modèles maintenus d'awards, couvrant notamment taux, indemnités, pauses et jours fériés, et des règles personnalisées pour accords d'entreprise. Les temps sont interprétés puis peuvent être exportés vers la paie. Deputy annonce une bibliothèque préconfigurée et un constructeur permettant de modifier ou créer des règles pour awards et accords d'entreprise. [Tanda](https://www.tanda.com.au/features/industry-award-interpretation) ; [Deputy — Pay Rate Builder](https://news.deputy.com/compliance-without-complexity-deputys-pay-rate-builder-makes-navigating-australias-modern-awards-easy).

**Point essentiel :** les conditions contractuelles de Tanda Payroll indiquent que seules certaines règles sont automatisées, que leur couverture varie selon l'instrument et que le client doit choisir l'accord et revoir les calculs à chaque période. Une promesse marketing de conformité ne remplace donc pas une matrice des clauses couvertes ni la lecture des conditions. [Conditions Tanda Payroll](https://www.tanda.com.au/terms/payroll).

## Afrique

### Sénégal — offres spécialisées

PaieFacile annonce des conventions intégrées avec catégories et grilles, un traitement par lots et une validation par le gestionnaire ; il annonce aussi permettre la configuration de rubriques. Nous n'avons pas vérifié le catalogue, ses dates ou les fonctionnalités en démonstration. [PaieFacile](https://paiefacile.com/).

Senedoo illustre une autre voie : moteur de paie local maintenu par un intégrateur sur une plateforme internationale. Ces exemples sénégalais ne prouvent ni une couverture béninoise ni la validité actuelle de leurs grilles.

### Afrique du Sud — Sage

Sage Payroll Professional annonce des fonctionnalités pour les bargaining councils et des rapports légaux pour plusieurs pays africains ; la page précise que la fonctionnalité councils citée concerne l'Afrique du Sud. Elle ne détaille pas quelles conventions, cotisations ou versions sont préchargées. Les rapports multi-pays ne prouvent pas une couverture conventionnelle multi-pays. [Sage Afrique du Sud](https://shop.sage.co.za/payroll-software/).

## Comparaison fonctionnelle

| Modèle | Exemples documentés | Fonction | Limite à vérifier |
|---|---|---|---|
| Catalogue maintenu | PayFit, Tanda ; offres sénégalaises annoncées | Règles ou grilles par texte | Liste des clauses, version, sources, date et pays |
| Paramétrage assisté | Skello, Senedoo | Adapter le paramétrage au contexte client | Qui valide, qui maintient et ce qui reste manuel |
| Moteur configurable | Odoo, Workday, Employment Hero | Conditions, populations et règles | Configuration ≠ droit vérifié ni catalogue livré |
| Planning et temps | Skello, UKG | Alertes et ventilation avant paie | Qualité des pointages, exceptions et export |
| Grilles et progression | Personio, Workday | Niveaux et échelons | Corrections rétroactives et validation |
| Paie spécialisée | Penta, Sage SA | Règles et reporting par secteur | Périmètre exact, intégration, juridiction |

## Ce que cela suggère pour ENCHECK

1. **Catalogue de couverture transparent par clause**, et non simple étiquette « convention prise en charge » : source, période, population, état de vérification, automate / manuel / non couvert, responsable et date de révision.
2. **Choix assisté, jamais déduit automatiquement** du seul secteur ou du nom : texte potentiellement pertinent, preuves et incertitudes, décision humaine traçable ; plusieurs textes ou périodes possibles.
3. **Grilles et classifications datées**, avec correspondance explicable entre poste, catégorie et salarié ; ne pas modifier les salaires ou les catégories historiques automatiquement.
4. **Règles et données séparées** : dates de connaissance et d'effet, avenants, hiérarchie par matière à vérifier localement, non-cumul et absence d'information explicites. Pas de règle universelle « toujours prendre le plus élevé ».
5. **Bac à sable et tests de référence** : simulation explicable, jeux de cas, visualisation avant/après, paies parallèles et validation juridique avant toute activation distincte ; version et hypothèses figées.
6. **Temps avant paie** : alerte liée aux faits réels et sources disponibles ; ne pas transformer un total mensuel en heures datées ou en montants inventés. Export ou paie uniquement après décision séparée.
7. **Gouvernance à deux niveaux** : bibliothèque publique et dossier privé d'entreprise ; rédaction, validation indépendante, historique, droit d'accès et plan de retour arrière. Mise à jour rétroactive = proposition traçable, jamais réécriture silencieuse des bulletins.
8. **Différenciation Bénin / Afrique** : preuves et incertitudes visibles, pièces privées, mode d'accompagnement et couverture locale réellement documentée, sans promettre exhaustivité ou conformité automatique. Un catalogue crédible vaut mieux qu'un chiffre non vérifié.

## Questions à poser aux éditeurs lors d'une démonstration

- Montrer une convention précise, ses clauses automatisées et exclues, la source et les avenants, ainsi que l'historique des mises à jour.
- Qui choisit l'accord et la classification, qui maintient les règles, qui assume les erreurs, et quelles garanties contractuelles s'appliquent ?
- Comment gérer deux textes, un changement en cours de mois, un avenant rétroactif, une absence de pièce et une dérogation documentée ?
- Montrer le test avant/après, l'explication d'une ligne, les logs, les droits multi-entreprises et la non-altération des bulletins déjà clos.
- Quel coût pour une convention spécifique, une mise à jour ou une reprise ; quelles limites de pays, version, abonnement et intégration ?

## Suite et limites

Cette recherche n'est ni un audit produit, ni une enquête exhaustive sur l'Asie, l'Amérique ou l'Afrique. Aucun prix, couverture béninoise effective ou comportement réel n'est confirmé sans démonstration et contrat. Les maquettes de dossier, vérification et simulation ont été validées ; les parcours classification et ajout de pièce restent à valider avant leur frontend. Le stockage reste à concevoir et tester avant déploiement ; aucun effet sur la paie n'est autorisé par ce benchmark. La date du JO AMO et les avenants non retrouvés restent non confirmés.
