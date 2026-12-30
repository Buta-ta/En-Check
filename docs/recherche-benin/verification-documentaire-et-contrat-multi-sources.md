# Vérification documentaire et contrat multi-sources — Bénin

> **Document de travail, non-avis juridique.** Une lecture ponctuelle confirme le contenu d’un support consulté, pas son authenticité formelle, son maintien en vigueur, son applicabilité à une entreprise/salarié ni l’interprétation de ses effets. Aucun lien ci-dessous ne vaut autorisation d’utiliser une règle en paie.

## État d’avancement

- **Fait :** inventaire des 42 règles numériques et liens documentaires provisoires déjà présents dans la fiche. Chaque règle conserve `applicabilite: 'a_etablir'`; attribution provisoire signalée comme `candidat_documentaire`.
- **Fait dans cette passe :** consultation des articles pertinents du Code 98-004 sur la reproduction hébergée par l’Assemblée nationale; consultation de l’art. 5 du décret 2020-458 sur le portail officiel SGG; lecture de la transcription secondaire en ligne de la CCT générale pour les art. 1–6, 9, 47–54 et 66 (08/11/2026); lectures antérieures rapportées des art. 7–9, 14, 24 et 29 de la loi 2017-05. La notice NATLEX de l’arrêté 469 a été examinée, mais pas son texte intégral. Aucune de ces lectures ne détermine seule la vigueur actuelle ni l’applicabilité au cas d’un employeur.
- **Pas fait :** recherche systématique des modifications postérieures au 08/11/2026, détermination d’applicabilité individuelle, validation juridique humaine, import ou changement de base. La publication officielle SGG de la loi 2017-05 est maintenant le support de référence de la fiche.
- **Prochaine étape autorisée par le chantier :** finaliser le contrat de données et les tests de consommateurs en environnement local; aucune migration de production.

## Résultats documentaires contrôlés

| Sujet | Support/article consulté | Conclusion permise | Statut à conserver |
|---|---|---|---|
| Durée légale hebdomadaire et annuelle agricole | Code du travail 98-004, art. 142–143, PDF Assemblée nationale | Le support reproduit 40 h/semaine (avec exception agricole mentionnée) et 2 400 h/an agricole. La ligne doit garder le champ/exception; ne pas généraliser 40 h à l’agriculture. | `support_lu_version_et_portee_a_confirmer` |
| Plafond annuel et majorations d’heures supplémentaires | Code, art. 145 et 147 | Le support reproduit le contingent annuel et les planchers 12 %, 35 %, 50 %, 50 %, 100 % indiqués dans la fiche. Lecture de l’article ne tranche ni les conditions d’autorisation, ni l’assiette/cumul dans tous les cas. | `support_lu_version_et_portee_a_confirmer` |
| Repos quotidien des jeunes | Code, art. 155 | Le support indique 12 heures consécutives pour les moins de 18 ans. Vérifier champ et articulation avec régimes particuliers avant calcul. | `support_lu_version_et_portee_a_confirmer` |
| Temps partiel | Loi 2017-05, art. 14 | Le texte consulté définit le temps partiel comme inférieur d’au moins un cinquième à la durée légale **ou conventionnelle** et énonce les mentions écrites. La fiche ne doit pas calculer le seuil sur la seule durée légale si la base conventionnelle est pertinente. | `support_lu_version_et_portee_a_confirmer`; écart de représentation à conserver |
| Modification du contrat | Loi 2017-05, art. 24 | Le support reproduit un délai de réflexion de huit jours francs. La ligne associée à la rupture doit être distinguée des autres lignes portant la même durée. | `support_lu_version_et_portee_a_confirmer` |
| Indemnité de forme | Loi 2017-05, art. 29 | Le support reproduit un plafond de deux mois, sous condition d’un an de travail effectif. Le plafond ne doit pas devenir un montant automatique ni perdre sa condition. | `support_lu_version_et_portee_a_confirmer` |
| Période d’essai | Loi 2017-05, art. 7–9 | La loi organise les principes, l’écrit et la détermination de la durée selon catégorie/usages. **Elle ne confirme pas, à elle seule, les durées fixes** de l’ancien Code art. 9 ou de la CCT art. 9. | `conflit_ou_articulation_a_qualifier`; ne pas confirmer les durées fixes |
| Essais, congés et heures supplémentaires conventionnelles | Transcription secondaire WageIndicator attribuée à la CCT générale 2005, art. 9, 50 et 66 | Lecture des articles le 08/11/2026: art. 9 porte les trois durées d’essai et conditions CDD/CDI; art. 50 porte 2 jours ouvrables/mois et 24/an; art. 66 porte les taux HS concordants avec les minima du Code, plus diviseur 173,33 et décompte hebdomadaire. Ce support n’est ni copie signée/certifiée ni preuve d’authenticité, d’indépendance ou de validité en vigueur. Les couches légale et conventionnelle restent distinctes. | `transcription_secondaire_lue_version_et_applicabilite_a_etablir` |
| Heures complémentaires | Notice NATLEX de l’arrêté 469/MFPTRA/DC/SGM/DGT/DNT/SRT, 31-12-2004 | La notice identifie l’arrêté et son objet; le texte intégral n’a pas été lu dans cette vérification. Elle ne suffit pas à attribuer le plafond 1/10 ni à conclure sur le taux de majoration. | `notice_bibliographique_seule_texte_non_lu` |

