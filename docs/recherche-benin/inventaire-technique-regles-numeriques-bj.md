# Inventaire technique des règles numériques — fiche Bénin

> **Statut : inventaire du code, pas validation juridique.** Les catégories d’autorité et niveaux de preuve ci-dessous sont ceux déclarés par la fiche. Ils n’ont pas été revérifiés indépendamment dans les textes au cours de cet audit. La mention « preuve déclarée : LU » ne constitue pas, à elle seule, une confirmation actuelle, exhaustive ou opposable du droit.

## Méthode et portée

- Source d’extraction : `fichePays('BJ').obligations`, aplatie par `reglesNumeriques()` dans `src/lib/socleVersionne.js`.
- Résultat reproduit localement : **42 règles numériques**, **42 clés domaine/règle distinctes**, réparties dans 10 domaines.
- Les règles non numériques, les limites formulées dans `non_fixe_par_la_loi`, les conditions de champ, les exceptions et les situations individuelles ne sont pas représentées par ce tableau.
- Chaque ligne hérite de l’autorité et de l’état de son obligation parente. La fiche donne parfois plusieurs sources à une obligation; cette liste ne signifie pas que leurs effets sont interchangeables.
- La base connectée ne contient pas les tables/fonctions du socle : aucune de ces lignes n’est présentée ici comme déjà enregistrée en base.

## Inventaire des 42 lignes extraites

