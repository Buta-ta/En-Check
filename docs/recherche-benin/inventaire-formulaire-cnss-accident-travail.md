# Déclaration CNSS d'accident du travail — inventaire et réutilisation

Analyse du modèle 100 communiqué par le responsable du projet : [formulaire CNSS recto et verso](https://cnss.bj/wp-content/uploads/2019/11/AT_d%C3%A9claration_AT.pdf). Il s'agit de la déclaration officielle identifiée par le responsable, hébergée sur le site CNSS. Lecture du support et du code du dépôt, sans consulter les données réelles d'une entreprise ni modifier la production. La disponibilité d'un champ dans une fiche ne signifie pas qu'il est rempli, exact, accessible au rôle, ni qu'il correspond à la situation à la date de l'accident. Aucun formulaire n'est généré ou envoyé par cette analyse.

## Légende

- **Réutilisable à vérifier** : champ repéré dans le code d'une fiche ; à charger avec les droits requis et à confirmer pour la déclaration.
- **Suggestion à confirmer** : donnée existante ou calcul possible, mais équivalence, date ou complétude non établies.
- **À renseigner** : pas de champ correspondant identifié dans la modale accident ni de réutilisation sûre établie dans les fiches examinées. Ce n'est pas la preuve que l'information n'existe nulle part dans toute l'application.
- **Déjà saisi** : présent dans la modale accident, mais peut être vide ou insuffisant pour la rubrique CNSS.

## Employeur et établissement

| Rubrique du modèle 100 | Inventaire du code | Traitement proposé |
| --- | --- | --- |
| Nom, prénoms ou raison sociale | `enterprises.name` dans `src/components/FicheEmployeurModal.jsx`. | Réutilisable à vérifier, sans demander une nouvelle saisie si correct. |
| Profession | `enterprises.sector` indique un secteur. | Suggestion à confirmer : activité/secteur n'est pas forcément la profession à déclarer. |
| Adresse et numéro de téléphone | Fiche employeur : `adresse_postale`, `ville`, `code_postal`, `telephone` ; l'autre écran entreprise utilise aussi `address`, `phone` (`src/pages/Entreprises.jsx`). | Suggestion à confirmer : examiner le rôle des deux jeux de champs et leurs conflits, ne pas supposer que l'adresse postale est l'adresse voulue. |
| N° d'immatriculation de l'établissement | Fiche employeur `cnps_employeur` ; champ historique `cnss_employer_number` ; rapprochement déjà traité dans `FicheEmployeurModal.jsx` et `DeclarationSociale.jsx`. | Réutilisable seulement après vérification de l'identité de l'établissement et des éventuelles divergences entre numéros ; conserver les zéros. Ne pas confondre avec le numéro du salarié. |
| Chantier ou succursale d'attache de la victime | Fiche salarié : `lieu_travail` ; rattachements/sites à examiner. | Suggestion à confirmer : un lieu de travail n'est pas nécessairement un chantier ou une succursale d'attache. |
| Nombre approximatif de salariés de l'établissement au moment de l'accident | Fiche employeur `nombre_employes` ; le registre peut charger les salariés. | Suggestion à confirmer : effectif actuel ou nombre de fiches ≠ effectif historique de l'établissement à la date de l'accident. Saisie humaine si non établi. |
| Zone « réservé à la Caisse » | Rubrique réservée sur le PDF. | Ne pas préremplir comme donnée de l'employeur. |

## Victime

| Rubrique du modèle 100 | Inventaire du code | Traitement proposé |
| --- | --- | --- |
| Nom et prénoms | `employees.last_name`, `first_name`, déjà utilisés pour choisir la personne dans `AccidentsTravail.jsx`. | Réutilisable à vérifier. |
| Nom de jeune fille, s'il y a lieu | Pas de champ correspondant identifié dans `FicheEmployeModal.jsx`. | À renseigner si pertinent, avec possibilité « non concerné » distincte d'inconnu. |
| Adresse | La migration `20261219100000_champs_legaux_benin_employes.sql` prévoit `employees.adresse_postale` ; aucun champ de saisie correspondant n'a été repéré dans la fiche salarié examinée. `distance_travail` n'est pas une adresse. La présence et l'accessibilité réelles de la colonne restent à vérifier. | Suggestion éventuelle après lecture autorisée ; confirmer que l'adresse est pertinente pour la déclaration et sa date. Ne pas conclure qu'elle est vide si la lecture est impossible. |
| Pays d'origine | `nationality` dans la fiche. | Suggestion seulement : nationalité et pays d'origine ne sont pas nécessairement identiques ; faire confirmer. |
| Date de naissance | `date_of_birth`. | Réutilisable à vérifier ; le statut éventuel de vérification peut aider sans présumer que toutes les dates sont certifiées. |
| Sexe | `gender` dans la fiche. | Suggestion à confirmer : ne pas supposer automatiquement l'équivalence avec la rubrique « sexe » du formulaire. |
| Date d'embauche | `hire_date`. | Réutilisable à vérifier, y compris validité pour le contrat et l'entreprise au moment des faits. |
| Ancienneté dans la profession | Historique professionnel `historique_pro` dans la fiche ; date d'embauche. | À établir : la durée dans la profession n'est pas automatiquement l'ancienneté dans l'entreprise ; l'historique peut être incomplet. |
| Profession | `position` dans la fiche. | Suggestion à confirmer : poste et profession peuvent différer, notamment à la date de l'accident. |
| Qualification professionnelle | `classification`, `professional_category`, `echelon` ; le verso propose ses propres catégories. | Suggestion à confirmer, sans correspondance automatique supposée entre nomenclatures. |

## Accident, témoins et suites

| Rubrique du modèle 100 | Inventaire du code | Traitement proposé |
| --- | --- | --- |
| Date, jour de la semaine et heure | `survenu_le`, déjà saisi. | Réutiliser la date et proposer le jour calculé après clarification du fuseau et contrôle humain. |
| Heures depuis la prise de travail ; horaires de la victime ce jour-là | Plannings et pointages existent dans l'application ; pas de reprise dans `AccidentsTravail.jsx`. | Suggestion conditionnelle seulement : identifier les horaires et pointages applicables, pauses, exceptions, fuseau et qualité des données. Ne pas déduire une prise de travail certaine d'un planning théorique. |
| Lieu précis de l'accident | Fiche salarié `lieu_travail` ; pas de champ dédié dans la modale. | À renseigner/confirmer : lieu habituel ≠ lieu de l'accident ou trajet. |
| Nature du travail au moment de l'accident | Pas de champ dédié repéré dans la modale. `position` décrit le poste. | À renseigner ; le poste n'établit pas l'activité exacte. |
| Nature et siège des lésions, côté droit/gauche | Modale : `nature` libre, libellée « Nature de l'accident » ; pas de siège ou côté. | Nature à confirmer, sans assimiler automatiquement événement et lésion ; autres éléments à renseigner. Données sensibles : accès limité et conservation à définir. |
| Élément matériel et circonstances | `circonstances` libre ; pas de champ distinct pour l'élément matériel. | Réutiliser le récit comme texte à relire ; élément matériel à préciser. |
| Autres victimes | Pas de champ dédié dans la modale. | À renseigner : oui/non/inconnu. |
| Lieu où la victime a été transportée ; hospitalisation et lieu | `gravite` propose « hospitalisation », sans lieu. | Statut éventuellement suggéré, à confirmer ; lieu à renseigner. Ne pas inférer « non hospitalisé » d'un champ vide. |
| Suite probable : sans arrêt, arrêt supérieur à 24 h, date de l'arrêt, décès immédiat | `gravite` et absences liées avec dates réelles. | Suggestions à confirmer ; les dates calendaires seules ne démontrent pas nécessairement une durée supérieure à 24 heures ni une suite probable. |
| Témoins : nom, prénoms et adresse | `temoins` : champ texte libre. | Reprendre le texte avec confirmation et compléter l'adresse si nécessaire ; ne pas inventer. |
| Rapport police/gendarmerie, par qui | Pas de champ dédié repéré. | À renseigner : oui/non/inconnu, auteur si connu. |
| Tiers responsable : nom, adresse et compagnie d'assurance | Pas de champ dédié repéré. | À renseigner si concerné ; distinguer « non concerné » d'inconnu. |

La date `informe_le` figure dans notre registre et sert au calcul de délai actuel ; ce n'est pas une case identifiée sur le modèle 100. Les dates de démarches vers l'inspection et la CNSS servent au suivi interne ; leur saisie ne transmet rien et ne prouve pas l'envoi.

## Salaire de référence et signature

| Rubrique du modèle 100 | Inventaire du code | Traitement proposé |
| --- | --- | --- |
| Cadre A : salaire principal, périodes, dates de paie, montants bruts, avantages en nature et frais professionnels | La fiche salarié comporte notamment `salaire_base`, `salary_type`, `hourly_rate`, `daily_rate`, `primes_avantages` ; le service de paie et les bulletins portent d'autres données. | Pistes à rapprocher des paies effectivement échues et de leur période. Un salaire actuel ou un bulletin calculé n'est pas automatiquement une paie effectivement versée. Vérifier accès, historique, complétude et correspondance de chaque colonne avant préremplissage. |
| Cadre B : rappels, indemnités, primes et gratifications à paiement différé, dates et périodes | Des éléments et bulletins existent dans le module paie. | À documenter par des sources correspondant aux versements effectifs ; ne pas déduire un paiement d'une simple configuration ou d'une ligne calculée. |
| Maintien de tout ou partie du salaire | Pas de champ dédié repéré dans la modale accident. | À renseigner ou confirmer sur justificatifs, sans déduire automatiquement d'une absence. |
| Nom et qualité du signataire, lieu, date, signature et cachet | Non demandés par la modale accident. | À renseigner/vérifier par la personne habilitée ; ne pas fabriquer signature ou cachet. |

## Informations et textes figurant dans le PDF

Les citations ci-dessous décrivent le contenu du support consulté. Le rapprochement avec les textes actuels, leur portée et la procédure opérationnelle sont à examiner avec les responsables compétents ; le formulaire cite une ordonnance sans que cette analyse identifie et vérifie sa version en vigueur.

- Recto : « L'employeur conserve le 3°volet, envoie les 2 premiers exemplaires par lettre recommandée avec accusée de réception au plus tard 48 heures; après l'accident » à la Caisse. Le PDF indique aussi l'adresse et des numéros de téléphone. La procédure effectivement utilisée sur le terrain, notamment dépôt ou autres canaux acceptés, reste à recueillir auprès du responsable et de la CNSS sans la déduire du support seul.
- Verso, intitulé « ARTICLE 169 DE L'ORDONNANCE SUR LES ACCIDENTS DE TRAVAIL » : « Sont punis d'une amende de six mille à trente-six mille francs (6.000 à 36.000 francs) les employeurs ou leurs préposés qui ont contrevenu aux dispositions de l'article 22 de l'ordonnance, ou qui n'auront pas respecté les délais prévus. En cas de récidive, l'amende sera de trente-six mille à cent cinquante mille (36.000 à 150.000 francs). » Il s'agit d'une citation du formulaire, **pas d'une affirmation que ces montants ou cette ordonnance s'appliquent actuellement**.
- Verso, renseignements relatifs au salaire de référence : les cadres A et B distinguent salaire principal et rappels/indemnités/primes/gratifications à paiement différé. Pour A, le PDF décrit notamment la dernière paie échue pour un salaire mensuel, les deux dernières pour une paie par quinzaine ou deux semaines, les quatre dernières pour une paie hebdomadaire, et des périodes plus longues dans certains autres cas. Le texte du support et sa pertinence actuelle doivent être vérifiés avant toute automatisation.
- Le verso précise que les listes sont données « à titre d'information » et n'excluent pas des précisions complémentaires. Ne pas traiter ces listes comme exhaustives.
- La [version 2007 du Code de sécurité sociale hébergée par la CNSS](https://cnss.bj/wp-content/uploads/2019/11/Benin-Code-securite-sociale-2003-MAJ-2007.pdf), art. 57, prévoit quant à elle 48 heures dès que l'employeur est informé et une déclaration simultanée à l'inspection et à la Caisse ; art. 59 renvoie à un arrêté pour la forme et les modalités. Le recto du modèle mentionne « après l'accident ». L'articulation, les éventuelles modifications et la procédure actuelle nécessitent une validation juridique et opérationnelle ; aucun arbitrage automatique n'est proposé.

## Service public : extrait communiqué par le responsable

Le responsable a communiqué un extrait de la page [Enregistrement d'accident de travail](https://service-public.bj/public/services/service/PS00617). La consultation directe de cette page par l'assistant a renvoyé une erreur HTTP 500 : les points suivants reproduisent donc **l'extrait fourni par le responsable**, et non une lecture indépendante de la page.

L'extrait indique que le service consiste à déclarer à la CNSS l'accident survenu par le fait ou à l'occasion du travail, qu'il est obligatoire, et que l'enregistrement est fait « séance tenante ». Il mentionne la loi n° 98-019 du 21 mars 2003 modifiée et l'article 139 au sujet d'éventuelles sanctions pour enregistrement tardif ; la CNSS est l'institution compétente et le ministère du Travail et de la Fonction publique l'institution en charge. Sous « Qui peut faire la demande ? », l'extrait indique « Tout travailleur béninois ». Il donne pour le siège 390, avenue Jean-Paul II, Cotonou ; 01 BP 374 Cadjèhoun - Cotonou ; du lundi au vendredi, 8 h–12 h 30 et 14 h–17 h 30.

Pour le produit, distinguer l'**enregistrement du dossier par la CNSS**, décrit comme réalisé séance tenante, du délai de déclaration par l'employeur : l'extrait ne suffit pas à établir que ces deux délais sont identiques. Ne pas interpréter « tout travailleur béninois » comme une exclusion automatique d'autres personnes ou comme une dispense pour l'employeur. Les coordonnées et horaires sont issus de l'extrait transmis et doivent être présentés comme tels, sans déduire que chaque dépôt s'effectue nécessairement au siège. Ils ne prouvent pas qu'un envoi ou un rendez-vous a eu lieu.

## Mécanisme intelligent proposé — à construire après revue

1. Charger uniquement les données accessibles pour l'entreprise, le salarié et l'accident concernés ; afficher la provenance et les informations déjà connues pour éviter la double saisie.
2. Préremplir les correspondances directes disponibles ; distinguer clairement les suggestions à confirmer, les champs absents/inconnus et les cas non concernés. Une erreur d'accès n'est pas une donnée absente.
3. Privilégier les données pertinentes à la date de l'accident ; ne pas inventer de valeur historique à partir de l'état actuel. Permettre correction pour la déclaration sans écraser silencieusement les fiches sources.
4. Demander les seuls compléments nécessaires, conserver une revue humaine avant toute production et montrer ce qui manque. Les rubriques sensibles, notamment lésions et paie, exigent habilitation, minimisation et traçabilité.
5. Prévoir un brouillon relu, puis un éventuel document selon le modèle et le canal confirmés avec le responsable ; ne pas annoncer un envoi ou une preuve de déclaration tant qu'aucun mécanisme réel ne les fournit. Aucune activation, migration, import ou déploiement n'est autorisé par ce document.

## Points de terrain à préciser avec le responsable

- En pratique, comment les employeurs remettent-ils aujourd'hui le modèle à la CNSS et à l'inspection ? Quels accusés ou pièces obtiennent-ils ?
- Quel exemplaire ou format la CNSS attend-elle actuellement, et quelles rubriques peuvent rester non renseignées selon les situations ?
- La déclaration doit-elle être imprimée en reprenant le modèle, préremplir son PDF, ou servir de dossier de préparation à la saisie externe ?
- Quelles personnes doivent pouvoir consulter et corriger les lésions et les données salariales, et quelles pièces l'employeur possède-t-il habituellement au moment de l'accident ?