Les articles du Code consultés ne constituent pas une relecture des 42 règles. Les règles de congés, maternité, paiement, représentation syndicale et autres sujets restent candidates, même si le catalogue local affiche historiquement `LU`.

## Contrat de lien proposé

Chaque association est un fait de provenance, pas une affirmation de droit applicable.

```ts
interface RuleSourceLink {
  ruleKey: string;                 // clé stable de règle, pas un UUID
  countryCode: string;             // ISO/clé pays explicite
  sourceKey: string;               // clé locale lisible, ex. code_travail
  sourceId: string;                // UUID du catalogue résolu à l’exécution
  role: 'fondement' | 'corroboration' | 'contexte';
  article: string | null;
  sourceVersion: string | null;    // édition/date/identifiant de version connu
  supportUrl: string | null;
  supportKind: 'official_text' | 'secondary_transcription' | 'bibliographic_notice' | 'other' | 'unknown';
  proofStatus: 'text_read' | 'partial_read' | 'summary_only' | 'not_read' | 'access_error' | 'disputed'; // admission au calcul: text_read seulement
  readAt: string | null;           // date ISO; ne pas fabriquer une date rétroactive
  scopeNote: string | null;        // portée/conditions examinées ou non
  applicability: 'established' | 'declared_unverified' | 'unknown' | 'not_applicable';
  applicabilityBasis: string | null;
}
```

Décisions de sémantique :

- `fondement` est une prétention à évaluer; `corroboration` et `contexte` ne peuvent jamais, seuls, autoriser le calcul. Le calcul n’admet pour l’instant qu’un fondement unique; plusieurs fondements bloquent et requièrent une politique d’arbitrage explicite.
- Le garde-fou local est strict : admission uniquement pour `proofStatus: 'text_read'`; lecture partielle, résumé, accès impossible, état disputé ou date/version/article manquants bloquent l’usage.
- `proofStatus` décrit l’accès/lecture du support. `applicability` est indépendant. Ni `text_read` ni une URL officielle ne signifie « règle applicable ».
- Les sources de nature différente (loi, convention, déclaration employeur, fait salarié, calcul/hypothèse) restent des couches distinctes; pas de fusion en règle unique, même si les valeurs sont identiques.
- Les données de version, de portée ou de lecture inconnues restent nulles/inconnues; aucune valeur par défaut ne les transforme en confirmation.

## Résolution des UUID

À l’entrée, résoudre chaque paire `(countryCode, sourceKey)` via le catalogue réel du pays. Si aucune correspondance, plusieurs correspondances, UUID mal formé, pays incohérent ou source archivée/non sélectionnable : retourner une erreur explicite et ne pas produire de lien utilisable. Ne jamais convertir la clé lisible en UUID par convention, ni utiliser la première source de l’obligation parente.