| Domaine | Clé | Libellé de la fiche | Valeur / unité | Article déclaré | Autorité / état de l’obligation parente | Sources déclarées (nature et preuve) |
|---|---|---|---|---|---|---|
| contrat_travail | `essai_occasionnel_saisonnier` | Essai — travailleur occasionnel, saisonnier ou temporaire | 15 jours | CCT 2005, art. 9 | LOI / PLANCHER_LEGAL | `loi_2017_05` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| contrat_travail | `essai_execution` | Essai — agent d’exécution (manœuvre, employé, ouvrier) | 1 mois | CCT 2005, art. 9 | LOI / PLANCHER_LEGAL | `loi_2017_05` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| contrat_travail | `essai_maitrise_cadre` | Essai — agent de maîtrise, cadre et assimilé | 3 mois | CCT 2005, art. 9 | LOI / PLANCHER_LEGAL | `loi_2017_05` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| contrat_travail | `temps_partiel_seuil` | Seuil du temps partiel | 0.2 fraction de la durée légale, AU MOINS | loi 2017-05, art. 14 | LOI / PLANCHER_LEGAL | `loi_2017_05` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| contrat_travail | `heures_complementaires_plafond` | Plafond des heures complémentaires (temps partiel) | 0.1 fraction de la durée contractuelle, AU PLUS | arrêté 469 du 31/12/2004, art. 5 | LOI / PLANCHER_LEGAL | `loi_2017_05` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| contrat_travail | `modification_delai_reflexion` | Délai de réflexion sur une modification du contrat | 8 jours francs | loi 2017-05, art. 24 | LOI / PLANCHER_LEGAL | `loi_2017_05` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| jeunes_travailleurs | `repos_minimum` | Repos quotidien minimum | 12 heures | art. 155 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU) |
| femmes_enceintes | `conges_maternite_avant` | Congé avant la date présumée | 6 semaines | art. 170 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`arrete_travaux_interdits_2021` (ARRETE, preuve déclarée : LU) |
| femmes_enceintes | `conges_maternite_apres` | Congé après l’accouchement | 8 semaines | art. 170 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`arrete_travaux_interdits_2021` (ARRETE, preuve déclarée : LU) |
| femmes_enceintes | `conges_maternite_total` | Durée totale du congé de maternité | 14 semaines | art. 170 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`arrete_travaux_interdits_2021` (ARRETE, preuve déclarée : LU) |
| femmes_enceintes | `conge_prenatal_si_accouchement_tardif` | Reprise après un accouchement tardif | 8 semaines après l’accouchement | art. 170 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`arrete_travaux_interdits_2021` (ARRETE, preuve déclarée : LU) |
| femmes_enceintes | `prorogation` | Prorogation pour maladie constatée | 4 semaines | art. 170 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`arrete_travaux_interdits_2021` (ARRETE, preuve déclarée : LU) |
| femmes_enceintes | `delai_justification_grossesse` | Délai pour justifier de son état | 15 jours | art. 171 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`arrete_travaux_interdits_2021` (ARRETE, preuve déclarée : LU) |
| femmes_enceintes | `dommages_interets_minimum` | Indemnité minimale pour licenciement irrégulier | 12 mois de salaire, au minimum | art. 172 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`arrete_travaux_interdits_2021` (ARRETE, preuve déclarée : LU) |
| femmes_enceintes | `allaitement_duree` | Repos pour allaitement | 1 heure par journée de travail, au maximum | art. 173 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`arrete_travaux_interdits_2021` (ARRETE, preuve déclarée : LU) |
| femmes_enceintes | `allaitement_periode` | Période pendant laquelle l’allaitement est dû | 15 mois à compter de la reprise du travail | art. 173 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`arrete_travaux_interdits_2021` (ARRETE, preuve déclarée : LU) |
| rupture_contrat | `indemnite_irregulier_forme` | Licenciement motivé mais irrégulier en la forme | 2 mois de salaire brut, au maximum | loi 2017-05, art. 29 | LOI / PROUVE | `loi_2017_05` (LOI, preuve déclarée : LU) |
| rupture_contrat | `delai_de_reflexion_modification` | Modification du contrat de travail | 8 jours francs | loi 2017-05, art. 24 | LOI / PROUVE | `loi_2017_05` (LOI, preuve déclarée : LU) |
| representation_syndicale | `seuil_representativite` | Seuil de représentativité | 20 % des suffrages exprimés | décret 2020-454, art. 5 | DECRET / PROUVE | `decret_2020_454_syndicats` (DECRET, preuve déclarée : LU) |
| temps_travail | `duree_hebdomadaire` | Durée légale hebdomadaire | 40 heures | art. 142 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`decret_98_368` (DECRET, preuve déclarée : LU) |
| temps_travail | `duree_annuelle_agricole` | Durée légale annuelle (établissements agricoles) | 2400 heures | art. 143 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`decret_98_368` (DECRET, preuve déclarée : LU) |
| temps_travail | `plafond_journalier` | Durée effective maximale d'une journée | 12 heures | art. 146 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`decret_98_368` (DECRET, preuve déclarée : LU) |
| temps_travail | `plafond_hebdomadaire` | Durée effective maximale sur une semaine | 60 heures | art. 146 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`decret_98_368` (DECRET, preuve déclarée : LU) |
| temps_travail | `repos_hebdomadaire` | Repos hebdomadaire minimum | 24 heures | art. 156 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`decret_98_368` (DECRET, preuve déclarée : LU) |
| heures_supplementaires | `contingent_annuel` | Contingent annuel sans autorisation | 240 heures par année civile et par salarié | art. 145 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| heures_supplementaires | `majoration_41_48` | Majoration de la 41e à la 48e heure (jour) | 12 pour cent minimum | art. 147 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| heures_supplementaires | `majoration_au_dela_48` | Majoration au-delà de la 48e heure (jour) | 35 pour cent minimum | art. 147 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| heures_supplementaires | `majoration_dimanche_ferie_jour` | Majoration dimanche et jour férié (jour) | 50 pour cent minimum | art. 147 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| heures_supplementaires | `majoration_nuit_semaine` | Majoration de nuit en semaine | 50 pour cent minimum | art. 147 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| heures_supplementaires | `majoration_nuit_dimanche_ferie` | Majoration de nuit dimanche et jour férié | 100 pour cent minimum | art. 147 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| travail_nuit | `repos_quotidien_jeunes` | Repos quotidien des moins de 18 ans | 12 heures consécutives | art. 155 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU) |
| conges | `acquisition_mensuelle` | Acquisition par mois de service effectif | 2 jours ouvrables | art. 158 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| conges | `acquisition_annuelle` | Droit annuel de référence | 24 jours ouvrables pour 12 mois | art. 158 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| conges | `periode_reference` | Période de référence avant jouissance | 1 an de service effectif | art. 160 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| conges | `plafond_total` | Plafond du congé exigible | 30 jours ouvrables pour 12 mois | art. 158 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| conges | `prise_effective` | Délai de prise effective | 12 mois suivant la période de référence | art. 161 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| conges | `fractionnement_repos_minimum` | Repos minimal en cas de fractionnement | 14 jours consécutifs | art. 162 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| conges | `prescription` | Prescription du droit au congé | 3 ans | art. 163 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU)<br>`cct_2005` (CONVENTION, preuve déclarée : LU_PARTIELLEMENT) |
| paiement_salaire | `periodicite_mensuelle` | Périodicité maximale de paiement | 1 mois | art. 221 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU) |
| paiement_salaire | `periodicite_horaire` | Périodicité maximale — rémunération à l’heure | 15 jours | art. 221 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU) |
| paiement_salaire | `delai_apres_fin_de_mois` | Délai de paiement après la fin du mois travaillé | 8 jours | art. 222 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU) |
| paiement_salaire | `acompte_sur_demande` | Acompte à la demande du salarié, au bout de quinze jours | 50 pour cent de la quotité mensuelle de base | art. 221 | LOI / PLANCHER_LEGAL | `code_travail` (LOI, preuve déclarée : LU) |

## Référentiel de sources cité par ces lignes

Les URLs sont celles inscrites dans les métadonnées locales; leur disponibilité et contenu actuel n’ont pas été contrôlés par ce livrable. La fiche n’enregistre pas de date de lecture `lu_le` pour ces références.

