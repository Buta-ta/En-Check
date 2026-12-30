# Bénin — inventaire de 42 entrées numériques et parcours pilote RH

Photographie statique du dépôt à `e68da08bd8e2e5ed1d8de4d644c483e4fe623460`, issue de `reglesNumeriques(OBLIGATIONS_BJ)` dans `src/lib/socleVersionne.js`. Les 42 éléments sont **42 entrées numériques du code**, ni 42 règles juridiques indépendantes, ni toutes les obligations béninoises, ni 42 validations. Les règles non numériques et les conditions incorporées aux objets ou avertissements ne figurent pas toutes dans l'aplatissement. Cet inventaire n'est pas une instruction d'import. La fiche évolue sous la responsabilité de l'autre chantier.

## Comment lire les états

- **Extrait** : clé, valeur, unité et article écrits dans la fiche ; ce sont des données observées, pas des droits automatiquement applicables. La colonne « Références de l'obligation » reprend les clés de source de l'obligation, **sans affirmer que chacune fonde chaque ligne**. Les références complètes et les niveaux de preuve *déclarés dans la fiche* figurent plus bas ; ces niveaux ne sont pas une vérification indépendante de chaque article.
- **D1 à D4** : rapprochements documentaires limités, décrits après le tableau. Pour toutes les autres lignes, texte exact, conditions, portée, actualité, modifications et correspondance valeur/source **restent à contrôler individuellement**. Même pour D1 à D4, aucune applicabilité ni validation juridique actuelle n'est déduite.
- **C** signale que l'obligation mentionne `cct_2005`, ou que la ligne cite la CCT : recouvrement conventionnel à examiner, pas preuve d'applicabilité ou d'effet sur chaque ligne. **A** signale l'arrêté 469 cité dans la ligne mais absent des sources de son obligation. D'autres accords ou conventions de branche ne sont pas exclus : inventaire incomplet.
- La nature LOI associée à une obligation dans la fiche ne reclasse pas en loi un article conventionnel ; un nombre n'est pas une catégorie juridique. Les faits et choix déclarés par l'entreprise ou concernant un salarié restent distincts des textes.

## Les 42 entrées observées