Au chargement, conserver la source et son rôle par règle. Ne pas ramener `sources[]` à un `source_id` unique. Un ancien consommateur mono-source ne peut pas être adapté par simple boucle « une source quelconque est lue ».

## Règle de décision fail-closed pour les consommateurs

Un calcul peut utiliser une règle du socle uniquement si une politique explicite identifie un fondement admissible, la source résolue est dans le bon pays, les informations exigées de preuve/version sont présentes, l’applicabilité est établie pour la situation et il n’existe pas de conflit non résolu. Sinon : résultat de calcul bloqué ou marqué simulation non validée, motif structuré et visible. Une corroboration seule, une source uniquement contextuelle, source absente/ambiguë, erreur de lecture, statut inconnu, conflit légal/conventionnel, ou champ d’application manquant déclenche le blocage; aucune bascule silencieuse vers une autre source ou la fiche.

Cette politique ne décide pas de la hiérarchie juridique. Les règles de cumul, de faveur, d’articulation loi/CCT et l’applicabilité conventionnelle doivent être configurées/validées séparément avant une décision automatique.

## Adaptation et tests prévus (local seulement)

1. Définir les types/API de lecture `sources[]` et la résolution déterministe `(pays, sourceKey) → UUID`; tests de clé absente, ambiguë, pays erroné, UUID invalide.
2. Le garde-fou local est implémenté dans `src/lib/liensSourcesRegle.js` et `baremeSocleBranche.js` : le barème n’utilise une ligne que si elle a un lien explicite, UUID, pays, rôle fondement unique, texte intégralement lu, version/article et applicabilité établie. La migration additive proposée `20261229090000_socle_regle_sources_multi.sql` et `lignesMulti` fournissent un schéma/projection multi-sources localement testés; ils ne sont pas appliqués à une base distante. L’ancienne RPC conserve son `source_id` sans promouvoir ces liens au rang de fondement.
3. Tests unitaires : fondement seul admissible; corroboration seule refusée; contexte seul refusé; deux fondements compatibles; conflit non résolu bloqué; source manquante/illisible/version inconnue/applicabilité inconnue bloquées; pays différent bloqué; règle sans lien explicite non attribuée.
4. Tests de régression des calculs existants et tests ciblés des consommateurs. Pas d’import de données, migration de production, modification Supabase `main` ni déploiement. Un éventuel essai de migration devra utiliser une base explicitement isolée et autorisée.

## Sources consultées

- Code du travail, loi 98-004 : https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf
- Loi 2017-05 : https://www.documentation-anbenin.org/files/original/212/Loi_N_2017-05_du_29_aout_2017.pdf
- CCT générale, transcription secondaire : https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/
- Notice NATLEX arrêté temps partiel : https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=78901

## Contrat de provenance enrichi — décision technique proposée pour le pilote béninois

Le contrat ci-dessous définit les distinctions attendues. Une implémentation locale a depuis ajouté les champs enrichis à la migration proposée, à la RPC, à l’interface et aux consommateurs. Elle reste une proposition non approuvée/non déployée; la saisie de statuts d’approbation ne vaut jamais validation juridique réelle.

### Entités et statuts à maintenir séparément