| Clé source | Nature déclarée | Preuve déclarée | Référence déclarée | URL du code | Date de lecture dans la fiche |
|---|---|---|---|---|---|
| `arrete_travaux_interdits_2021` | ARRETE | LU | Arrêté interministériel n° 2021-096/MPMEPE/MTFP/MS/DC/SGM/DGT/DSSMST/DPEE/SA/012 SGG21 du 26 août 2021 fixant la nature des travaux et les catégories d'entreprises interdites aux femmes enceintes, aux femmes allaitantes et aux jeunes gens et l'âge limite auquel s'applique l'interdiction | [lien](https://finances.bj/wp-content/uploads/2021/09/Arrete-interministeriel-fixant-la-nature-des-travaux-interdites-aux-femmes-1.pdf) | Non renseignée dans la fiche |
| `cct_2005` | CONVENTION | LU_PARTIELLEMENT | Convention collective générale du travail du 30 décembre 2005 (privé et para-public) | [lien](https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=73371) | Non renseignée dans la fiche |
| `code_travail` | LOI | LU | Loi n° 98-004 du 27 janvier 1998 portant Code du travail en République du Bénin | [lien](https://anssfd.bj/wp-content/uploads/2023/12/Benin-Code-du-travail.pdf) | Non renseignée dans la fiche |
| `decret_2020_454_syndicats` | DECRET | LU | Décret n° 2020-454 du 23 septembre 2020 portant différentes formes d'organisations syndicales de travailleurs et critères de leur représentativité en République du Bénin | [lien](https://drive.google.com/drive/folders/1SI_yFQICvyZ2SH-THEuhKoH-7ycYFOlo) | Non renseignée dans la fiche |
| `decret_98_368` | DECRET | LU | Décret n° 98-368 du 4 septembre 1998 fixant les heures d'équivalence dans les entreprises régies par le Code du travail | [lien](https://sgg.gouv.bj/doc/decret-1998-368/) | Non renseignée dans la fiche |
| `loi_2017_05` | LOI | LU | Loi n° 2017-05 du 29 août 2017 fixant les conditions et la procédure d'embauche, de placement de la main-d'œuvre et de résiliation du contrat de travail en République du Bénin | [lien](https://www.documentation-anbenin.org/files/original/212/Loi_N_2017-05_du_29_aout_2017.pdf) | Non renseignée dans la fiche |

## Points de coordination et de prudence

1. **Conventions distinctes.** 19 lignes citent une source de nature `CONVENTION` en plus ou parmi leurs sources déclarées. Il faut examiner leur portée conventionnelle séparément; ne pas les transformer automatiquement en minimum légal général ni choisir une convention pour l’entreprise sans donnée ou décision appropriée.
2. **Sources multiples / stockage.** Le modèle de règle versionnée porte un seul `source_id`, tandis que la fiche peut présenter plusieurs sources. Le choix de la source qui fonde la valeur et le traitement des sources de corroboration doivent être explicités, en coordination avec l’implémentation conventions.
3. **Traçabilité de lecture.** La fiche déclare un niveau `preuve` mais n’a pas de date de lecture par source dans les métadonnées extraites; la fraîcheur présentée par le socle ne peut donc être déduite de ces seules données.
4. **Valeurs non suffisantes pour décider.** Le chiffre seul peut omettre un champ d’application, un seuil, une exception ou une interprétation déjà décrite ailleurs dans l’obligation. Ce tableau est un index, pas un jeu de règles prêt à être appliqué dans un calcul.
5. **Prochaine vérification juridique.** Pour chaque règle candidate, ouvrir le texte officiel cité, vérifier précisément l’article et la version en vigueur, noter la date et la portée de lecture, puis faire relire les cas conventionnels par le chantier correspondant. Jusqu’à ce travail, conserver le statut de la fiche comme déclaration interne à confirmer.

## Parcours pilote proposé : heures supplémentaires (Bénin)

1. **Contexte recueilli** : pays, période, secteur/branche, statut et régime de travail, horaires réels, jour/nuit, dimanche/jour férié, convention collective déclarée par l’entreprise et éléments utiles à son applicabilité.
2. **Couche légale** : présenter distinctement les règles de la fiche rattachées aux articles 142, 145, 146 et 147, avec la source, l’état de preuve, la portée et les limites non tranchées. Ne pas assimiler un champ vide à « aucune règle ».
3. **Couche conventionnelle** : rechercher la convention choisie/déclarée et son texte applicable; afficher ses dispositions séparément de la loi et expliquer l’écart éventuel, sans attribuer automatiquement la convention générale à chaque employeur. Le choix d’applicabilité doit être visible et justifiable.
4. **Calcul ou alerte** : ne calculer que les composantes dont les règles et données sont suffisamment établies. Afficher les hypothèses, les règles retenues et les points non déterminés (par exemple le cumul de majorations, s’il reste non tranché dans les sources vérifiées).
5. **Échec / incertitude** : distinguer lecture impossible, base sans règle, source non lue ou ancienne, règle non applicable et désaccord fiche/base. En cas d’échec, signaler le repli sur la fiche et ne pas le présenter comme validation juridique.
6. **Tests** : couvrir règle identique, divergence, source non fondée, convention sélectionnée/non sélectionnée, erreur de lecture et situation hors champ; exécuter les tests de migrations uniquement sur une base isolée, jamais sur la base de production.