| N° | Domaine / clé | Valeur et unité dans la fiche | Article cité dans la ligne | Références de l'obligation | Signal |
|---:|---|---|---|---|---|
| 1 | `contrat_travail / essai_occasionnel_saisonnier` | 15 jours | CCT 2005, art. 9 | `loi_2017_05`, `cct_2005` | C, D1 |
| 2 | `contrat_travail / essai_execution` | 1 mois | CCT 2005, art. 9 | `loi_2017_05`, `cct_2005` | C, D1 |
| 3 | `contrat_travail / essai_maitrise_cadre` | 3 mois | CCT 2005, art. 9 | `loi_2017_05`, `cct_2005` | C, D1 |
| 4 | `contrat_travail / temps_partiel_seuil` | 0.2 fraction de la durée légale, AU MOINS | loi 2017-05, art. 14 | `loi_2017_05`, `cct_2005` | C, D2 |
| 5 | `contrat_travail / heures_complementaires_plafond` | 0.1 fraction de la durée contractuelle, AU PLUS | arrêté 469 du 31/12/2004, art. 5 | `loi_2017_05`, `cct_2005` | C, A |
| 6 | `contrat_travail / modification_delai_reflexion` | 8 jours francs | loi 2017-05, art. 24 | `loi_2017_05`, `cct_2005` | C, D3 |
| 7 | `jeunes_travailleurs / repos_minimum` | 12 heures | art. 155 | `code_travail` | À contrôler |
| 8 | `femmes_enceintes / conges_maternite_avant` | 6 semaines | art. 170 | `code_travail`, `arrete_travaux_interdits_2021` | À contrôler |
| 9 | `femmes_enceintes / conges_maternite_apres` | 8 semaines | art. 170 | `code_travail`, `arrete_travaux_interdits_2021` | À contrôler |
| 10 | `femmes_enceintes / conges_maternite_total` | 14 semaines | art. 170 | `code_travail`, `arrete_travaux_interdits_2021` | À contrôler |
| 11 | `femmes_enceintes / conge_prenatal_si_accouchement_tardif` | 8 semaines après l’accouchement | art. 170 | `code_travail`, `arrete_travaux_interdits_2021` | À contrôler |
| 12 | `femmes_enceintes / prorogation` | 4 semaines | art. 170 | `code_travail`, `arrete_travaux_interdits_2021` | À contrôler |
| 13 | `femmes_enceintes / delai_justification_grossesse` | 15 jours | art. 171 | `code_travail`, `arrete_travaux_interdits_2021` | À contrôler |
| 14 | `femmes_enceintes / dommages_interets_minimum` | 12 mois de salaire, au minimum | art. 172 | `code_travail`, `arrete_travaux_interdits_2021` | À contrôler |
| 15 | `femmes_enceintes / allaitement_duree` | 1 heure par journée de travail, au maximum | art. 173 | `code_travail`, `arrete_travaux_interdits_2021` | À contrôler |
| 16 | `femmes_enceintes / allaitement_periode` | 15 mois à compter de la reprise du travail | art. 173 | `code_travail`, `arrete_travaux_interdits_2021` | À contrôler |
| 17 | `rupture_contrat / indemnite_irregulier_forme` | 2 mois de salaire brut, au maximum | loi 2017-05, art. 29 | `loi_2017_05` | D4 |
| 18 | `rupture_contrat / delai_de_reflexion_modification` | 8 jours francs | loi 2017-05, art. 24 | `loi_2017_05` | D3 |
| 19 | `representation_syndicale / seuil_representativite` | 20 % des suffrages exprimés | décret 2020-454, art. 5 | `decret_2020_454_syndicats` | À contrôler |
| 20 | `temps_travail / duree_hebdomadaire` | 40 heures | art. 142 | `code_travail`, `decret_98_368` | À contrôler |
| 21 | `temps_travail / duree_annuelle_agricole` | 2400 heures | art. 143 | `code_travail`, `decret_98_368` | À contrôler |
| 22 | `temps_travail / plafond_journalier` | 12 heures | art. 146 | `code_travail`, `decret_98_368` | À contrôler |
| 23 | `temps_travail / plafond_hebdomadaire` | 60 heures | art. 146 | `code_travail`, `decret_98_368` | À contrôler |
| 24 | `temps_travail / repos_hebdomadaire` | 24 heures | art. 156 | `code_travail`, `decret_98_368` | À contrôler |
| 25 | `heures_supplementaires / contingent_annuel` | 240 heures par année civile et par salarié | art. 145 | `code_travail`, `cct_2005` | C |
| 26 | `heures_supplementaires / majoration_41_48` | 12 pour cent minimum | art. 147 | `code_travail`, `cct_2005` | C |
| 27 | `heures_supplementaires / majoration_au_dela_48` | 35 pour cent minimum | art. 147 | `code_travail`, `cct_2005` | C |
| 28 | `heures_supplementaires / majoration_dimanche_ferie_jour` | 50 pour cent minimum | art. 147 | `code_travail`, `cct_2005` | C |
| 29 | `heures_supplementaires / majoration_nuit_semaine` | 50 pour cent minimum | art. 147 | `code_travail`, `cct_2005` | C |
| 30 | `heures_supplementaires / majoration_nuit_dimanche_ferie` | 100 pour cent minimum | art. 147 | `code_travail`, `cct_2005` | C |
| 31 | `travail_nuit / repos_quotidien_jeunes` | 12 heures consécutives | art. 155 | `code_travail` | À contrôler |
| 32 | `conges / acquisition_mensuelle` | 2 jours ouvrables | art. 158 | `code_travail`, `cct_2005` | C |
| 33 | `conges / acquisition_annuelle` | 24 jours ouvrables pour 12 mois | art. 158 | `code_travail`, `cct_2005` | C |
| 34 | `conges / periode_reference` | 1 an de service effectif | art. 160 | `code_travail`, `cct_2005` | C |
| 35 | `conges / plafond_total` | 30 jours ouvrables pour 12 mois | art. 158 | `code_travail`, `cct_2005` | C |
| 36 | `conges / prise_effective` | 12 mois suivant la période de référence | art. 161 | `code_travail`, `cct_2005` | C |
| 37 | `conges / fractionnement_repos_minimum` | 14 jours consécutifs | art. 162 | `code_travail`, `cct_2005` | C |
| 38 | `conges / prescription` | 3 ans | art. 163 | `code_travail`, `cct_2005` | C |
| 39 | `paiement_salaire / periodicite_mensuelle` | 1 mois | art. 221 | `code_travail` | À contrôler |
| 40 | `paiement_salaire / periodicite_horaire` | 15 jours | art. 221 | `code_travail` | À contrôler |
| 41 | `paiement_salaire / delai_apres_fin_de_mois` | 8 jours | art. 222 | `code_travail` | À contrôler |
| 42 | `paiement_salaire / acompte_sur_demande` | 50 pour cent de la quotité mensuelle de base | art. 221 | `code_travail` | À contrôler |