- **Règle** : `categorie` (`legale`, `conventionnelle`, `entreprise`, `fait_salarie`, `hypothese_calcul`), contenu, valeur/unité, conditions et juridiction. La catégorie ne se déduit jamais du fait que la donnée est numérique ou présente dans la fiche.
- **Source normative** : identité/référence, nature du texte et pays; pour une convention, identifiant de convention distinct.
- **Support consulté** : type obligatoire parmi `official_copy`, `secondary_reproduction`, `transcription`, `bibliographic_notice`, `other`; URL/référence, éditeur/hébergeur, date de consultation, étendue lue et empreinte/version du fichier si disponible. Ce champ décrit le support, pas son authenticité.
- **Indépendance** : `independent_confirmed`, `not_independent`, `unknown`, avec justification/source de l'évaluation. `unknown` n'est jamais traité comme corroboration indépendante.
- **Version/effet** : identifiant ou libellé de version; `current_status` parmi `in_force_confirmed`, `historical`, `repealed`, `amended`, `unknown`; dates `effective_from`/`effective_to`; relation explicite aux textes modificatifs (`amends`, `repeals`, `replaces`, `consolidates`) et preuve de cette relation. Inconnu reste explicite, pas déduit de la date de publication.
- **Lecture** : `not_read`, `notice_only`, `partial`, `full_text_read`, `access_error`, `disputed`; date et étendue de lecture. `full_text_read` porte seulement sur le support consulté.
- **Applicabilité** : statut indépendant `established`, `declared_unverified`, `unknown`, `not_applicable`; critères vérifiés (secteur/activité, catégorie, entreprise, salariés, période, territoire), éléments justificatifs et auteur/date. Une déclaration d'entreprise demeure une déclaration tant qu'elle n'est pas évaluée.
- **Revue humaine** : `not_reviewed`, `review_requested`, `approved_for_scope`, `rejected`, `expired`; auteur, rôle/compétence déclarés, date, portée de l'approbation, commentaire et échéance de réexamen. Cette approbation ne doit pas être simulée par une RPC d'écriture ou un statut de test.

### Conditions d'admissibilité au calcul

Le moteur doit exiger au minimum : catégorie juridique correcte; fondement explicite attaché à la règle; source et support identifiés; article/portée lus; version en vigueur établie pour la période du calcul; absence de modification/abrogation non résolue; applicabilité établie aux faits fournis; revue humaine valide pour cette portée; aucun conflit non arbitré. Les corroborations ne remplacent pas un fondement. Si un élément manque, le résultat est indisponible comme conclusion juridique; une simulation n'est possible qu'avec présentation distincte de l'hypothèse et sans verdict de conformité.

### Déploiement et implémentation

La migration proposée persiste désormais les champs ci-dessus sur les liens de règle; la RPC les écrit et les projette, l’interface les expose, et les évaluateurs de calcul refusent les preuves dont le support, l’indépendance requise, la validité/version, l’historique de modification, l’applicabilité ou la revue sont incomplets. Tests PGlite et unitaires ciblés réussis. La migration demeure locale et doit être revue par le propriétaire du socle avant tout déploiement. Aucun statut `approved_for_scope` n’est attribué aux candidats béninois par ce travail; une donnée de revue test ou saisie ne constitue pas l’approbation juridique nécessaire.

## Mise à jour documentaire au 08/11/2026 — décret de représentativité

La lecture du décret publié au portail SGG a confirmé l’identifiant **2020-458** (pas 2020-454), l’article 5 (20 %), les distinctions de secteur à l’article 7, l’arrêté ministériel sur la liste à l’article 10, et l’abrogation du décret 2013-552 à l’article 13. La clé source et la référence déclarées par la fiche ainsi que l’URL pointent maintenant vers le document SGG : https://sgg.gouv.bj/doc/decret-2020-458/download. Cette correction documentaire ne valide pas la ligne pour les calculs : l’arrêté constatant la représentativité présente, les changements postérieurs et l’application à chaque contexte restent à examiner; revue humaine requise.

## Mise à jour au 08/11/2026 — relecture ciblée du Code du travail

La reproduction hébergée sur le site de l’Assemblée nationale (https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf) a été relue pour les articles qui correspondent aux entrées inventoriées : 142–147, 155–173, 221–222. Les éléments textuels et limites propres à chaque ligne sont détaillés dans le registre des 42. Le PDF est une reproduction hébergée par une institution, mais l’authenticité comme copie certifiée, la consolidation et la vigueur à la date future/historique d’un calcul n’ont pas été établies dans cette revue. Il reste nécessaire de vérifier les textes modificatifs, notamment l’articulation avec la loi 2017-05, avant toute activation.