## Contrôles ponctuels effectivement réalisés

- **D1 — trois périodes d'essai.** L'[article 9 de la transcription de la CCT](https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/) indique 15 jours, un mois et trois mois selon les catégories, et distingue notamment CDD et CDI pour le renouvellement. Il s'agit d'une **disposition conventionnelle**, pas d'une loi du seul fait que l'obligation parente est étiquetée LOI. La source de la fiche `cct_2005` est une notice NATLEX avec lecture déclarée partielle sur les articles 50, 63 et 66 : cela ne prouve pas la lecture de l'article 9 dans ce support. La transcription est une autre source ; copie signée, version, champ et articulation avec la loi de 2017 restent à vérifier.
- **D2 — seuil temps partiel.** L'[article 14 de la loi 2017-05, PDF de l'Assemblée](https://www.documentation-anbenin.org/files/original/212/Loi_N_2017-05_du_29_aout_2017.pdf) mentionne une durée inférieure d'un cinquième au moins à la durée **légale ou conventionnelle**. L'unité aplatie ne mentionne que « légale » : conserver cette différence pour revue, sans modifier la fiche.
- **D3 — délai de réflexion.** L'article 24 du même PDF mentionne huit jours francs après notification écrite. Deux clés de domaines différents citent cette disposition : vérifier s'il s'agit du même événement métier avant tout rapprochement ou dédoublonnage ; les conséquences et cas particuliers restent à examiner.
- **D4 — licenciement irrégulier en la forme.** L'article 29 du même PDF mentionne un montant qui ne peut excéder deux mois de salaire brut, avec condition d'un an de travail effectif. La fiche indique bien un maximum et porte la condition séparément ; ne pas faire du nombre 2 un minimum ni omettre la condition. Validation de version et de portée toujours nécessaire.
- **A — heures complémentaires.** La [notice NATLEX de l'arrêté 469](https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=78901) identifie l'arrêté mais ne reproduit pas ici l'article 5. La fiche indique une reproduction de cet article par un autre document ; elle est à vérifier directement. Le premier identifiant de source choisi par l'aplatissement est `loi_2017_05` alors que la ligne cite l'arrêté : ce rattachement automatique ne suffit pas à prouver la valeur.

## Sources référencées dans ces obligations

La preuve ci-dessous est **celle déclarée par la fiche**, au niveau de la source et non une validation de chaque règle. Les liens peuvent être des notices, des copies ou des répertoires ; leur version ou leur actualité nécessite vérification.

- `loi_2017_05` : LOI, preuve déclarée `LU` ; Loi n° 2017-05 du 29 août 2017 fixant les conditions et la procédure d'embauche, de placement de la main-d'œuvre et de résiliation du contrat de travail en République du Bénin — [support indiqué](https://www.documentation-anbenin.org/files/original/212/Loi_N_2017-05_du_29_aout_2017.pdf).
- `cct_2005` : CONVENTION, preuve déclarée `LU_PARTIELLEMENT` ; Convention collective générale du travail du 30 décembre 2005 (privé et para-public) — [support indiqué](https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=73371).
- `code_travail` : LOI, preuve déclarée `LU` ; Loi n° 98-004 du 27 janvier 1998 portant Code du travail en République du Bénin — [support indiqué](https://anssfd.bj/wp-content/uploads/2023/12/Benin-Code-du-travail.pdf).
- `arrete_travaux_interdits_2021` : ARRETE, preuve déclarée `LU` ; Arrêté interministériel n° 2021-096/MPMEPE/MTFP/MS/DC/SGM/DGT/DSSMST/DPEE/SA/012 SGG21 du 26 août 2021 fixant la nature des travaux et les catégories d'entreprises interdites aux femmes enceintes, aux femmes allaitantes et aux jeunes gens et l'âge limite auquel s'applique l'interdiction — [support indiqué](https://finances.bj/wp-content/uploads/2021/09/Arrete-interministeriel-fixant-la-nature-des-travaux-interdites-aux-femmes-1.pdf).
- `decret_2020_454_syndicats` : DECRET, preuve déclarée `LU` ; Décret n° 2020-454 du 23 septembre 2020 portant différentes formes d'organisations syndicales de travailleurs et critères de leur représentativité en République du Bénin — [support indiqué](https://drive.google.com/drive/folders/1SI_yFQICvyZ2SH-THEuhKoH-7ycYFOlo).
- `decret_98_368` : DECRET, preuve déclarée `LU` ; Décret n° 98-368 du 4 septembre 1998 fixant les heures d'équivalence dans les entreprises régies par le Code du travail — [support indiqué](https://sgg.gouv.bj/doc/decret-1998-368/).
- `arrete_temps_partiel_2004` : source distincte présente dans la fiche, citée par la ligne A mais non listée dans les sources de son obligation ; preuve déclarée `RESUME_SEULEMENT`.

## Parcours pilote proposé : « Dois-je majorer ces heures ? »

**Situation fictive de conception** : entreprise privée au Bénin, salariée à temps plein, semaine de lundi à dimanche, travail déclaré en journée. L'employeur indique avoir compté 44 heures de travail effectif et déclare une convention ; le texte exact, son champ et sa version pour la période ne sont pas encore validés. Ces données sont des hypothèses : le résultat ci-dessous n'est ni un bulletin ni une conclusion de conformité.

| Ce que voit l'employeur | Origine à préserver | Contenu et état à cette étape |
|---|---|---|
| Cadre légal | Loi nationale, texte et article exacts, version et statut | L'[article 39 de la loi 2017-05](https://www.documentation-anbenin.org/files/original/212/Loi_N_2017-05_du_29_aout_2017.pdf) consulté mentionne 40 h par semaine et 8 h quotidiennes, avec dérogations mentionnées. La fiche cite aussi le code du travail, notamment art. 142, 145 et 147 : version, articulation, exceptions et portée doivent être revérifiées avant affichage opérationnel. Ne pas transformer automatiquement le dépassement journalier en majoration. |
| Convention déclarée | Choix de profil de l'entreprise, texte conventionnel identifié, version, champ et période séparés | L'[art. 66 de la transcription de la CCT 2005](https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/) mentionne un décompte hebdomadaire, des majorations et un diviseur. C'est une transcription conventionnelle, distincte de la loi ; la copie signée, les avenants, l'applicabilité et l'articulation avec d'autres accords ne sont pas démontrés. Un modèle personnalisé emprunté n'est pas une convention attribuée. |
| Situation déclarée | Faits et choix saisis par l'employeur, origine et période | Dates et heures par jour, pauses et travail effectif, horaires de nuit, jours fériés/dimanches, durée contractuelle, temps partiel et équivalences éventuelles, établissement/activité, période et devise, catégorie et assiette si montant envisagé. Signaler les inconnues sans les remplacer par zéro. Ne pas demander plus de données personnelles que nécessaire. |
| Ce qui est calculé | Opération et données d'entrée, jamais rangées comme loi ou convention | Si les faits sont complets et les hypothèses explicites, on peut présenter une somme arithmétique des heures déclarées. Un écart par rapport à un seuil choisi n'est pas automatiquement une heure majorable ; aucun montant dû ni règle appliquée tant que champ, base et modalités ne sont pas établis. L'outil actuel de comparaison de montants ne compare que deux saisies manuelles et n'est pas ce parcours. |
| Ce qui bloque ou reste à vérifier | État et raison exacts, provenance et version | Source introuvable, objet socle absent, droits refusés, réseau en échec, source non lue, périmètre inconnu, divergence de versions, période chevauchante ou champ manquant : états distincts ; aucun ne signifie « aucune règle ». Pas de repli présenté comme validation. |

### Contrat de sortie à convenir, pas encore une API

Pour chaque élément, conserver séparément : `categorie` (loi, règlement, convention, déclaration d'entreprise, fait de situation, hypothèse ou calcul), référence et support exacts, article, version, dates et champ lorsqu'ils sont connus, état de preuve et origine de cet état. Une déclaration n'est pas une source juridique ; une simulation indique ses entrées et calculs. Pour un même sujet, présenter les couches côte à côte sans les fusionner, ne pas résoudre un conflit au seul taux le plus élevé. Toute persistance d'un instantané, son contrôle d'accès et sa durée de conservation exigent une conception distincte.

Les états minimaux à préserver : **connu et vérifié pour la portée indiquée**, **déclaré/non vérifié**, **non renseigné**, **non trouvé dans l'inventaire** (sans conclure à une absence juridique), **erreur de lecture**, **accès refusé**, **désaccord** et **non applicable confirmé avec motif**. Une lecture ancienne ou une notice bibliographique ne suffit pas à établir l'actualité d'un texte ; le statut juridiquement valide est à vérifier séparément.

### Critères de recette proposés

1. Les couches loi, convention, faits et incertitudes restent visibles et distinctes ; chaque lien cite le support réel, et un article conventionnel n'est pas affiché comme loi. La convention retenue est déclarative, pas appliquée automatiquement.
2. À partir des données de l'exemple, afficher la somme de 44 h **uniquement si l'employeur confirme le détail**, sans inventer pauses, majorations, assiette ou montant. Si l'une de ces données change, invalider tout résultat dépendant. Pas de conservation ni écriture paie dans ce pilote.
3. Une source ou lecture indisponible, une version inconnue, une convention sans champ confirmé, une semaine coupée, du temps partiel ou une équivalence non renseignée produisent un état à examiner, pas une conclusion ni un taux de repli présenté comme une règle validée.
4. Contrôler séparément : journée > 8 h mais total hebdomadaire ≤ 40 h ; nuit et dimanche/jour férié ; temps partiel et heures complémentaires ; équivalence ; semaine à cheval sur deux mois ; contingent et présence partielle dans l'année. Pas de combinaison automatique des majorations sans source et interprétation validées.
5. Vérifier droits, changement d'entreprise, session et MFA, absence d'écriture vers les bulletins ; tests unitaires locaux puis environnement isolé pour RLS, migrations et parcours intégré. **Aucune migration de production sans validation préalable.**

### Points techniques et partage du travail

- `reglesNumeriques` extrait la première source de l'obligation comme `sourceId`, même quand l'article de la ligne renvoie à une autre source. Il importe aussi uniquement des nombres et omet des conditions ; voir D1, D2, D4 et A. Ne pas l'utiliser comme conversion juridique automatique.
- `baremeDuSocle` appelle `encheck_socle_lignes` puis lit les sources et peut produire un repli de fiche sur erreur ; `decompteHebdomadaire` contient aussi des valeurs de repli. Cela décrit certains chemins et pas tous les parcours. La future vue informative doit distinguer ces origines et erreurs au lieu de les qualifier silencieusement de loi vérifiée.
- Chantier fiche pays : propriété des sources communes, fiches, socle et de leurs corrections. Chantier conventions : versions conventionnelles, profils et documents déclarés, sources et simulations isolées. Identifier ensemble les clés et états de lecture ; signaler les désaccords, ne pas corriger les fichiers partagés silencieusement. La coordination effective et l'attribution des décisions restent à organiser avec l'autre IA.
